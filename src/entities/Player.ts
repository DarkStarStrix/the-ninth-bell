import * as THREE from 'three';
import { Actor, type Hit } from './Actor';
import type { Enemy } from './Enemy';
import type { Ctx } from '../core/Ctx';
import type { InputManager } from '../core/InputManager';
import { DIFFICULTY, type AttrId } from '../core/GameState';
import { ITEMS } from '../data/items'; import { chantEase, mindEase } from '../data/voices';
import { ART, CHANT, CONFIGS, DRAGON_XP, ELEMENTS, SOVEREIGN, TIERS, WEAPONS, WEAPON_IDS, WEAPON_XP, artsOf, tierOf, type ArtDef, type ArtEffect, type Element, type Swing, type WeaponId } from '../data/dragon';
import { DragonArms, type ArmsEvent } from '../combat/DragonArms';
import { AtbGauge, linked, quickArts } from '../combat/Atb';
import { Chain, FLOW, bestArt, nextBlade, type Moment } from '../combat/Flow';
import { mitigate, resolveDefence, type Blow } from '../combat/formulas';
import { elColor, type Strike } from '../combat/Combat';
import { ART_CUT, Cut, aimAt, artTiming, clipAt, pathOf, swordSpacing, type Timing } from '../combat/swings';
import { dragonTier, train, weaponTier } from '../progression/Stats';
import { Practice, type Deed, type Taught } from '../progression/Mastery'; import { Marks } from '../progression/Marks'; import { shaped } from '../progression/Shape';
import { clamp, damp, angleDelta } from '../core/math';
import { wearBlades } from '../rendering/Blades';
import { MANNERISMS, cadence } from '../animation/Animator';
import { CARRY, HANDLE_TIME } from '../animation/Poses';
import { GLINT } from '../animation/CharacterModel';
import * as Inv from '../inventory/Inventory';

export type PState = 'move' | 'attack' | 'art' | 'dodge' | 'hurt' | 'execute' | 'dead' | 'talk' | 'sleep';
/** How a blow aimed at the player ended. */
export type Answer = 'none' | 'evade' | 'deflect' | 'guard' | 'counter' | 'hit';
interface Running { def: ArtDef; el: Element | null; done: number; cuts: { fx: Extract<ArtEffect, { k: 'cut' }>; set: Set<object>; until: number }[]; dash: { until: number; speed: number; dir: number } | null; stance: number; bonus: number; target: Enemy | null; /** Whoever the last cut reached. */ met?: Set<object>; /** Going through, not up to. */ pass?: boolean }
/** The light each blade leaves behind it: how much of the blade, for how long, how strong. */
const RIBBON: Record<WeaponId, [number, number, number]> = { katana: [0.6, 0.24, 0.85], odachi: [0.8, 0.32, 1], wakizashi: [0.6, 0.2, 0.85], tanto: [0.75, 0.18, 0.9] };
const ELEMENT_KEYS: Element[] = ['fire', 'ice', 'wind', 'thunder', 'golden'];

