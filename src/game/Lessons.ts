import type { Game } from '../core/Game';
import type { NPC } from '../entities/NPC';
import { Straw, RANKS } from '../entities/Straw';
import { BASICS, Course, LESSONS, PELL, TOPIC, spare, untold, type Fact, type Frame, type StrawId } from '../data/lessons';
import { pointsLeft } from '../progression/Scroll';
import { live as open } from '../progression/live';
import { dragonTier } from '../progression/Stats';
import { angleDelta, dist2 } from '../core/math';
import { el } from '../ui/dom';
import '../ui/lesson.css';

/** The lessons are open to everyone. When false, only `?dev` shows them. */
const LIVE = true;
/** Pell's yard behind the inn: where the player stands, where Pell stands, and the three posts. */
export const YARD = { x: -27, z: 79, r: 24, spot: [-20.5, 78, -1.57], pell: [-24.5, 84], posts: { straw: [-29.5, 82.5], straw_stick: [-30.5, 77.5], straw_guard: [-27.5, 73] } as Record<StrawId, [number, number]> } as const;
const NEXT = ['KeyN', 'KeyP', 'KeyU', 'Period'], LEAVE = ['KeyL', 'KeyO', 'Backspace', 'Comma'], OFFER_TIME = 40;
type Phase = 'off' | 'offer' | 'step' | 'praise' | 'choice' | 'bye';
/** Runs Pell's lessons in the real world with the real fighting, and teaches everything else once, when it first matters. */
export class Lessons {
  phase: Phase = 'off'; /** The lesson under way, counted from nought. */ n = 0; course: Course | null = null; private men: Partial<Record<StrawId, Straw>> = {}; private t = 0; private card: HTMLElement | null = null; private shown = ''; private speech = ''; private cheat = false; private had: { hp: number; mp: number } | null = null;
  private facts: Fact[] = []; private look = { yaw: 0, pitch: 0, x: 0, z: 0 }; private swing: { s: object; dodged: boolean; near: boolean } | null = null; private at = { x: 0, z: 0 }; private queue: string[] = []; private quiet = 6; private watchT = 0; private arts = new Set<string>(); private saidT = 0; private noteT = 0; private noted = 0; private hinted = ''; private busy = false;
  constructor(private g: Game) { g.combat.tele.hear = e => this.hear(e); }
  get live() { return LIVE || 'game' in window; }
  /** A lesson has the player's attention. */
  get on() { return this.phase === 'step' || this.phase === 'praise' || this.phase === 'choice'; }
  /** In the yard nothing kills, nothing is learned by the hand, and nothing is won. */
  get training() { const g = this.g; return this.live && g.world?.zone === 'vale' && !!g.player && dist2(g.player.x, g.player.z, YARD.x, YARD.z) < 15; }
  /** Move hints during a fight: held back until the last lesson, where they are the lesson. */
  get cues() { return !this.on || this.n === LESSONS.length - 1; }
  private get flags() { return this.g.save.world.flags; }
  private get binds() { return this.g.settings.binds; }
  get keys() { return { next: spare(this.binds, NEXT), leave: spare(this.binds, LEAVE) }; }
  private get pell(): NPC | undefined { return this.g.npcs.find(n => n.id === 'pell'); }
  private get target() { return this.men[LESSONS[this.n].who]; }