/** Alaric Veyne: movement, four blades, chanting, arts, defence and growth. */
export class Player extends Actor {
  mp = 1; sp = 1; posture = 0; readonly gauge = new AtbGauge(); readonly chain = new Chain(); private since = 0; private swap: { w: WeaponId; t: number } | null = null; private next: { id: string; t: number } | null = null; state: PState = 'move'; weapon: WeaponId = 'katana'; readonly arms = new DragonArms(e => this.onArms(e)); lastArt: string | null = null;
  blocking = false; private guardT = 0; private lastGuard = 9; private window = 1; riposte = 0; weary = 0; heart = false; private heartT = 0; readonly fort = { left: 0, hits: 0 }; iframes = 0; fed = 0; busy = 0; lastHurt = 99;
  private t = 0; private mark: Actor | null = null; private swing: (Swing & { heavy: boolean; src: string }) | null = null; private combo = 0; private comboT = 0; private set = new Set<object>(); private struck = false; private landed = false; private power = 1; private buffer: { k: string; t: number } | null = null; private charge = 0; private holding = false; private spDelay = 0; private postDelay = 0; private vx = 0; private vz = 0; private dodgeDir = 0; private art: Running | null = null; private victim: Enemy | null = null; private aura: THREE.Mesh | null = null; private motes = 0;
  /** The blade in flight, and time held still by a blow that landed (paid back in the recovery). */ private cut: Cut | null = null; private wasT = 0; private hold = 0; private owed = 0;
  swimming = false;
  /** Depth is retained while gliding. A shallow shelf always lifts the swimmer. */
  private diveDepth = 0;
  get submerged() { return this.swimming && this.diveDepth > 0.7; }  private airTop = 0; private air = 0; private stepPhase = 0; safe = { x: 0, y: 0, z: 0 }; speedNow = 0; lean = 0; aiming = false; aimPitch = 0;
  readonly practice = new Practice(); readonly marks: Marks; /** An art and a chant that have not met a foe yet: they teach when they do. */ private unpaid: { id: string; w: WeaponId } | null = null; private sung = 0; /** Time in which the next cut comes out of the roll. */ private rolled = 0; /** The element that gave way to the gold. */ private before: Element | null = null; private refunded = false;
  constructor(ctx: Ctx) { super(ctx, 0.38, 1.8); this.marks = new Marks(ctx, this); this.dress(); }
  get atb() { return this.gauge.charge; } set atb(n: number) { this.gauge.charge = n; }
  private get P() { return this.ctx.save.player; }
  private get tier() { return dragonTier(this.P); }
  /** Rebuilds the visible body from equipment. */
  dress() {
    const p = this.P, body = p.equip.body && ITEMS[p.equip.body.id].look, hat = p.equip.head && ITEMS[p.equip.head.id].look, hooded = p.equip.head?.id === 'hood'; this.weapon = p.active;
    const linen = this.unarmed && body?.src === 'rogue';
    const spec = { body: body?.src ?? 'rogue', head: hooded ? 'hooded' : p.look.head, hat: hat && !hooded ? hat.src : null, cape: body?.cape ? body.src : null, hue: body?.hue ?? p.look.cloth, sat: linen ? .08 : body?.sat ?? 1, val: linen ? 1.6 : body?.val ?? 1, skin: p.look.skin } as const;
    if (!this.model) this.build(spec, 0.96); else this.model.dress(spec); this.showWeapon();
  }
  /** One blade in the hand, the rest on the body. Cheap enough to run on every blade change in a combo. */
  showWeapon() {
    if (this.unarmed) { this.model!.putDownBlades(); this.trail.cut(); return; }
    wearBlades(this.model!, this.weapon, this.stowed); this.trail.cut(); this.trail.shape(...RIBBON[this.weapon]); this.showAura(); }
  /** Blades go back in their sheaths in deep water. */
  private sheathed = false;
  get swordAway() { return this.stowed && !this.handling; }
  /** A chant, a draw and a held guard all use the move state. Wait them out before taking control. */
  get atEase() {
    return !this.dead && this.state === 'move' && this.body.grounded && !this.swimming &&
      this.busy <= 0 && !this.arms.chant && !this.handling && !this.blocking && !this.holding;
  }
  unarmed = false;
  /** A page turn ends temporary effects and cannot carry a pending execution to another arena. */
  startScene(unarmed: boolean, sheathed: boolean) {
    this.talk(false); this.letGo(); this.revive();
    this.fort.hits=this.fort.left=this.heartT=this.fed=this.riposte=this.tilt=this.twist=this.hop=0;
    this.heart=false; this.ctx.refreshStats();
    this.maxHp=this.hp=this.ctx.stats.maxHp;
    this.arms.interrupt(false); this.arms.release();
    this.unarmed = unarmed; this.art = null; this.swing = null; this.mark = null;
    this.combo = this.comboT = this.busy = this.handling = this.wet = this.swimPitch = this.t = 0;
    this.swimming = false; this.sheathed = this.stowed = sheathed;
    this.body.vy = 0; this.dress();
    this.anim!.loco({ Idle: 1 }, 0);
  }
  private handling = 0;
  private readyBlade() {
    if (!this.sheathed && !this.handling) return;
    this.handling = 0; this.sheathed = false;
    if (this.stowed && !this.swimming) { this.stowed = false; this.showWeapon(); this.ctx.audio.draw(this.weapon, this); }
  }
  private toggleBlade() {
    if (this.handling || this.swimming || this.blocking || this.state !== 'move' || this.busy > 0 || this.arms.chant) return;
    this.sheathed = !this.sheathed; this.handling = HANDLE_TIME;
    this.anim!.play((this.sheathed ? 'Sheathe_' : 'Draw_') + CARRY[this.weapon], { upper: true, dur: HANDLE_TIME, fade: 0.1 });
  }
  private stowed = false; private wet = 0; private swimPitch = 0;
  private showAura() {
    const el = this.arms.element, held = this.model!.weapon(), a = (this.aura ??= new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))); this.reach = el === 'wind' ? 1.2 : 1; a.removeFromParent(); if (!el || !held) return;
    a.geometry = this.ctx.assets.prop('aura_' + this.weapon).geo; a.updateMorphTargets(); (a.material as THREE.MeshBasicMaterial).color.set(elColor(el)).multiplyScalar(1.8); a.scale.y = this.reach; a.layers.set(1); held.add(a);
  }
  // ---------- resources and growth
  private use(n: number) { if (n <= 0) return; this.sp = Math.max(0, this.sp - n * (this.heart ? 1.2 : 1)); this.spDelay = 0.55; }
  /** A piece of a charge at once, for answers that took nerve. It lifts the tempo too. */
  gain(n: number, src: string) { const was = this.atb; if (this.gauge.add(n * (this.weary > 0 ? 0.5 : 1))) this.ctx.audio.play('ward', this); this.gauge.quicken(n * 1.4); if (this.atb > was) this.ctx.combat.tele.add({ k: 'atb', n: this.atb - was, src }); }
  /** Landing blows keeps the clock running fast but hands out nothing by itself. */
  flow(n: number) { this.gauge.quicken(n); }
  private pay(n: number, src: string) { if (!this.gauge.spend(n)) return false; if (n) this.ctx.combat.tele.add({ k: 'atb', n: -n, src }); return true; }
  /** Abilities rise only by being used. */
  grow(id: AttrId, n: number) { if (this.ctx.training) return; if (train(this.P, id, n)) { this.ctx.refreshStats(); if (this.ctx.combat.inCombat <= 0) this.ctx.number(this.x, this.y + 2.5, this.z, `${{ str: 'Strength', end: 'Endurance', dex: 'Dexterity', agi: 'Agility', mag: 'Magic' }[id]} ${Math.floor(this.P.attrs[id])}`, 'xp'); } }
  /** Mastery of the blade in hand. */
  practise(k: Deed, foe?: Taught | null, id = '', w = this.weapon) { if (this.ctx.training || !foe) return; const P = this.P, a = tierOf(P.wm[w], WEAPON_XP); P.wm[w] += this.practice.earn(k, foe, P.level, a, w, id); const b = tierOf(P.wm[w], WEAPON_XP); if (b > a) { this.ctx.refreshStats(); this.ctx.audio.play('level'); const arts = artsOf(w).filter(x => x.tier === b).map(x => x.name); this.ctx.bus.emit('banner', { title: `${WEAPONS[w].kind}: ${TIERS[b]}`, sub: arts.length ? `New arts: ${arts.join(', ')}` : b === 3 ? 'There is little left for this blade to teach' : undefined }); } }
  /** Mastery of Dragon Arms. The first few chants teach something even with nobody there. */
  learnDragon(k: Deed, foe?: Taught | null) { if (this.ctx.training) return; const P = this.P, a = tierOf(P.dm, DRAGON_XP), n = foe ? this.practice.earn(k, foe, P.level, a, 'dragon') : k === 'enchant' && P.dm < 24 ? 6 : 0; if (!n) return; P.dm += n; const b = tierOf(P.dm, DRAGON_XP); if (b > a) { this.ctx.refreshStats(); this.ctx.audio.play('level'); this.ctx.bus.emit('banner', { title: `Dragon Arms: ${TIERS[b]}`, sub: b === 1 ? 'You can move while chanting, and the Golden element answers' : CHANT[b].say }); } }
  /** What one blow that landed teaches. */
  taught(e: Enemy, o: Strike, total: number) {
    if (!o.art) this.practise('cut', e); else if (this.unpaid) { const u = this.unpaid; this.unpaid = null; this.practise('art', e, u.id, u.w); } else this.practise('arthit', e);
    if (this.sung && o.e > 0 && this.arms.element) { const n = this.sung; this.sung = 0; for (let i = 0; i < n; i++) this.learnDragon('enchant', e); }
    if (o.src === 'heavy' && this.power > 1.45) this.marks.heavy(e); if (o.src === 'Last Fang' && this.knows('t_blood') && total > 0) this.heal(total * 0.25);
  }
  knows(id: string) { return this.P.scroll.includes(id); }
  private heal(n: number) { const d = Math.min(this.maxHp - this.hp, Math.round(n)); if (d < 1 || this.dead) return; this.hp += d; this.ctx.number(this.x, this.y + 2, this.z, `+${d}`, 'heal'); }
  /** A stance gave way, by whatever the player did. */
  broke(e: Enemy) {
    if (this.art?.def.id === 'mountain_cleaver' && this.knows('o_refund') && !this.refunded) { this.refunded = true; this.gain(1, 'clean break'); this.say('Clean Break'); }
    if (this.weapon === 'odachi' && this.knows('o_wake')) { this.ctx.combat.fx.burst(e.x, e.y, e.z, 6, 0xffd692); for (const o of this.ctx.enemies) if (o !== e && !o.dead && o.active && o.hostile && !o.broken && o.distTo(e) < 8 + o.radius) o.strain(o.def.posture / 3); } this.marks.broke(e);
  }
  private no(t: string) { this.ctx.bus.emit('toast', { text: t, kind: 'warn' }); this.ctx.audio.play('deny'); return false; }
  private say(text: string, cls = 'good') { this.ctx.number(this.x, this.y + 2.15, this.z, text, cls); }
  // ---------- Dragon Arms
  private onArms(e: ArmsEvent) {
    const c = this.ctx, col = elColor(e.el); c.combat?.tele.add({ k: 'chant', el: e.el, to: e.k }); if (e.k !== 'begin') this.anim?.clear('Spellcasting', 0.15, e.el !== 'golden');
    if (e.k === 'begin') { c.audio.play('cast', this); this.anim!.play('Spellcasting', { upper: e.el !== 'golden', loop: true, fade: 0.15 }); }
    if (e.k === 'enchanted') { const g = e.el === 'golden'; this.trail.color(col); this.showAura(); c.audio.chant(e.el, this); c.world.particles.emit({ x: this.x, y: this.y + 1, z: this.z, n: g ? 90 : 40, vel: g ? 6 : 3.5, up: 1, life: 0.9, size: 0.24, color: col, glow: 1 }); if (g) { c.shake(0.8); c.slow(0.4); } c.bus.emit('banner', { title: g ? 'Higashi no Kinryū' : CONFIGS[this.weapon][e.el as 'fire'].name, sub: g ? 'Sovereign Enchantment' : `Dragon Arms: ${ELEMENTS[e.el].name}` }); this.sung = g ? 2 : 1; if (!g) this.before = null; if (this.P.dm < 24) { this.sung = 0; this.learnDragon('enchant'); } this.grow('mag', 0.35); if (!g && this.knows('e_burst')) this.voice(e.el); this.marks.chanted(); }
    if (e.k === 'released' || e.k === 'faded') { this.showAura(); if (e.el === 'golden') { this.weary = 12; this.say('Exhausted', 'bad'); } c.world.particles.emit({ x: this.x, y: this.y + 1.1, z: this.z, n: 14, vel: 1.4, life: 0.7, size: 0.18, color: col, glow: 1 }); }
    if (e.k === 'broken') this.say('Chant broken', 'dim');
    if (e.k === 'fatuus') { this.say('Ignis Fatuus', 'bad'); c.audio.play('burst', this); c.shake(0.5); c.combat.fx.burst(this.x, this.y, this.z, 2.2, 0x8f7bff); this.hp = Math.max(1, this.hp - Math.round(this.maxHp * 0.08)); this.strain(c.stats.maxPosture * 0.3); }
  }
  /** Open Voice: what does not fit in the blade goes to whoever stands close. */
  private voice(el: Element) { const C = this.ctx.combat; C.fx.burst(this.x, this.y, this.z, 4.5, elColor(el)); this.ctx.shake(0.3); for (const e of C.hostile()) if (this.distTo(e) < 4.5 + e.radius) { C.strike(e, { m: 0, e: 0.6, p: 14, src: 'Open Voice', el, magic: true, echo: true, knock: 5 }); if (!e.dead && e.affinity(el) !== 'null') e.afflict(ELEMENTS[el].status, 8); } }
  chantCost(el: Element) { return Math.round(ELEMENTS[el].mind * this.ctx.stats.mindCost * mindEase(this.P, el)); }
  chantBlock(el: Element): string | null { if (this.arms.chant?.el === el) return this.gauge.can(1) ? null : 'Quickening takes an ATB charge'; if (this.dead || this.swimming || !['move', 'attack'].includes(this.state)) return 'Not now'; return this.arms.blocked(el, { weapon: this.weapon, tier: this.tier, mind: this.mp, cost: this.chantCost(el) }); }
  chant(el: Element): boolean {
    if (this.arms.chant?.el === el) return this.hasten(); if (this.arms.chant) this.arms.interrupt(false); if (el === 'golden' && this.arms.element === 'golden') return this.discharge();
    const no = this.chantBlock(el); if (no) return this.no(no); const cost = this.chantCost(el); this.readyBlade(); this.mp -= cost; if (el === 'golden') this.before = this.arms.element; this.ctx.combat.tele.add({ k: 'mind', n: -cost, src: 'chant ' + el }); this.arms.begin(el, this.tier, chantEase(this.P, el)); return true;
  }
  /** A charge spent on the words: an ordinary chant is finished, the golden one leaps ahead. */
  private hasten() { const no = this.chantBlock(this.arms.chant!.el); if (no) return this.no(no); this.pay(1, 'quicken'); const c = this.arms.chant!; c.t = Math.min(c.dur, c.t + c.dur * (c.el === 'golden' ? 0.34 : 1)); this.say('Quickened'); this.ctx.audio.play('ward', this); return true; }
  /** Sovereign Discharge: everything the golden blade holds, let go as the dragon it is named for. */
  private discharge() { if (this.state !== 'move' && this.state !== 'attack') return false; this.startArt(SOVEREIGN); this.ctx.audio.play('gold', this); this.say('Sovereign Discharge'); return true; }
  /** What an art costs at this moment. */
  artCost(id: string) { return (id === 'dragon_fang' && this.riposte > 0 && this.knows('k_answer')) || (id === 'last_fang' && this.hp < this.maxHp / 3 && this.knows('t_last')) ? 0 : ART[id].atb; }
  artBlock(id: string): string | null {
    const a = ART[id], S = this.ctx.stats; if (!a || a.weapon !== this.weapon) return 'Wrong weapon'; if (weaponTier(this.P, a.weapon) < a.tier) return `Needs ${TIERS[a.tier]} mastery`; const el = this.arms.element;
    if (a.el && el !== a.el && el !== 'golden') return `Needs ${ELEMENTS[a.el].name}`; if (!this.gauge.can(this.artCost(id))) return 'Not enough ATB'; if (this.mp < a.mind * S.mindCost) return 'Not enough Mind'; if (this.dead || this.swimming || !(['move', 'attack'].includes(this.state) || this.linkable) || this.arms.chant) return 'Not now'; return null;
  }
  /** Once an art has done its work, the next may follow without waiting for the recovery. */
  get linkable() { const A = this.art; return this.state === 'art' && !!A && A.def.id !== SOVEREIGN.id && A.done === A.def.fx.length && !A.cuts.length && !A.dash && this.t > A.stance; }
  /** Guard with 1 to 4. Pressed during an art, it waits for the link. */
  quickArt(i: number) { const a = quickArts(this.weapon, this.arms.element)[i]; if (!a) return this.no('Needs an element in the blade'); if (this.state === 'art' && !this.linkable) { this.next = { id: a.id, t: 0.9 }; return true; } return this.useArt(a.id); }
  /** What the fight looks like from here, for choosing a blade, an art or a hint. */
  get moment(): Moment & { target: Enemy | null } { const C = this.ctx.combat, e = C.lock ?? C.softTarget(9, this.yaw, 3); return { weapon: this.weapon, element: this.arms.element, open: !!e && (e.broken || e.weakT > 0), worn: e ? e.posture / e.def.posture : 0, hits: this.chain.hits, since: this.since, foe: !!e && C.inCombat > 0, target: e }; }
  /** The weapon art that suits the moment. */
  suited(m = this.moment) { const e = m.target, el = this.arms.element; return bestArt({ weapon: this.weapon, element: el, ready: id => !this.artBlock(id), last: this.lastArt, linking: this.gauge.window > 0, dist: e ? this.distTo(e) - e.radius : 3, open: m.open, elem: e && el ? { weak: 1.6, neutral: 1, resist: 0.5, null: 0, repel: -1, drain: -1 }[e.affinity(el)] : 1 }); }
  /** One key for arts. Pressed during an art, it waits for the link. */
  smartArt() { if (this.state === 'art' && !this.linkable) { this.next = { id: '', t: 0.9 }; return true; } const a = this.suited(); return a ? this.useArt(a.id) : this.no(this.gauge.can(1) ? 'No art is ready' : 'Not enough ATB'); }
  useArt(id: string): boolean {
    const no = this.artBlock(id); if (no) return this.no(no); const a = ART[id]; this.next = null; if (this.state === 'art') this.endArt(); const cost = this.artCost(id); this.pay(cost, id); if (id === 'dragon_fang' && !cost) this.riposte = 0; this.mp -= a.mind * this.ctx.stats.mindCost; this.lastArt = id; this.chain.keep(); const n = this.gauge.begin(id, a.weapon === 'katana' && this.knows('k_third') ? 3 : undefined); this.ctx.audio.link(n, this); this.say(n ? `${a.name}, link ${n + 1}` : a.name); this.startArt(linked(shaped(a, x => this.knows(x)), n)); this.grow('dex', 0.06); return true;
  }
  private startArt(a: ArtDef) {
    this.readyBlade();
    this.unpaid = { id: a.id, w: a.weapon }; this.refunded = false;
    const el = this.arms.element, lock = this.ctx.combat.lock, near = lock ?? this.ctx.combat.softTarget(a.fx.some(f => f.k === 'wave' || f.k === 'line' || f.k === 'dragon') ? 16 : 8, this.yaw, 1.6); this.state = 'art'; this.t = this.wasT = 0; this.cut = null; this.set.clear(); this.blocking = false; this.anim!.clear('Blocking', 0.1, true); if (near) this.yaw = Math.atan2(near.x - this.x, near.z - this.z);
    this.art = { def: a, el, done: 0, cuts: [], dash: null, stance: -1, bonus: (a.release ?? 0) * Math.min(a.spend, this.arms.energy), target: near }; const T = artTiming(a), run = this.art; this.anim!.play(a.clip, { dur: a.dur + 0.08, fade: T ? clamp(T.from * 0.9, 0.06, 0.12) : 0.1, out: T ? 0.22 : 0.2, clock: T ? this.clock(T, () => this.art === run) : undefined }); this.trail.color(elColor(el)); this.ctx.audio.play(el ? 'cast' : 'swing', this);
  }
  /** Clip time for the picture, between simulation steps. */
  private clock(s: Timing, on: () => boolean) { return () => (on() ? clipAt(s, this.wasT + (this.t - this.wasT) * this.alpha) : 0); }
  private runArt(dt: number, mx: number, mz: number) {
    const A = this.art!, a = A.def, C = this.ctx.combat, t = this.t, el = A.el, col = elColor(el), T = A.target && !A.target.dead ? A.target : null; let vx = 0, vz = 0;
    while (A.done < a.fx.length && a.fx[A.done].at <= t) {
      const f = a.fx[A.done++], src = a.name, last = A.done === a.fx.length, bonus = last ? A.bonus : 0; const low = a.id === 'last_fang' ? 1 + (1 - this.hp / this.maxHp) * 1.3 : 1;
      if (f.k === 'cut') { A.cuts.push({ fx: { ...f, m: f.m * low, e: (f.e + bonus) * low }, set: (A.met = new Set()), until: t + ART_CUT }); C.fx.slash(this, f.range, f.arc, col, ART_CUT); this.ctx.audio.air(this.weapon, this); if (T && a.id !== 'phantom_dragon') this.yaw = Math.atan2(T.x - this.x, T.z - this.z); }
      if (f.k === 'burst') { const x = this.x + Math.sin(this.yaw) * (f.fwd ?? 0), z = this.z + Math.cos(this.yaw) * (f.fwd ?? 0); C.fx.burst(x, this.y, z, f.r, col); this.ctx.audio.play(el === 'thunder' ? 'zap' : el === 'ice' ? 'frost' : 'burst', this); this.ctx.shake(0.4); if (el === 'thunder') C.lightning(new THREE.Vector3(x, this.y + 9, z), new THREE.Vector3(x, this.y, z)); C.area(x, this.y, z, f.r, { m: f.m, e: f.e + bonus, p: f.p, src, knock: f.knock, el, art: true, heavy: true }); }
      if (f.k === 'wave') C.wave(this.yaw, f.speed, f.life, f.width, { m: f.m, e: f.e + bonus, p: f.p, src, el, art: true }, { back: f.back, past: f.past ? A.met : undefined });
      if (f.k === 'line') { const yaw = this.yaw, ox = this.x, oz = this.z, y = this.y; for (let i = 0; i < f.n; i++) C.later(i * f.step, () => { const d = 1.6 + i * f.gap, x = ox + Math.sin(yaw) * d, z = oz + Math.cos(yaw) * d, g = this.ctx.phys.groundAt(x, z); if (Math.abs(g - y) > 4) return; if (f.look === 'pillar') C.fx.pillar(x, g, z, f.r, col); else C.fx.spears(x, g, z, f.r, yaw, f.look === 'rock' ? 0x7d7468 : 0); if (i % 2 === 0) this.ctx.audio.play(f.look === 'pillar' ? 'fire' : f.look === 'rock' ? 'hit_stone' : 'frost', { x, y: g, z }); C.area(x, g, z, f.r, { m: f.m, e: f.e, p: f.p, src, el, art: true }); }); }
      if (f.k === 'fortress') { this.fort.left = f.time; this.fort.hits = 3; }
      if (f.k === 'dash') { let dir = this.yaw; if (T) { dir = Math.atan2(T.x - this.x, T.z - this.z); if (a.id === 'phantom_dragon') dir += (A.done % 4 < 2 ? 1 : -1) * 0.55; } const pass = a.id === 'dragon_fang' && T ? this.passing(T, f.time) : 0; A.pass = pass > 0; if (f.speed) A.dash = { until: f.at + f.time, speed: pass || f.speed, dir }; this.iframes = Math.max(this.iframes, f.safe); if (f.speed) this.ctx.audio.play('dodge', this); }
      if (f.k === 'stance') { A.stance = f.at + f.time; this.ctx.world.particles.emit({ x: this.x, y: this.y + 1, z: this.z, n: 16, vel: 1.2, life: 0.4, size: 0.14, color: col, glow: 1 }); }
      if (f.k === 'dragon') { const g = T ?? { x: this.x + Math.sin(this.yaw) * 8, y: this.y, z: this.z + Math.cos(this.yaw) * 8, height: 1.5 }; C.fx.dragon(new THREE.Vector3(this.x, this.y, this.z), new THREE.Vector3(g.x, g.y + g.height * 0.4, g.z), f.fall); this.ctx.slow(0.5); C.later(f.fall, () => { const q = T && !T.dead ? T : g; C.fx.burst(q.x, q.y, q.z, f.r, 0xffd34d); this.ctx.audio.play('slam', q); this.ctx.audio.play('toll', q); this.ctx.shake(1); this.ctx.slow(0.35); C.area(q.x, q.y, q.z, f.r, { m: f.m, e: f.e + A.bonus, p: f.p, src, el: 'golden', art: true, heavy: true, knock: 9 }); }); }
    }
    for (const c of A.cuts) if (t <= c.until) C.sweep(c.fx.range, c.fx.arc, c.set, { m: c.fx.m, e: c.fx.e, p: c.fx.p, src: a.name, knock: c.fx.knock, el, art: true, heavy: c.fx.p >= 40, precise: a.id === 'dragon_needle' ? 1.6 : 1 }); if (A.cuts.length && t > A.cuts.at(-1)!.until) { const c = A.cuts.pop()!; for (const e of c.set as Set<Enemy>) if (e.def) this.artHit(a.id, e); }
    this.swinging = A.cuts.length > 0 || !!A.dash; if (A.dash) { const near = T && a.id !== 'phantom_dragon' && a.id !== 'lightning_step' && !A.pass && A.dash.speed > 0 && this.distTo(T) < T.radius + 1.3; if (t > A.dash.until) A.dash = null; else if (!near) { vx = Math.sin(A.dash.dir) * A.dash.speed; vz = Math.cos(A.dash.dir) * A.dash.speed; } if (T && a.id === 'phantom_dragon') this.faceTo(T.x, T.z, 30, dt); }
    void mx; void mz; if (t >= a.dur) this.endArt(); return [vx, vz];
  }
  /** Passing Fang: how fast to go to end up behind `T`, or 0 when there is no ground there to stand on. */
  private passing(T: Enemy, time: number) { if (!this.knows('k_pass') || T.def.kind === 'dragon') return 0; const d = this.distTo(T), l = d + T.radius + 1.2, x = this.x + ((T.x - this.x) / d) * l, z = this.z + ((T.z - this.z) / d) * l, g = this.ctx.phys.groundAt(x, z); return l > 9.5 || Math.abs(g - this.y) > 1.2 || !this.ctx.phys.los(this.x, this.y + 1, this.z, x, g + 1, z) ? 0 : l / time; }
  private artHit(id: string, e: Enemy) { if (e.dead) return; if (id === 'dragon_needle' && e.pressure > 0 && e.weakT <= 0 && this.knows('t_thread')) { e.weakT = 2.4; this.ctx.number(e.x, e.y + e.height + 0.5, e.z, 'Weak point open', 'good'); this.ctx.audio.play('lock', e); } if (id === 'frost_bind') { e.root0 = 3.5; this.ctx.number(e.x, e.y + e.height + 0.5, e.z, 'Bound', 'good'); } if (id === 'thunder_pulse') { e.interrupt(); e.press(6); } if (id === 'frozen_needle') { e.crack = Math.max(e.crack, 9); this.ctx.number(e.x, e.y + e.height + 0.5, e.z, 'Armour brittle', 'good'); } if (id === 'dragon_needle' && e.weakT > 0) e.press(6); }
  private endArt() { const a = this.art; this.art = null; this.swinging = false; if (this.state === 'art') this.state = 'move'; this.comboT = 0.3; this.gauge.finish(); if (a && a.done && a.el) this.arms.spend(a.def.spend); if (a?.def.id === SOVEREIGN.id && a.done && this.before && !this.dead && this.knows('e_return')) { const el = this.before; this.before = null; this.arms.grant(el, this.tier); this.trail.color(elColor(el)); this.showAura(); this.say(`${ELEMENTS[el].name} returns`); this.ctx.audio.play('buff', this); } }
  // ---------- weapons
  /** Draws another blade. During a chain the draw is itself a cut, keeps the chain and the element, and earns ATB. Pressed mid-action, it waits its turn. */
  draw(w: WeaponId) {
    if (!this.dead) this.readyBlade();
    if (w === this.weapon || this.dead) { this.swap = null; return; } const early = (this.state === 'attack' && this.t < this.swing!.to) || (this.state === 'art' && !this.linkable) || this.state === 'dodge' || this.state === 'execute' || this.busy > 0.05; if (early) { if (this.swap?.w !== w) this.swap = { w, t: 0.7 }; return; }
    this.swap = null; if (this.state === 'art') this.endArt(); if (!['move', 'attack'].includes(this.state)) return; const flow = (this.state === 'attack' || this.chain.hits > 0) && this.ctx.combat.inCombat > 0 && this.body.grounded && !this.swimming, pay = this.chain.swap(w);
    this.arms.interrupt(false); this.weapon = this.P.active = w; this.arms.carry(this.knows('e_carry') ? 5 : 20); this.since = 0; this.practice.changed(); this.ctx.refreshStats(); this.showWeapon(); this.ctx.audio.draw(w, this); this.ctx.combat.tele.add({ k: 'swap', w, how: flow ? 'transition' : 'draw' });
    if (flow) { this.chain.keep(); this.combo = 1; this.begin({ ...WEAPONS[w].draw, heavy: true, src: 'transition' }, this.ctx.combat.lock, null, 1); if (pay) { this.gain(pay, 'transition'); this.practise('swap', this.ctx.combat.lock ?? this.ctx.combat.softTarget(6, this.yaw, 3), pay === FLOW.fresh ? 'fresh' : 'stale'); } } else { this.combo = 0; this.state = 'move'; this.swinging = false; this.busy = 0.34; this.anim!.play('Use_Item', { upper: true, dur: 0.42, fade: 0.05 }); }
  }
  /** A blow landed: the chain grows. */
  landedOn(e: Enemy) { this.chain.land(this.weapon); this.since++; if (!e.dead) this.marks.hit(e, this.chain.hits); }
  private startSwing(heavy: boolean, lock: Actor | null, dir: number | null, chain = false) {
    this.readyBlade();
    if (!this.arms.allows('attack', this.tier)) this.arms.interrupt(false); const W = WEAPONS[this.weapon]; if (heavy) { if (this.sp < W.heavy.sp * 0.5) { this.no('Exhausted'); this.state = 'move'; return; } this.use(W.heavy.sp); this.combo = 0; this.begin({ ...W.heavy, heavy: true, src: 'heavy' }, lock, dir, 0.85 + Math.min(1, Math.max(0, this.charge - 0.3) / 0.7) * 0.65); return; }
    if (!chain && this.comboT <= 0) this.combo = 0; if (this.rolled > 0 && this.weapon === 'wakizashi' && this.knows('w_spin')) this.combo = W.combo.length - 1; this.rolled = 0; const s = W.combo[this.combo % W.combo.length]; this.combo = (this.combo + 1) % W.combo.length; if (this.riposte > 0) { this.riposte = 0; this.begin({ ...s, from: s.from * 0.7, posture: s.posture * 2, mult: s.mult * 1.4, heavy: true, src: 'riposte' }, lock, dir, 1); this.gain(0.06, 'riposte'); } else this.begin({ ...s, heavy: false, src: 'light' }, lock, dir, 1);
  }
  private begin(s: Swing & { heavy: boolean; src: string }, lock: Actor | null, dir: number | null, power: number) {
    const wind = this.arms.element === 'wind'; this.swing = { ...s, range: s.range * (wind ? 1.2 : 1), dur: s.dur * (wind && this.weapon === 'katana' ? 0.9 : 1) }; this.power = power; const near = lock ?? this.ctx.combat.softTarget(4.4, dir ?? this.yaw); if (near) this.yaw = Math.atan2(near.x - this.x, near.z - this.z); else if (dir !== null) this.yaw = dir; this.state = 'attack'; this.t = this.wasT = this.hold = this.owed = 0; const S = this.swing, path = pathOf(this.weapon, S.clip); this.cut = path && new Cut(path, S, wind ? 1.2 : 1); this.struck = this.landed = false; this.set.clear(); this.blocking = false; this.anim!.clear('Blocking', 0.08, true); this.anim!.play(s.clip, { dur: S.dur, fade: clamp(S.from * 0.9, 0.06, 0.12), out: 0.22, clock: this.clock(S, () => this.swing === S) }); this.trail.color(this.arms.element ? elColor(this.arms.element) : s.heavy ? 0xffc060 : 0xfff0d0);
  }
  private startDodge(dir: number, back: boolean) {
    if (!this.arms.allows('dodge', this.tier)) this.arms.interrupt(false); this.use(19 * this.ctx.stats.dodgeCost * (this.weapon === 'wakizashi' && this.arms.element === 'wind' ? 0.65 : 1)); this.state = 'dodge'; this.t = 0; this.swinging = false; this.comboT = Math.max(this.comboT, 1.3); this.chain.keep(); this.dodgeDir = dir; this.iframes = 0.36; const rel = angleDelta(this.yaw, dir); let clip = 'Dodge_Forward'; if (back) clip = 'Dodge_Backward'; else if (this.blocking || this.ctx.combat.lock) clip = Math.abs(rel) < 0.8 ? 'Dodge_Forward' : Math.abs(rel) > 2.3 ? 'Dodge_Backward' : rel > 0 ? 'Dodge_Left' : 'Dodge_Right'; else this.yaw = dir; this.blocking = false; this.anim!.clear('Blocking', 0.05, true);
    this.anim!.play(clip, { dur: 0.48, fade: 0.08, out: 0.2 }); this.ctx.audio.play('dodge', this); this.ctx.world.particles.emit({ x: this.x, y: this.y + 0.15, z: this.z, n: 7, vel: 1.4, life: 0.55, size: 0.28, grow: 2, kind: 2, color: 0xa89878, alpha: 0.35 });
  }
  /** A charge spent to get out of a long stagger, throwing back whoever is close. */
  private breakFree(dir: number, back: boolean) { this.buffer = null; this.startDodge(dir, back); this.iframes = 0.6; this.say('Break free'); this.ctx.audio.play('ward', this); this.ctx.combat.fx.burst(this.x, this.y, this.z, 2.6, 0xffd692); for (const e of this.ctx.enemies) if (!e.dead && e.active && e.hostile && this.distTo(e) < 2.6 + e.radius) { const d = this.distTo(e) || 1; e.strain(12); e.push(((e.x - this.x) / d) * 5, ((e.z - this.z) / d) * 5); } }
  /** Finishes a broken enemy. */
  executeFoe(e: Enemy) { if (this.state !== 'move' && this.state !== 'attack') return false; this.readyBlade(); this.arms.interrupt(false); this.victim = e; this.state = 'execute'; this.t = 0; this.struck = false; this.blocking = false; this.iframes = 1.3; e.stagger = Math.max(e.stagger, 1.3); this.yaw = Math.atan2(e.x - this.x, e.z - this.z); e.meet(this.yaw + Math.PI); const clip = this.weapon === 'odachi' ? '2H_Melee_Attack_Jump_Chop' : this.weapon === 'katana' ? '1H_Melee_Attack_Jump_Chop' : '2H_Melee_Attack_Stab'; this.anim!.play(clip, { dur: 1.05, fade: 0.1, out: 0.2, clock: () => clipAt({ clip, dur: 1.05, from: 0.44, to: 0.56 }, this.t) }); this.ctx.slow(0.45); return true; }
  /** The handbell: hidden things answer it, and the dead lose their footing. */
  private bell() {
    const c = this.ctx; if (this.state !== 'move' || this.busy > 0 || this.swimming) return; if (this.mp < 10) { this.no('Not enough Mind'); return; } this.arms.interrupt(false); this.mp -= 10; this.busy = 0.8; this.anim!.play('Use_Item', { upper: true, dur: 0.8 });
    c.combat.later(0.3, () => { c.audio.play('handbell', this); c.world.particles.emit({ x: this.x, y: this.y + 1.3, z: this.z, n: 40, vel: 5, life: 1, size: 0.12, color: 0xffc870, glow: 1 }); c.combat.fx.burst(this.x, this.y, this.z, 5, 0xffc870); for (const e of c.enemies) if (!e.dead && e.active && e.hostile && e.def.undead && this.distTo(e) < 11 && !e.broken) { e.strain(e.def.boss ? 25 : 35); if (!e.broken) e.reel(e.def.boss ? 0.6 : 1.6); } c.world.things.forEach(t => { if (t.obj && (t.hidden || t.kind === 'chest' || t.kind === 'pickup') && t.obj.visible && Math.hypot(t.x - this.x, t.z - this.z) < 26) c.world.particles.emit({ x: t.x, y: t.y + 0.3, z: t.z, n: 26, spread: 0.3, vy: 2.4, vel: 0.3, life: 2.4, size: 0.2, color: 0x8ff0e0, glow: 1, drag: 0.2 }); }); });
  }
  // ---------- simulation
  /** A blow that lands holds the swing still for a moment, blade and hits together. */
  freeze(t: number) { this.hold = Math.max(this.hold, t); this.anim!.stop = Math.max(this.anim!.stop, t); }
  private beat(dt: number) {
    if (this.state !== 'attack' && (this.state !== 'art' || this.art?.dash)) { this.hold = this.owed = 0; return dt; } if (this.hold > 0) { const n = Math.min(this.hold, dt); this.hold -= n; if (this.state === 'attack') this.owed += n; return dt - n; }
    if (this.owed > 0 && this.t > this.swing!.to) { const n = Math.min(this.owed, dt * 0.6); this.owed -= n; return dt + n; } return dt;
  }
  /** Cuts whatever the blade passed through this step, once everyone's place is settled. */
  private carve(near: Actor | null, dt: number) {
    const s = this.swing, on = this.state === 'attack' && s ? this.cut : null, mark = near && aimAt((near as Enemy).def?.id, near.height); this.aim(on ? s : null, on?.path ?? null, this.t, near && { dist: this.distTo(near), lo: near.y - this.y + mark!.lo, hi: near.y - this.y + mark!.hi }, 0.3, dt, 0.35); if (!s || this.state !== 'attack') return;
    const o = { m: s.mult * this.power, e: s.mult * this.power * 0.55, p: s.posture * this.power, src: s.src, knock: s.knock, heavy: s.heavy && s.src !== 'riposte' }, C = this.ctx.combat, n = on ? C.carve(on.step(this.t, this.stand()), this.set, o) : this.t >= s.from && this.t <= s.to ? C.sweep(s.range, s.arc, this.set, o) : 0;
    if (n && !this.landed) { this.landed = true; if (this.arms.element) this.arms.spend(s.heavy ? 2.5 : 1); }
  }
  private queue(k: string) { this.buffer = { k, t: 0.4 }; }
  private take(k: string) { if (this.buffer?.k !== k) return false; this.buffer = null; return true; }
  private vitals(dt: number) {
    const c = this.ctx, S = c.stats, fight = c.combat.inCombat > 0; this.maxHp = S.maxHp; this.hp = Math.min(this.hp, S.maxHp); this.mp = Math.min(S.maxMp, this.mp + S.mpRegen * dt * (this.arms.chant ? 0 : fight ? 1 : 2.5)); if (this.gauge.tick(dt, { fight, speed: S.atb * (this.weary > 0 ? 0.5 : 1), guarding: this.blocking, held: !['move', 'attack', 'dodge'].includes(this.state) })) c.audio.play('ward', this);
    this.spDelay -= dt; if (this.spDelay <= 0 && !this.dead) this.sp = Math.min(S.maxSp, this.sp + S.spRegen * dt * (this.blocking ? 0.5 : 1) * (this.fed > 0 ? 1.4 : 1) * (this.weary > 0 ? 0.5 : 1)); this.postDelay -= dt; if (this.postDelay <= 0) this.posture = Math.max(0, this.posture - S.maxPosture * (0.12 + 0.16 * (this.hp / this.maxHp)) * (this.blocking ? 1.4 : 1) * dt); if (this.lastHurt > 9 && !fight && !this.dead) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.015 * dt);
    this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 0.4; const h = c.enemies.some(e => e.engaged && !e.dead && e.active && (e.def.boss || e.def.level >= this.P.level + 3)); if (h !== this.heart) { this.heart = h; c.refreshStats(); if (h) this.say('Dragon Heart'); } }
    const dot = this.tickStatus(dt); if (dot && !this.dead) { this.hp -= dot; if (this.hp <= 0) this.die(); }
  }
  update(dt: number, inp: InputManager, camYaw: number, lock: Actor | null, still = false) {
    const c = this.ctx, S = c.stats; this.beginStep(); this.rolled -= dt; this.marks.update(dt); this.wasT = this.t; this.t += this.beat(dt); this.iframes -= dt; this.lastHurt += dt; this.fed -= dt; this.riposte -= dt; this.weary -= dt; this.fort.left -= dt; this.guardT += dt; this.lastGuard += dt; if (this.buffer && (this.buffer.t -= dt) <= 0) this.buffer = null; this.vitals(dt); this.arms.tick(dt, this.tier);
    const free = this.state !== 'dead' && this.state !== 'talk' && this.state !== 'sleep' && !still; let ix = 0, iz = 0; if (free) { ix = (inp.down('right') ? 1 : 0) - (inp.down('left') ? 1 : 0); iz = (inp.down('forward') ? 1 : 0) - (inp.down('back') ? 1 : 0); } const mag = Math.hypot(ix, iz); let mx = 0, mz = 0; if (mag) { const s = Math.sin(camYaw), k = Math.cos(camYaw); mx = (iz * s - ix * k) / mag; mz = (iz * k + ix * s) / mag; } const dir = mag ? Math.atan2(mx, mz) : null;
    if (free && !this.unarmed && this.state === 'move') {
      if (inp.hit('dispel') && (this.arms.chant || this.arms.element)) {
        this.before = null; this.arms.interrupt(false); this.arms.release();
        this.say('Enchantment lifted');
      }
      if (inp.hit('sheath')) this.toggleBlade();
    }
    this.handling = Math.max(0, this.handling - dt);
    if (free) { if (!this.swimming && inp.hit('jump')) this.queue('jump'); if (!this.swimming && inp.hit('dodge')) this.queue('dodge'); }
    if (free && !this.unarmed) { if (inp.hit('quick')) this.quaff(); if (inp.hit('bell')) this.bell(); if (inp.hit('repeat')) { if (this.lastArt && ART[this.lastArt].weapon === this.weapon) this.useArt(this.lastArt); else this.no('Use an art from the command menu first'); } for (let i = 0; i < 4; i++) if (inp.hitCode('Digit' + (i + 1))) { if (inp.mouse(2)) this.quickArt(i); else this.draw(WEAPON_IDS[i]); } if (this.next) { if ((this.next.t -= dt) <= 0 || this.state === 'hurt') this.next = null; else if (this.state !== 'art' || this.linkable) { const id = this.next.id; this.next = null; if (id) this.useArt(id); else this.smartArt(); } } if (inp.hit('art')) this.smartArt(); if (inp.hit('swap')) this.draw(nextBlade(this.moment)); if (this.swap) { if ((this.swap.t -= dt) <= 0 || this.state === 'hurt') this.swap = null; else this.draw(this.swap.w); } for (const e of ELEMENT_KEYS) if (inp.hit(e as 'fire')) this.chant(e); }
    const w = c.world.waterAt(this.x, this.z), depth = w - this.y; this.swimming = depth > 1.15 && this.state !== 'dead'; if (this.swimming) this.arms.interrupt(false); const wade = clamp(depth, 0, 1.1);
    if (free && !this.unarmed && !this.swimming) { if (inp.mouseHit(0)) { this.holding = true; this.charge = 0; this.queue('light'); } if (this.holding) { this.charge += dt; if (!inp.mouse(0) || this.charge > 1.15) { this.holding = false; if (this.charge > 0.3) this.queue('heavy'); } } } else this.holding = false;
    // Guarding also cuts short a swing's wind-up or recovery, so a deflection is always a choice and never a lockout.
    const rmb = free && !this.unarmed && inp.mouse(2) && !this.swimming; if (rmb && this.state === 'attack' && this.weapon !== 'odachi' && (this.t < this.swing!.from || this.t > this.swing!.to + 0.03)) { this.state = 'move'; this.swinging = false; this.anim!.clear(this.swing!.clip, 0.1); } const guard = rmb && this.state === 'move' && this.body.grounded;
    if (guard && !this.blocking) { this.readyBlade(); if (!this.arms.allows('guard', this.tier)) this.arms.interrupt(false); this.window = this.lastGuard < 0.4 ? 0.5 : 1; this.lastGuard = 0; this.guardT = 0; } if (guard !== this.blocking) { this.blocking = guard; if (guard) this.anim!.play('Blocking', { upper: true, loop: true, fade: 0.09 }); else this.anim!.clear('Blocking', 0.14, true); }
    let vx = 0, vz = 0, accel = 14; const pace = this.arms.pace(this.tier), golden = pace === 0, strafing = this.blocking || golden || (!!lock && !inp.down('sprint')), canAct = this.state === 'move' && this.busy <= 0; this.busy -= dt;
    switch (this.state) {
      case 'move': {
        if (canAct && !this.swimming) { if (this.body.grounded && this.sp > 6 && this.take('dodge')) { this.startDodge(dir ?? this.yaw + Math.PI, !mag); break; } if (this.take('light')) { this.startSwing(false, lock, dir); break; } if (this.take('heavy')) { this.startSwing(true, lock, dir); break; } }
        const sprint = inp.down('sprint') && mag > 0 && this.sp > 1 && !this.blocking && !this.swimming && !this.arms.chant; if (sprint) this.use(c.combat.inCombat > 0 ? 12 * dt : 7 * dt); if (sprint && this.sp <= 1) this.spDelay = 1.2; let sp = this.swimming ? (inp.down('sprint') ? 4 : 3) : this.blocking ? 2.2 : sprint ? 7.7 : this.holding && this.charge > 0.25 ? 2.4 : 5.1; sp *= S.speed * (1 - this.slow) * (1 - wade * 0.35) * pace * (this.weapon === 'wakizashi' && this.arms.element === 'wind' ? 1.1 : 1); vx = mx * sp; vz = mz * sp; accel = this.body.grounded ? 13 : 3.5;
        if (!this.swimming && this.body.grounded && this.sp > 4 && this.busy <= 0 && !golden && this.take('jump')) { this.body.vy = 7.7; this.body.grounded = false; this.use(6); this.anim!.play('Jump_Start', { dur: 0.3, fade: 0.05 }); c.audio.play('jump'); this.air = 0.15; }
        if (strafing) this.turn(lock ? Math.atan2(lock.x - this.x, lock.z - this.z) : camYaw, 16, dt); else if (mag) this.turn(dir!, this.body.grounded ? 12 : 4, dt); break;
      }
      case 'attack': {
        const s = this.swing!, f = this.t; if (f < s.from && lock) this.faceTo(lock.x, lock.z, 14, dt); else if (f < s.from * 0.8 && mag) this.turn(dir!, 5, dt); const l = f < s.to ? s.lunge * (f < s.from ? 0.75 : 1) : 0, near = (this.mark = lock ?? c.combat.softTarget(s.range, this.yaw, 0.8)); let go = l; accel = 16;
        // Anyone within the swing's range is met by it: the step covers what the blade is short of, and stops before running past.
        if (near && this.cut && f < s.to) {
          const { stop, brake } = swordSpacing(this.cut.path.front * this.cut.long, this.radius, near.radius, (near as Enemy).def);
          const d = this.distTo(near), gap = d - stop;
          if (gap <= 0) {
            go = 0;
            if (brake) accel = 60;
          } else if (d < s.range + near.radius + 0.3) {
            const left = Math.max(dt, s.from + (s.to - s.from) * this.cut.path.mid - f);
            go = Math.min(gap / left, Math.max(l, 11));
            accel = 60;
          }
        }
        if (this.hold > 0) go = 0; vx = Math.sin(this.yaw) * go; vz = Math.cos(this.yaw) * go; this.swinging = f > s.from - 0.03 && f < s.to + 0.06;
        if (f >= s.from && !this.struck) { this.struck = true; c.audio.air(this.weapon, this); }
        if (f > s.to + 0.05) { if (this.sp > 6 && this.take('dodge')) { this.startDodge(dir ?? this.yaw + Math.PI, !mag); break; } if (this.take('light')) { this.startSwing(false, lock, dir, true); break; } if (this.take('heavy')) { this.startSwing(true, lock, dir); break; } } else if (f < s.from && this.weapon !== 'odachi' && this.sp > 6 && this.take('dodge')) { this.startDodge(dir ?? this.yaw + Math.PI, !mag); break; } if (f >= s.dur * 0.94) { this.state = 'move'; this.swinging = false; this.comboT = 0.9; } break;
      }
      case 'art': [vx, vz] = this.runArt(dt, mx, mz); accel = 40; break;
      case 'dodge': { const f = this.t / 0.46, v = 10.4 * (1 - f * f * 0.75) * Math.min(1.2, S.speed); vx = Math.sin(this.dodgeDir) * v; vz = Math.cos(this.dodgeDir) * v; accel = 40; if (this.t > 0.46) { this.rolled = 0.7; this.state = 'move'; this.model!.living!.dip(0.9); } break; }
      case 'execute': { const e = this.victim!, d = this.distTo(e), gap = e.radius + { katana: 1.15, odachi: 1.6, wakizashi: 0.85, tanto: 0.62 }[this.weapon]; this.swinging = this.t > 0.35 && this.t < 0.65; if (this.t < 0.5 && d > 0.05) { /* Eases into the right distance for this blade, or half a step back out of it, so that the bodies never run through each other. */ const go = clamp((d - gap) * 12, -3, 7); vx = ((e.x - this.x) / d) * go; vz = ((e.z - this.z) / d) * go; accel = 40; } if (this.t > 0.52 && !this.struck) { this.struck = true; c.audio.play('execute', this); c.shake(0.6); c.world.particles.emit({ x: e.x, y: e.y + e.height * 0.6, z: e.z, n: 40, vel: 7, life: 0.6, size: 0.2, kind: 1, color: this.arms.element ? elColor(this.arms.element) : 0xffd34d, glow: 1, gravity: 4 }); e.execute(Math.round(S.phys * (this.weapon === 'tanto' ? 8 : 5.5))); this.gain(0.5, 'execute'); this.mp = Math.min(S.maxMp, this.mp + 14); this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.08); this.posture *= 0.4; this.practise('execute', e); if (this.arms.element && this.arms.element !== 'golden' && this.knows('e_feed')) { this.arms.refill(); this.say('Second Breath'); } if (this.weapon === 'tanto' && this.knows('t_dread')) for (const o of c.combat.hostile()) if (o !== e && !o.broken && !o.asleep && this.distTo(o) < 8 + o.radius) o.reel(o.def.boss ? 0.6 : 1.3, 'Falters'); this.marks.executed(e); } if (this.t > 1.05) { this.state = 'move'; this.swinging = false; this.victim = null; } break; }
      case 'hurt': if (this.stagger >= 0.5 && this.t < this.stagger - 0.1 && free && inp.hit('dodge') && this.pay(1, 'break free')) { this.breakFree(dir ?? this.yaw + Math.PI, !mag); break; } if (this.t > this.stagger) this.state = 'move'; break;
      case 'dead': case 'talk': case 'sleep': break;
    }
    this.chain.tick(dt); this.comboT -= dt; if (this.comboT <= 0 && this.state === 'move') this.combo = 0; this.chantFx(dt);
    const k = 1 - Math.exp(-accel * dt); this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; const was = this.body.grounded, vy = this.body.vy;
    if (this.swimming) { if (this.anim!.playing(this.aloft)) this.anim!.clear(this.aloft, 0.2);
      const vertical = free ? Number(inp.down('dive')) - Number(inp.down('jump')) : 0;
      const clearance = Math.max(0, w - c.phys.groundAt(this.x, this.z) - 1.57);
      this.diveDepth = clamp(this.diveDepth + vertical * (vertical > 0 ? 2.8 : 4) * dt, 0, clearance);
      this.body.vy = damp(this.body.vy, (w - 1.22 - this.diveDepth - this.y) * 5, 8, dt);
      if (this.submerged && Math.random() < dt * 5) c.world.particles.emit({ x: this.x, y: this.y + 1.3, z: this.z, n: 2, spread: 0.16, up: 1.3, life: 1.2, size: 0.06, color: 0xaff2ff, alpha: 0.6 });
      this.step(this.vx, this.vz, dt, 0); this.body.grounded = false; this.airTop = this.y; this.air = 0; if (!this.submerged && mag && Math.random() < dt * 6) c.world.particles.emit({ x: this.x, y: w + 0.05, z: this.z, n: 2, spread: 0.4, up: 1, life: 0.5, size: 0.12, color: 0xd8eef0, alpha: 0.6, gravity: 4 }); }
    else { this.diveDepth = 0; this.step(this.vx, this.vz, dt); if (!this.body.grounded) { this.air += dt; this.airTop = Math.max(this.airTop, this.y); if (this.air > 0.22 && !this.anim!.playing(this.aloft) && this.state === 'move') { this.aloft = WEAPONS[this.weapon].two && !this.stowed ? 'Air_2H' : 'Air'; this.anim!.play(this.aloft, { hold: true, fade: 0.12, clock: () => clamp((7 - this.body.vy) / 15) }); } } else { if (!was && this.air > 0.18) { this.anim!.clear(this.aloft, 0.14); this.anim!.clear('Jump_Start', 0.1); this.model!.living!.dip(clamp(-vy * 0.3, 0.6, 3.2)); /* Coming down on the run, the knees take it and the legs keep going. */ if (this.state === 'move' && Math.hypot(this.vx, this.vz) < 2) this.anim!.play('Jump_Land', { dur: 0.42, fade: 0.06, out: 0.24 }); c.audio.play('land', this); if (vy < -7) c.world.particles.emit({ x: this.x, y: this.y + 0.1, z: this.z, n: 8, vel: 1.5, life: 0.6, size: 0.3, grow: 2, kind: 2, color: 0xa89878, alpha: 0.4 }); const drop = this.airTop - this.y; if (drop > 8 && depth < 0.6) this.hurtBy((drop - 7) * 9, 'fall'); } this.air = 0; this.airTop = this.y; if (this.body.onTerrain && depth < 0.3) { this.safe.x = this.x; this.safe.y = this.y; this.safe.z = this.z; } } }
    const hs = Math.hypot(this.x - this.prev.x, this.z - this.prev.z) / dt; this.speedNow = hs; const td = angleDelta(this.prevYaw, this.yaw) / dt; this.lean = damp(this.lean, clamp(-td * 0.035 * Math.min(1, hs / 5), -0.2, 0.2), 8, dt);
    const heel = this.model!.living!.steps, trod = heel !== this.stepPhase; this.stepPhase = heel; if (this.body.grounded && hs > 0.8 && this.state === 'move') { if (trod) { c.audio.step(depth > 0.1 ? 'water' : this.surface(), this, hs); if (depth > 0.1) c.world.particles.emit({ x: this.x, y: w + 0.05, z: this.z, n: 5, spread: 0.2, up: 2.2, vel: 0.8, life: 0.45, size: 0.09, color: 0xd8eef0, gravity: 7, alpha: 0.7 }); else if (hs > 6) c.world.particles.emit({ x: this.x, y: this.y + 0.08, z: this.z, n: 2, vel: 0.5, life: 0.5, size: 0.22, grow: 2, kind: 2, color: 0x9a8a6a, alpha: 0.3 }); } }
    this.carve(this.state === 'attack' ? this.mark : null, dt); this.locomotion(hs, strafing);
  }
  private chantFx(dt: number) { const k = this.arms.chant; if (!k || (this.motes -= dt) > 0) return; this.motes = 0.05; const a = this.ctx.time * 5, g = k.el === 'golden', r = (g ? 1.8 : 1.1) * (1 - (k.t / k.dur) * 0.5); for (const o of g ? [0, 1.57, 3.14, 4.71] : [0, 3.14]) this.ctx.world.particles.emit({ x: this.x + Math.sin(a + o) * r, y: this.y + 0.3 + (k.t / k.dur) * 1.3, z: this.z + Math.cos(a + o) * r, vy: 1, life: 0.7, size: g ? 0.28 : 0.2, color: g ? [0xff7a34, 0x8fdcff, 0xd3b6ff, 0x9ff0b4][Math.round(o / 1.57)] : elColor(k.el), glow: 1 }); }
  surface() { if (this.ctx.world.zone !== 'vale' || !this.body.onTerrain) return this.ctx.world.here?.def.step ?? 'wood'; const s = this.ctx.world.gen.splatAt(this.x, this.z); return s.path > 0.4 ? (this.z < -190 ? 'stone' : 'dirt') : this.ctx.world.gen.slope(this.x, this.z) > 0.8 ? 'stone' : 'grass'; }
  private locomotion(v: number, strafe: boolean) {
    const L = this.model!.living!; if ((this.carryT -= 1 / 60) < 0) { this.carryT = 0.5; this.carry(); } L.grounded = this.body.grounded && !this.swimming && !this.dead; L.look = null; const mark = this.ctx.combat.lock ?? (this.ctx.combat.inCombat > 0 ? this.victim ?? this.mark : null); if (mark && !mark.dead && !this.dead) L.look = this.eye.set(mark.x, mark.y + mark.height * 0.75, mark.z); else if (this.state === 'talk' && this.facedAt) L.look = this.eye.set(this.facedAt.x, this.y + 1.45, this.facedAt.z);
    if (this.swimming) { const k = clamp(v / 1.6); this.anim!.loco({ Swim_Idle: 1 - k, Swim: k }, 0.62 + v * 0.07, 'Swim_Idle'); return; } const alert = strafe || this.state !== 'move' || this.chain.hits > 0 || this.ctx.combat.inCombat > 0; this.model!.arms?.face(alert); const idle = alert && (this.weapon === 'katana' || this.weapon === 'odachi') ? '2H_Melee_Idle' : 'Idle', w: Record<string, number> = {}; if (v < 0.25) { this.anim!.loco({ [idle]: 1 }, 0, idle); this.bored(alert); return; } this.idleT = 0;
    const run = clamp((v - 2) / 1.8), still = clamp(1 - v / 0.9); w[idle] = still; if (strafe) { const a = angleDelta(this.yaw, Math.atan2(this.vx, this.vz)), f = Math.cos(a), s = Math.sin(a); const add = (k: string, n: number) => { if (n > 0.02) w[k] = (w[k] ?? 0) + n * n * (1 - still); }; const F = Math.max(0, f), B = Math.max(0, -f); add('Running_A', F * Math.sqrt(run)); add('Walking_A', F * Math.sqrt(1 - run)); add('Running_Back', B * Math.sqrt(run)); add('Walking_Backwards', B * Math.sqrt(1 - run)); add('Running_Strafe_Left', Math.max(0, s)); add('Running_Strafe_Right', Math.max(0, -s)); } else { w.Walking_A = (1 - run) * (1 - still); w.Running_A = run * (1 - still); } this.anim!.loco(w, cadence(w, v, 0.96), idle);
  }
  private eye = new THREE.Vector3(); private facedAt: { x: number; z: number } | null = null; private idleT = 0; private carryT = 0; private aloft = 'Air';
  /** Left alone, he fusses with whichever blade is out. */
  private bored(alert: boolean) { if (!MANNERISMS || alert || this.state !== 'move' || this.busy > 0) { this.idleT = 0; return; } this.idleT += 1 / 60; if (this.idleT > 7) { this.idleT = -4 - Math.random() * 6; this.anim!.play({ katana: 'Fuss_Edge', odachi: 'Fuss_Shoulder', wakizashi: 'Fuss_Edge', tanto: 'Fuss_Toss' }[this.weapon], { upper: true, fade: 0.3, out: 0.3 }); } }
  /** He starts out bent under it, and stands a little straighter for every voice given back. */
  private carry() { if (!MANNERISMS) return; const n = ['voice_root', 'voice_stone', 'voice_water', 'voice_flame'].filter(v => Inv.count(this.P, v) > 0).length, hurt = 1 - this.hp / this.maxHp; this.model!.living!.weary = 1 - n * 0.36 + hurt * hurt * 1.2; }
  quaff() { const p = this.P; if (this.hp >= this.maxHp) return; const id = this.maxHp - this.hp > 130 && Inv.count(p, 'potion_hp2') ? 'potion_hp2' : Inv.count(p, 'potion_hp') ? 'potion_hp' : 'potion_hp2'; if (!Inv.count(p, id)) { this.no('No healing draughts left'); return; } if (this.busy > 0 || this.state !== 'move') return; this.consume(id); }
  consume(id: string) { const u = ITEMS[id].use; if (!u || !Inv.remove(this.ctx.save.player, id)) return false; this.hp = Math.min(this.maxHp, this.hp + (u.hp ?? 0)); this.mp = Math.min(this.ctx.stats.maxMp, this.mp + (u.mp ?? 0)); this.sp = Math.min(this.ctx.stats.maxSp, this.sp + (u.sp ?? 0)); if (u.cure) this.status = []; if (u.buff) this.fed = u.buff.time; this.busy = 0.5; this.anim!.play('Use_Item', { upper: true, dur: 0.9 }); this.ctx.audio.play('drink'); this.ctx.world.particles.emit({ x: this.x, y: this.y + 1, z: this.z, n: 14, spread: 0.5, up: 1.6, life: 0.9, size: 0.12, color: u.hp ? 0xff7a5a : 0x7ab0ff, glow: 1 }); this.ctx.bus.emit('inventoryChanged', {}); return true; }
  // ---------- defence
  /** Posture damage taken. At the limit the guard breaks and leaves an opening. */
  strain(n: number) { this.posture += n; this.postDelay = 1.1; if (this.posture < this.ctx.stats.maxPosture) return; this.posture = 0; this.setHurt(1.15, 'Guard_Break'); this.arms.interrupt(); this.say('Guard broken', 'bad'); this.ctx.audio.play('slam', this); this.marks.crushed(); }
  /** Damage that no defence applies to. */
  scorch(n: number) { this.hurtBy(n, 'repel'); }
  private hurtBy(n: number, src: string) { const d = Math.max(1, Math.round(n)); this.hp -= d; this.lastHurt = 0; this.model!.flash = GLINT; this.ctx.number(this.x, this.y + 1.9, this.z, String(d), 'hurt'); this.ctx.audio.play('hurt', this); this.ctx.combat.tele.add({ k: 'hurt', dmg: d, foe: src }); if (this.ctx.combat.tally) this.ctx.combat.tally.taken += d; if (this.hp <= 0) this.die(); }
  /** Answers a blow. No single defence works against every kind. */
  receive(h: Hit): Answer {
    const c = this.ctx, S = c.stats; if (this.dead || this.state === 'talk' || this.state === 'sleep') return 'none'; const foe = h.attacker as Enemy | undefined, blow: Blow = h.blow ?? 'strike', tally = c.combat.tally, log = (how: string) => c.combat.tele.add({ k: 'defence', how, blow, foe: foe?.def.id ?? '' }), front = h.at ? { x: h.at.x + Math.sin(this.yaw) * 0.25, y: h.at.y, z: h.at.z + Math.cos(this.yaw) * 0.25 } : { x: this.x + Math.sin(this.yaw) * 0.7, y: this.y + 1.2, z: this.z + Math.cos(this.yaw) * 0.7 };
    if (this.state === 'execute') return 'evade'; const A = this.art; if (this.state === 'art' && A && this.t < A.stance && (blow === 'strike' || blow === 'thrust' || h.projectile)) { log('reversal'); if (tally) tally.counters++; this.reverse(foe, A); return 'counter'; }
    const d = resolveDefence({ blow, guarding: this.blocking, heldFor: this.guardT, window: S.deflect * this.window, facing: this.facing(h.from), dodging: this.state === 'dodge', safe: this.iframes > 0, into: Math.cos(angleDelta(this.dodgeDir, Math.atan2(h.from.x - this.x, h.from.z - this.z))) > 0.3, airborne: !this.body.grounded && this.air > 0.06, damage: h.dmg * 0.55, guard: S.guard, projectile: h.projectile });
    if (d.kind === 'evade') { log('evade'); this.gain(0.08, 'evade'); if (this.state === 'dodge' && this.weapon === 'wakizashi' && this.knows('w_near') && this.riposte < 0.9) { this.riposte = 1.3; this.say('Near thing'); } this.grow('agi', 0.12); return 'evade'; }
    if (d.kind === 'step' || d.kind === 'leap') { log(d.kind); if (tally) tally.counters++; this.iframes = Math.max(this.iframes, 0.4); this.riposte = 1.4; this.gain(0.3, d.kind); this.grow('agi', 0.3); this.practise('counter', foe); this.say(d.kind === 'step' ? 'Step counter' : 'Over the sweep'); c.audio.play('parry', this); c.slow(0.2); foe?.strain(foe.def.posture * 0.2 + 12); foe?.press(6); return 'counter'; }
    if (d.kind === 'deflect') {
      log('deflect'); if (tally) tally.deflects++; c.audio.play('parry', this); c.world.particles.emit({ ...front, n: 26, vel: 6, life: 0.4, size: 0.14, kind: 1, color: this.arms.element ? elColor(this.arms.element) : 0xffe0a0, glow: 1, gravity: 6 }); c.shake(0.22); c.slow(0.09); this.anim!.play('Block_Attack', { upper: true, dur: 0.4 }); this.lastGuard = 9; this.comboT = Math.max(this.comboT, 1.3); this.chain.keep(); this.posture = Math.max(0, this.posture - 8); this.sp = Math.min(S.maxSp, this.sp + 8); this.mp = Math.min(S.maxMp, this.mp + 2); this.riposte = 0.95; this.gain(0.2, 'deflect'); this.grow('dex', 0.14); this.practise('deflect', foe); this.say('Deflected'); if (this.weapon === 'katana') { if (this.knows('k_wrist')) this.gauge.prime(); if (this.knows('k_steel')) c.combat.wave(foe ? Math.atan2(foe.x - this.x, foe.z - this.z) : this.yaw, 20, 0.3, 1.1, { m: 0.7, e: 0.6, p: 12, src: 'Returning Steel', echo: true }); }
      if (foe && !h.projectile) { const heavy = blow === 'thrust' ? 1.5 : 1; foe.strain({ katana: 28, odachi: 36, wakizashi: 32, tanto: 22 }[this.weapon] * S.posture * heavy * (foe.def.boss ? 1.25 : 1)); if (heavy > 1) foe.press(6); if (!foe.def.boss && foe.def.posture < 100 && !foe.broken) foe.reel(0.55, ''); } this.marks.deflect(foe); return 'deflect';
    }
    if (this.fort.left > 0 && this.fort.hits > 0) { log('fortress'); this.fort.hits--; c.audio.play('frost', this); c.world.particles.emit({ x: this.x, y: this.y + 1, z: this.z, n: 24, vel: 4, life: 0.6, size: 0.16, color: 0xbfeaff, glow: 1, gravity: 5 }); foe?.feed('chill', 60, 6); return 'guard'; }
    let dmg = h.dmg * DIFFICULTY[this.P.difficulty].dmg; if (d.kind === 'guard') {
      log('guard'); this.arms.jolt(0.25); dmg = mitigate(dmg * (1 - S.guard), S.defense); c.audio.play('block', this); c.world.particles.emit({ ...front, n: 9, vel: 3, life: 0.3, size: 0.1, kind: 1, color: 0xffd0a0, glow: 1 }); this.anim!.play('Block_Hit', { upper: true, dur: 0.35 }); this.jar(h, 0.45); this.grow('end', 0.06); if (dmg >= 1) this.hurtQuiet(dmg, foe); const l = Math.hypot(this.x - h.from.x, this.z - h.from.z) || 1; this.push(((this.x - h.from.x) / l) * h.knock * 0.4, ((this.z - h.from.z) / l) * h.knock * 0.4); if (!this.dead) this.strain(d.posture); return 'guard';
    }
    // Struck. A raised guard still takes the edge off a heavy blow, at a steep price in posture.
    log('hit'); this.gauge.falter(); if (this.weapon === 'wakizashi' && this.knows('w_keep')) this.chain.halve(); else this.chain.drop(); if (h.at) c.world.particles.emit({ x: h.at.x, y: h.at.y, z: h.at.z, n: 12, vel: 2.6, vx: h.at.dx * 2, vz: h.at.dz * 2, up: 1, life: 0.5, size: 0.13, color: 0xc8382c, gravity: 8 }); const crushed = this.blocking && blow === 'heavy' && this.facing(h.from) > 0.1; if (crushed) dmg *= 0.65; if (this.state === 'art') dmg *= 0.8; dmg = Math.max(1, Math.round(mitigate(dmg, S.defense))); this.hurtBy(dmg, foe?.def.id ?? ''); c.shake(Math.min(0.7, 0.18 + dmg / 70)); if (this.dead) return 'hit'; const dx = this.x - h.from.x, dz = this.z - h.from.z, l = Math.hypot(dx, dz) || 1; this.push((dx / l) * h.knock, (dz / l) * h.knock); if (h.status) this.afflict(h.status, h.dmg, 0.35); this.grow('end', 0.14);
    if (dmg > this.maxHp * 0.05) this.arms.interrupt(); else this.arms.jolt(0.5); const planted = this.weapon === 'odachi' && this.state === 'attack' && this.knows('o_plant'); if (this.state !== 'art') { if (this.state !== 'dodge' && !planted) this.setHurt(h.heavy ? 0.55 : 0.28, h.heavy && this.facing(h.from) > -0.2 ? 'Hit_B' : 'Hit_A'); this.jar(h, h.heavy ? 1.15 : 0.7); this.iframes = Math.max(this.iframes, h.heavy ? 0.7 : 0.4); } this.strain(crushed ? 45 : 8 + dmg * 0.25); return 'hit';
  }
  /** The body gives way to a blow from the side it came from. */
  private jar(h: Hit, power: number) { const x = this.x - h.from.x + (h.at?.dx ?? 0) * 0.6, z = this.z - h.from.z + (h.at?.dz ?? 0) * 0.6; this.model!.living!.hit(x, z, power); this.model!.living!.dip(power * 0.7); }
  private hurtQuiet(n: number, foe?: Enemy) { const d = Math.round(n); this.hp -= d; this.lastHurt = 0; this.ctx.number(this.x, this.y + 1.9, this.z, String(d), 'hurt'); this.ctx.combat.tele.add({ k: 'hurt', dmg: d, foe: foe?.def.id ?? '' }); if (this.ctx.combat.tally) this.ctx.combat.tally.taken += d; if (this.hp <= 0) this.die(); }
  /** Dragon Reversal and Shadow Reversal: the enemy's own attack becomes the opening. */
  private reverse(foe: Enemy | undefined, A: Running) {
    const c = this.ctx, shadow = A.def.id === 'shadow_reversal'; A.stance = -1; this.iframes = 0.7; this.gain(shadow && this.knows('w_shade') ? 1 : 0.3, 'reversal'); this.grow('dex', 0.3); this.practise('reversal', foe); this.say(shadow ? 'Shadow Reversal' : 'Dragon Reversal'); c.audio.play('parry', this); c.audio.play('crit', this); c.slow(0.28); c.shake(0.4); if (!foe || foe.dead) return; this.yaw = Math.atan2(foe.x - this.x, foe.z - this.z); if (this.distTo(foe) > 6) return;
    if (shadow) { const d = foe.radius + 1, x = foe.x + Math.sin(this.yaw) * d, z = foe.z + Math.cos(this.yaw) * d, y = c.phys.groundAt(x, z); if (Math.abs(y - this.y) < 1.2 && c.phys.los(this.x, this.y + 1, this.z, x, y + 1, z)) { c.world.particles.emit({ x: this.x, y: this.y + 1, z: this.z, n: 24, vel: 2, life: 0.6, size: 0.3, kind: 2, color: 0x2a2030, alpha: 0.7 }); this.teleport(x, y, z, this.yaw + Math.PI); } this.riposte = 1.5; }
    this.trail.color(elColor(A.el)); this.anim!.play('1H_Melee_Attack_Slice_Horizontal', { dur: 0.5, fade: 0.03 }); this.t = A.def.dur - 0.45; c.combat.strike(foe, { m: shadow ? 1.8 : 2.4, e: shadow ? 1.4 : 2.8, p: shadow ? 38 : 66, src: A.def.name, el: A.el, art: true, heavy: true, knock: 4 }); foe.press(6); if (!foe.def.boss) foe.interrupt();
  }
  private setHurt(t: number, clip: string) { if (this.state === 'art') this.endArt(); this.state = 'hurt'; this.t = 0; this.stagger = t; this.swinging = false; this.holding = false; this.blocking = false; this.anim!.clear('Blocking', 0.05, true); this.anim!.play(clip, { dur: t + 0.15, fade: 0.06 }); }
  private die() { if (this.dead) return; if (this.ctx.training) { this.hp = 1; return; } this.hp = 0; this.dead = true; this.state = 'dead'; this.swinging = false; this.blocking = false; this.art = null; this.arms.reset(); this.showAura(); this.anim!.clear(undefined, 0.1, true); this.model!.living!.grounded = false; this.anim!.play('Death_A', { hold: true, dur: 0.9, fade: 0.06 }); this.ctx.audio.play('death', this); this.ctx.bus.emit('playerDied', {}); }
  revive(full = true) { this.dead = false; this.state = 'move'; this.status = []; this.anim!.clear(undefined, 0.2); if (full) { const S = this.ctx.stats; this.hp = S.maxHp; this.mp = S.maxMp; this.sp = S.maxSp; } this.posture = 0; this.gauge.reset(); this.chain.drop(); this.marks.clear(); this.before = null; this.unpaid = null; this.sung = 0; this.swap = null; this.next = null; this.weary = 0; this.iframes = 2; this.airTop = this.y; }
  talk(on: boolean, face?: { x: number; z: number }) { if (this.dead) return; this.state = on ? 'talk' : 'move'; this.vx = this.vz = 0; this.swinging = false; this.blocking = false; this.holding = false; this.anim!.clear(undefined, 0.15); this.facedAt = on && face ? face : null; if (on && face) this.yaw = Math.atan2(face.x - this.x, face.z - this.z); }
  gesture(clip: string, t: number) { this.busy = t; this.vx = this.vz = 0; this.anim!.play(clip, { dur: t + 0.15 }); }
  /** Drops any held attack, for when input is taken away. */
  letGo() { this.holding = false; this.charge = 0; this.buffer = null; }
  resetFall() { this.diveDepth = 0; this.airTop = this.y; this.air = 0; }
  render(alpha: number, dt: number) {
    const stow = this.swimming || this.sheathed;
    if (stow !== this.stowed && (this.swimming || this.handling <= HANDLE_TIME / 2) && this.state !== 'attack' && this.state !== 'art') {
      this.stowed = stow; this.showWeapon();
      if (this.handling) { if (stow) this.ctx.audio.sheath(this); else this.ctx.audio.draw(this.weapon, this); }
    } const m = this.model!.root; this.wet = damp(this.wet, this.swimming ? 1 : 0, 7, dt); this.swimPitch = damp(this.swimPitch, this.swimming ? clamp(this.speedNow / 2.6) * 1.12 + 0.1 - clamp(this.body.vy * 0.15, -0.48, 0.48) : 0, 5, dt); if (this.wet < 0.01) this.wet = this.swimPitch = 0;
    super.render(alpha, dt);
    const fitting = this.handling && !this.swimming && !this.unarmed && this.state === 'move';
    const offset = Math.abs(this.handling / HANDLE_TIME - 0.5);
    const contact = fitting ? 1 - THREE.MathUtils.smoothstep(offset, 0.055, 0.42) : 0;
    if (contact) this.model!.handleBlade(this.weapon, contact);
    // Per-mesh weights ensure a cancelled draw restores both edge and glow
    // on the very next frame, including when a previously worn blade is reused.
    const steel = this.model!.weapon()?.morphTargetInfluences;
    const glow = this.aura?.morphTargetInfluences;
    const buried = THREE.MathUtils.smoothstep(contact, 0.10, 0.96);
    if (steel) steel[0] = buried;
    if (glow) glow[0] = buried;
    m.rotation.z = this.lean; m.rotation.x = this.leanNow * (1 - this.wet) + this.swimPitch; /* Laid out flat, the body turns about its middle rather than its heels. */ m.position.set(0, 0.35 * this.wet + (1 - Math.cos(this.swimPitch)) * 0.75, -Math.sin(this.swimPitch) * 0.9); if (!this.aura?.parent) return;
    const el = this.arms.element; (this.aura.material as THREE.MeshBasicMaterial).opacity = 0.42 + Math.sin(this.ctx.time * 9) * 0.12; if (el && !this.stowed && dt && Math.random() < dt * (el === 'golden' ? 45 : 22) && this.model!.blade(this.a, this.b)) { const k = 0.2 + Math.random() * 0.8; this.ctx.world.particles.emit({ x: this.a.x + (this.b.x - this.a.x) * k, y: this.a.y + (this.b.y - this.a.y) * k, z: this.a.z + (this.b.z - this.a.z) * k, vy: el === 'fire' ? 1.2 : el === 'ice' ? -0.5 : 0.2, spread: 0.05, vel: el === 'thunder' ? 1.2 : 0.3, life: 0.5, size: 0.13, kind: el === 'thunder' ? 1 : 0, color: elColor(el), glow: 1 }); }
  }
}