  // ---------- coming and going
  /** After a save has been applied. A lesson that was under way starts again from its beginning. */
  enter() { this.phase = 'off'; this.men = {}; this.course = null; this.queue = []; this.quiet = 12; this.arts.clear(); if (!this.live) return; const f = this.flags; f.lessons_open = 1; if (!f.lesson_at) return; const n = f.lesson_at - 1; f.lesson_at = 0; if (LESSONS[n] && this.inYard()) { this.men = {}; this.populate(); this.begin(n); } }
  private inYard() { const p = this.g.player; return this.g.world.zone === 'vale' && dist2(p.x, p.z, YARD.x, YARD.z) < YARD.r; }
  /** On waking in a new game. False when there is nothing to offer, so the usual hint can be shown. */
  offer() { if (!this.live) return false; const g = this.g, p = g.player, nav = g.world.nav, s = Math.sin(p.yaw), c = Math.cos(p.yaw); this.flags.lesson_told = 1; this.phase = 'offer'; this.t = 0; this.at = { x: p.x, z: p.z }; const at = [[2.9, 1.2], [3.2, 0.4], [2.4, 1.9], [2.9, -1.3], [1.5, 2.4], [1.5, -2.4]].map(([f, r]) => [p.x + s * f - c * r, p.z + c * f + s * r] as [number, number]).find(([x, z]) => !nav.blocked(x, z)); if (at) this.pell?.hold(at); this.say(PELL.offer); return true; }
  /** Where to pick up: the first lesson not yet finished, or a rematch once all are done. */
  get resume() { return Math.min(this.flags.lesson_done ?? 0, LESSONS.length - 1); }
  /** Goes to the yard and begins. From far away (the menu) the player is brought back afterwards. */
  async start(n = this.resume, back = false) {
    const g = this.g, p = g.player; if (!this.live || this.busy) return; if (g.world.zone !== 'vale') return g.warn('The straw men are in Wrenhollow. You cannot get there from down here.'); if (!this.on && g.combat.inCombat > 0) return g.warn('Not while something is hunting you'); this.busy = true; const far = dist2(p.x, p.z, YARD.x, YARD.z), f = this.flags;
    await g.fade(() => { if (!this.on) { delete f.lesson_x; delete f.lesson_z; if (back && far > 60) { f.lesson_x = p.x; f.lesson_z = p.z; } this.had = { hp: p.hp, mp: p.mp }; } g.combat.clear(); if (far > 60) { g.things.clearDrops(); g.spawner.clear(); g.fresh = true; } g.place(YARD.spot[0], YARD.spot[1], YARD.spot[2]); this.populate(); p.status.length = 0; p.gauge.reset(); this.begin(n); }); this.busy = false;
  }
  private begin(n: number) {
    const g = this.g, L = LESSONS[n]; this.n = n; this.course = new Course(L, () => this.binds); this.noted = 0; this.phase = 'step'; this.t = 0; this.cheat = false; this.facts.length = 0; this.swing = null; this.flags.lesson_at = n + 1; this.pell?.hold([YARD.pell[0], YARD.pell[1]]); this.say(L.pell); this.look = { yaw: g.camera.yaw, pitch: g.camera.pitch, x: g.player.x, z: g.player.z }; this.refill();
    const bout = L.id === 'bout', w = L.who; this.men.straw?.assign('stand', L.id === 'swap' ? { soft: true, firmly: true, posture: 48, tough: 60 } : { tough: 60 }); this.men.straw_stick?.assign(w === 'straw_stick' ? 'slow' : 'stand', { tough: 60 }); this.men.straw_guard?.assign(bout ? 'quick' : 'stand', bout ? { soft: true, posture: 110 + 12 * Math.min(3, this.rank), tough: 14 } : L.id === 'break' ? { soft: true, posture: 70, open: 7, tough: 60 } : { tough: 60 });
    for (const m of Object.values(this.men)) { m!.hostile = n === 0 || m!.kind === w; m!.chosen = n > 0 && m!.kind === w; } const lock = g.combat.lock; if (lock && lock !== this.target && lock instanceof Straw) g.combat.lock = this.target ?? null;
  }
  private get rank() { return Math.min(this.flags.lesson_rank ?? 0, RANKS.length - 1); }
  private refill() { const p = this.g.player, S = this.g.stats; p.hp = S.maxHp; p.mp = S.maxMp; p.sp = S.maxSp; }
  /** Ends whatever is going on. The straw men stay, and Pell goes back to being eight and three quarters. */
  leave(o: { line?: string; carry?: boolean } = {}) {
    const g = this.g, p = g.player, f = this.flags, was = this.phase; this.phase = 'off'; this.course = null; f.lesson_at = 0; for (const m of Object.values(this.men)) { m!.hostile = m!.engaged = m!.chosen = false; if (!m!.dead) m!.assign('none'); } if (g.combat.lock instanceof Straw) g.combat.lock = null; if (was !== 'offer') { g.combat.inCombat = 0; g.combat.tally = null; } this.quiet = 5;
    if (this.had && !p.dead) { p.hp = Math.max(1, Math.min(g.stats.maxHp, this.had.hp)); p.mp = Math.min(g.stats.maxMp, this.had.mp); } this.had = null; const x = f.lesson_x, z = f.lesson_z; delete f.lesson_x; delete f.lesson_z; if (o.line) { this.say(o.line); this.phase = 'bye'; this.t = 0; }
    if (o.carry && x !== undefined && z !== undefined && g.world.zone === 'vale') { this.busy = true; void g.fade(() => { g.combat.clear(); g.spawner.clear(); this.men = {}; g.fresh = true; g.place(x, z, p.yaw); this.phase = 'off'; this.pell?.hold(null); this.draw(); }).then(() => { this.busy = false; g.autosave(); }); } else if (!o.line) this.pell?.hold(null); this.draw();
  }
  /** One press ends the step in hand; what was skipped is still taught later, when it matters. */
  skip() { if (this.phase !== 'step' || !this.course) return; this.cheat = true; this.course.skip(); this.t = 0; if (this.course.over) this.finish(); }
  private finish() { const f = this.flags, k = this.n + 1; this.phase = 'praise'; this.t = 0; f.lesson_done = Math.max(f.lesson_done ?? 0, k); if (!this.cheat) { f['lesson_ok_' + k] = 1; this.g.audio.play('questdone'); } if (this.n === LESSONS.length - 1 && !this.cheat) f.lesson_rank = (f.lesson_rank ?? 0) + 1; }
  private advance() {
    if (this.n === LESSONS.length - 1) { this.men.straw_guard?.promote(this.rank); return this.leave({ line: this.cheat ? PELL.bye : PELL.won, carry: true }); }
    if (this.n === BASICS - 1) { this.phase = 'choice'; this.t = 0; for (const m of Object.values(this.men)) { m!.engaged = false; m!.chosen = false; } this.say(PELL.basics); return; } this.begin(this.n + 1);
  }
  /** Keys that belong to the lesson card. */
  /** Any key at all: if it is the one a hint is asking for, the hint has done its work. */
  pressed(c: string) { if (!this.hinted || !this.g.hud.hinting) return; if (TOPIC[this.hinted].act?.some(a => this.binds[a] === c)) { this.hinted = ''; this.g.hud.hush(); } }
  key(c: string): boolean {
    if (this.busy) return false; const { next, leave } = this.keys; if (this.phase === 'offer') { if (c === next) { void this.start(0); return true; } if (c === leave) { this.decline(); return true; } return false; }
    if (!this.on) return false; if (c === leave) { this.leave({ line: PELL.bye, carry: true }); return true; } if (c !== next) return false; if (this.phase === 'step') this.skip(); else if (this.phase === 'praise') this.advance(); else this.begin(this.n + 1); return true;
  }
  private decline() { this.leave(); this.g.firstHint(); }
  private say(text: string) { this.speech = text; this.saidT = 6; const n = this.pell; if (n) this.g.audio.play('talk', n, 1.7); }

  // ---------- the yard
  private populate() { const g = this.g; for (const id of Object.keys(YARD.posts) as StrawId[]) { const m = this.men[id]; if (m && g.enemies.includes(m)) continue; const [x, z] = YARD.posts[id], s = new Straw(g, id, x, z, Math.atan2(YARD.spot[0] - x, YARD.spot[1] - z), id === 'straw_guard' ? this.rank : 0); s.onDeath = () => { if (this.on) this.facts.push({ k: 'state', foe: s.def.id, to: 'dead' }); }; this.men[id] = s; g.enemies.push(s); } }
  private hear(e: Fact) { if (this.phase === 'step') this.facts.push(e); else if (!this.on) this.notice(e); }

  // ---------- frame
  update(dt: number) {
    if (!this.live) { this.later(dt); return; } const g = this.g, p = g.player, home = g.world.zone === 'vale'; if (g.dialogueOpen || this.busy) { this.draw(); return; }
    const d = home ? dist2(p.x, p.z, YARD.x, YARD.z) : 1e9; if (d < 70) this.populate(); this.t += dt; this.saidT -= dt; this.noteT -= dt;
    if (this.phase === 'offer') { if (this.t > OFFER_TIME || dist2(p.x, p.z, this.at.x, this.at.z) > 9) this.decline(); }
    else if (this.phase === 'bye') { if (this.t > 5 || d > YARD.r + 6) { this.phase = 'off'; this.pell?.hold(null); } }
    else if (this.on) { if (d > YARD.r) { this.leave(); return; } this.run(dt); } this.later(dt); this.draw();
  }
  private run(dt: number) {
    const g = this.g, p = g.player, S = g.stats, bout = this.n === LESSONS.length - 1; if (this.phase === 'praise') { if (this.t > 1.5) this.advance(); return; } if (this.phase !== 'step' || !this.course) return;
    // Nobody runs dry in a lesson. In the bout, health and stamina are real, but the captain never wins.
    p.mp = S.maxMp; if (!bout) { p.sp = Math.max(p.sp, S.maxSp * 0.6); p.hp = Math.min(S.maxHp, Math.max(p.hp + S.maxHp * 0.08 * dt, S.maxHp * 0.4)); } else if (p.hp < S.maxHp * 0.35) { this.refill(); this.target?.assign('quick', { soft: true, posture: this.target.def.posture, tough: 14 }); this.course.restart(); this.say(PELL.again); }
    for (const m of Object.values(this.men)) if (m) m.engaged = this.n > 0 && m === this.target && !m.dead; const c = this.course, step = c.step; if (c.now?.id === 'fill' && this.t < 0.25) p.atb = 0.3;
    for (const e of this.facts.splice(0)) if (!c.over && c.tell(e)) break; if (!c.over && c.step === step) c.tick(this.frame(dt)); if (c.step !== step) { this.t = 0; this.facts.length = 0; this.swing = null; if (c.over) this.finish(); else if (c.step > step) g.audio.play('lock'); }
  }
  private frame(dt: number): Frame {
    const g = this.g, p = g.player, L = this.look, w = this.target, foot = p.state === 'move' && p.body.grounded, d = Math.min(0.5, dist2(p.x, p.z, L.x, L.z)), turned = g.combat.lock ? 0 : Math.abs(angleDelta(L.yaw, g.camera.yaw)) + Math.abs(g.camera.pitch - L.pitch); this.look = { yaw: g.camera.yaw, pitch: g.camera.pitch, x: p.x, z: p.z };
    const s = w?.attack ?? null; let slipped = false; if (s && this.swing?.s !== s) this.swing = { s, dodged: false, near: w!.distTo(p) < 2.7 }; const q = this.swing; if (q && s === q.s) { if (p.state === 'dodge') q.dodged = true; if (s.hit) q.near = false; } else if (q && !s) { slipped = q.dodged && q.near; this.swing = null; }
    return { dt, turned, walked: foot ? d : 0, ran: foot && d / dt > 5 && g.input.down('sprint') ? d : 0, lock: g.combat.lock?.def.id ?? null, hits: p.chain.hits, blades: new Set(p.chain.blades).size, atb: p.atb, element: p.arms.element, broken: !!w?.broken, dist: w ? w.distTo(p) - w.radius : 0, slipped };
  }
  /** Writes the strip when something on it has changed: one line, low, clear of the fight. Help takes the place of the instruction for a moment. */
  private draw() {
    const k = this.keys, key = (c: string, t: string) => `<span class="ft"><span class="key">${c.replace(/^Key/, '')}</span>${t}</span>`, c = this.course; let line = '', say = '';
    if (this.phase === 'offer') { say = this.speech; line = `${key(k.next, 'Go with Pell')}${key(k.leave, 'Not now')}`; } else if (this.phase === 'choice') { say = this.speech; line = `${key(k.next, 'Go on')}${key(k.leave, 'That is enough')}`; } else if (this.phase === 'bye') say = this.speech;
    else if (this.on) { if (c && c.helped !== this.noted) { this.noted = c.helped; this.noteT = 5; } if (this.saidT > 0 && c?.step === 0 && !this.g.prompt && !this.g.combat.executable()) say = this.speech; const help = !!c?.note && this.noteT > 0, over = !c || c.over; line = `<small>${this.n + 1}/${LESSONS.length}</small><span class="do${over ? ' done' : help ? ' note' : ''}">${over ? 'Well done.' : help ? c!.note : c!.text}</span>${over ? '' : key(k.next, 'Skip') + key(k.leave, 'Leave')}`; }
    const html = (say ? `<p class="say"><b>Pell</b>${say}</p>` : '') + (line ? `<div class="line">${line}</div>` : ''); if (html === this.shown) return; if (!this.card) this.card = el('<div class="lesson" aria-live="polite"></div>', this.g.hud.root); this.shown = html; this.card.innerHTML = html; this.card.classList.toggle('on', !!html); this.card.classList.toggle('calm', this.phase !== 'step' && this.phase !== 'praise');
  }

  // ---------- teaching once, outside a fight
  /** Asks for something to be explained when there is a quiet moment. Safe to call as often as you like. */
  teach(id: string) { if (TOPIC[id] && untold(id, this.flags) && !this.queue.includes(id)) this.queue.push(id); }
  private notice(e: Fact) { if (e.k === 'state' && e.to === 'stagger') this.teach('broken'); else if (e.k === 'react') this.teach('react'); else if (e.k === 'atb' && e.n < 0) { this.arts.add(e.src); if (this.arts.size > 2) this.teach('link'); } }
  /** Looks around twice a second for things that have just begun to matter. */
  private watch() {
    const g = this.g, p = g.player, P = g.save.player, w = g.save.world; if (p.dead || p.state === 'sleep') return; if (this.live && !w.flags.lesson_told && !w.flags.lesson_done) this.teach('yard');
    if (p.swimming) this.teach('swim');
    if (p.arms.element) this.teach('blade');
    if (w.bells.length) this.teach('map'); if (p.atb >= 1 && w.kills) this.teach('atb'); if (w.kills > 3) this.teach('chant'); if (w.kills > 7) this.teach('command'); if (dragonTier(P) >= 1) this.teach('golden'); if (open('scroll') && P.level > 1 && pointsLeft(P) > 0) this.teach('scroll'); if (open('scroll') && P.seals.length) this.teach('seal'); if (p.state === 'hurt' && p.stagger >= 0.5) this.teach('free');
    for (const e of g.enemies) if (e.active && !e.dead && e.home.group !== 'straw' && e.distTo(p) < 24) { if (e.def.undead) this.teach('dead'); if (e.guard) this.teach('heavy'); }
  }
  private later(dt: number) {
    if ((this.watchT -= dt) <= 0 && !this.on) { this.watchT = 0.5; this.watch(); }
    const g = this.g, p = g.player; this.quiet -= dt; if (g.hud.hinting) this.quiet = Math.max(this.quiet, 3); if (this.phase !== 'off' || this.quiet > 0 || !this.queue.length || g.combat.inCombat > 0 || g.uiOpen || g.command.open || g.camera.cine || p.dead || p.state !== 'move') return;
    const id = this.queue.shift()!; if (!untold(id, this.flags)) return; this.flags['tip_' + id] = 1; if (id === 'yard') this.flags.lesson_told = 1; g.hud.hint(TOPIC[id].text(this.binds), 10); this.hinted = id; this.quiet = 35;
  }
}
