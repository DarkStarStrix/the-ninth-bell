import { journeyPower } from '../progression/Foes';
import { trialRank } from '../progression/Trials';
import { fangOf, type Fang } from '../data/fangs';
import * as THREE from 'three';
import { Enemy, type EnemyOpts } from './Enemy';
import type { Hit } from './Actor';
import type { Ctx } from '../core/Ctx';
import type { DragonBeat } from '../core/EventBus';
import { DIFFICULTY } from '../core/GameState';
import { ENEMIES, type EnemyAttack } from '../data/enemies';
import { ARENA, BARS, BLOWS, COIL_CUT, GOLD, LAST, SAID, SLOW, TIP, type Move } from '../data/kinryu';
import { between, bodyOf, type Body, type Edge, type Part } from '../combat/swings';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { HIP, NECK_LEN, NODES, Pose, SHOULDER, Spine, TAIL, girth } from './dragon/spine';
import { Skin } from './dragon/Skin';
import { Hazards } from './dragon/Hazards';

type Act = Generator<void, void, void>; type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), LEG = 3.72, SNOUT = 2.9, H = Spine.STAND, TURN = Math.PI * 2;
const ease = (k: number) => k * k * (3 - 2 * k), snap = (k: number) => 1 - (1 - k) ** 3;
/** The way round from `a` to `b` in the direction `dir`, 0 to a full turn. */
const round = (a: number, b: number, dir = 1) => { const q = ((b - a) * dir) % TURN; return q < 0 ? q + TURN : q; };
/** What stands in for each moment until it has a sound of its own. */
const NOISE: Partial<Record<DragonBeat, [string, number][]>> = { wake: [['summon', 0.6], ['toll', 0.7]], roar: [['growl', 0.5], ['howl', 0.5], ['burst', 0.6]], claw: [['swing_heavy', 0.7]], bite: [['bite', 0.6], ['swing_heavy', 0.8]], slam: [['slam', 0.8]], charge: [['growl', 0.45], ['gust', 0.7]], hurt: [['hit_stone', 0.7], ['growl', 0.8]], reel: [['howl', 0.5]], barStart: [['growl', 0.45]], gold: [['toll', 1]], great: [['burst', 0.5], ['gust', 0.6]], answered: [['parry', 1], ['toll', 1]], calm: [['toll', 0.8]] };
/** What comes out of the throat, by blow. */
const BREATH: Record<string, string> = { gale: 'gust', frost: 'frost', fire: 'fire' };

/** The last fight. One long body on a moving spine, four bars of health, and a turn-taking rhythm: a string of blows, each with its sign, then a real rest with its head on the stones.
 *  Its place as the rest of the game sees it (x, y, z) is whichever part of it the player can best reach. */
export class Dragon extends Enemy {
  readonly spine: Spine; readonly skin = new Skin(); readonly haz: Hazards; private pic = new Pose();
  /** The bar being fought, 0 to 3. */ bar = 0; /** The second half of the last bar. */ gold = false; calm = false;
  /** Lines (by number) and tips (in words) asked for, for whoever shows them. */ says: (number | string)[] = [];
  /** What it is doing: `over` comes before `main`. */ private main: Act | null = null; private over: Act | null = null; private dt = 1 / 60;
  /** Moves already shown, turns taken in this bar, strings used, and turns since it last moved house. */ private taught = new Set<Move>(); private turnNo = 0; private used = 0; private stayed = 0;
  /** Nothing can hurt it: between bars, waking, at peace. */ sealed = true; /** The great attack has been answered, or given up. */ private free = false; private tries = 0;
  /** Health lost since the coil closed. */ private cut = 0; private binding = false;
  /** How hard the air moves about it. */ private wild = 1; private awake = false;
  private done = false; private last: Edge | null = null; private flinch = V(); private parts: Body[] = []; private partsAt = -1; private hot = new THREE.Color();
  readonly fang?: Fang;
  readonly rank: number;
  battleTime = 0;
  private readonly arena: typeof ARENA;
  constructor(ctx: Ctx, id: string, home: Enemy['home'], unique?: string, opts: EnemyOpts & { arena?: typeof ARENA } = {}) {
    super(ctx, id, home, unique, { ...opts, def: { ...(opts.def ?? ENEMIES[id]) } });
    this.fang = fangOf(id);
    this.rank = this.fang && this.again ? trialRank(ctx.save.player, id) : 0;
    this.arena = opts.arena ?? (this.fang ? { x: this.fang.ox, y: 0, z: 0, r: 18 } : ARENA);
    if (this.fang) this.skin.adorn(this.fang.bar, this.fang.color);
    this.stays = true; this.haz = new Hazards(ctx, this); this.spine = new Spine((x, z) => (Math.hypot(x - this.arena.x, z - this.arena.z) < this.arena.r + 0.4 ? this.arena.y : this.arena.y - 70)); ctx.world.scene.add(this.skin.group);
    this.spine.onStep = (_i, p) => { this.beat('step', undefined, p); ctx.world.particles.emit({ x: p.x, y: p.y + 0.1, z: p.z, n: 5, spread: 0.6, vel: 1.2, up: 0.5, life: 0.7, size: 0.5, grow: 2, kind: 2, color: 0x8a8274, alpha: 0.35 }); };
    this.arm(this.fang?.bar ?? 0); this.hp = this.maxHp; this.hot.setHex(BARS[this.bar].color); this.skin.voice.copy(this.hot); this.wound(); this.main = this.rising();
  }
  /** Health and stance of one bar. */
  private arm(i: number) { const B = BARS[i], d = this.def, k = d.hp / BARS[0].hp; this.bar = i; this.maxHp = Math.round((this.fang ? d.hp * (this.rank ? 1.04 + 0.16 * this.rank : 1) : B.hp * k) * DIFFICULTY[this.ctx.save.player.difficulty].hp); if (!this.fang) d.posture = B.posture; d.aff = { golden: 'weak', ...B.aff }; this.posture = 0; this.ghostHp = 0; }
  get bars() { return { of: this.fang ? 1 : BARS.length, at: this.fang ? 0 : this.bar, voice: this.gold ? GOLD.name : BARS[this.bar].name, color: this.gold ? GOLD.color : BARS[this.bar].color }; }
  /** Colour of the signs it draws on the ground. */
  private get tint() { return this.gold ? GOLD.color : BARS[this.bar].sign; }
  // ---------- where it is
  private get S() { return this.spine.now.at[SHOULDER]; }
  private at(r: number, a: number, y = H) { return V(this.arena.x + Math.sin(a) * r, this.arena.y + y, this.arena.z + Math.cos(a) * r); }
  private angle(p: { x: number; z: number }) { return Math.atan2(p.x - this.arena.x, p.z - this.arena.z); }
  private get ahead() { return this.spine.tangent(this.spine.s, V()).setY(0).normalize(); }
  /** Flat direction and distance from the shoulders to the player. */
  private to(): { d: V3; L: number } { const p = this.ctx.player, S = this.S, d = V(p.x - S.x, 0, p.z - S.z), L = d.length() || 1; return { d: d.divideScalar(L), L }; }
  private get up() { return this.S.y > this.arena.y + H + 0.6 || this.spine.now.at[HIP].y > this.arena.y + H + 0.6; }
  private get snout() { const n = this.spine.now; return V(0, -0.12, SNOUT).applyQuaternion(n.look).add(n.head); }
  /** Where the ankle of a leg really is: no further from its joint than the leg is long, exactly as it is drawn. */
  private ankle(i: number) { const s = this.spine, h = s.hip(i, V()), a = s.now.feet[i].clone(); a.y += 0.38; const d = a.clone().sub(h), l = d.length(); if (l > LEG) a.copy(h).addScaledVector(d, LEG / l); return { h, a, f: V(0, 0, 1).applyQuaternion(s.now.turn[i < 2 ? SHOULDER : HIP]).setY(0).normalize() }; }
  bodies(): Body[] {
    if (this.partsAt === this.spine.t) return this.parts; this.partsAt = this.spine.t; const P = this.spine.now.at, L: Body[] = [], add = (a: V3, b: V3, r: number) => L.push({ e: { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z }, r }); add(this.spine.now.head, this.snout, 0.55); for (let i = 0; i < NODES - 4; i += 2) add(P[i], P[i + 2], (girth(i) + girth(i + 2)) * 0.47);
    for (let i = 0; i < 4; i++) { const { h, a, f } = this.ankle(i); add(h, a, 0.34); add(a, a.clone().addScaledVector(f, 1.05).setY(a.y - 0.15), 0.3); } return (this.parts = L);
  }
  /** The part easiest to strike from here: near, and low enough. The head wins when it is as good as any. */
  private best(x: number, z: number) { const o = { x: 0, y: 0, z: 0, r: 1 }; let bs = 1e9; this.bodies().forEach(({ e, r }, i) => { const dx = e.bx - e.ax, dz = e.bz - e.az, l = dx * dx + dz * dz, t = l < 1e-6 ? 0 : clamp(((x - e.ax) * dx + (z - e.az) * dz) / l), px = e.ax + dx * t, py = lerp(e.ay, e.by, t), pz = e.az + dz * t, s = Math.hypot(px - x, pz - z) - r + Math.max(0, py - r - this.arena.y - 1.7) * 2.5 - (i ? 0 : 1.6); if (s < bs) { bs = s; o.x = px; o.y = py; o.z = pz; o.r = r; } }); return o; }
  near(x: number, z: number): Part { const q = this.best(x, z); return { x: q.x, y: q.y - q.r, z: q.z, radius: q.r, height: q.r * 2 }; }
  private place(now = false) { const p = this.ctx.player, h = this.spine.now.head, fly = this.spine.fly > 0.5, q = fly ? h : this.best(p.x, p.z), k = now ? 1 : 1 - Math.exp(-(fly ? 7 : 11) * this.dt); this.body.teleport(lerp(this.x, q.x, k), lerp(this.y, Math.max(this.arena.y, q.y - 0.9), k), lerp(this.z, q.z, k)); }
  // ---------- blows
  private beat(beat: DragonBeat, len?: number, at: { x: number; y: number; z: number } = this.spine.now.head) { this.ctx.bus.emit('dragon', { beat, bar: this.bar, x: at.x, y: at.y, z: at.z, len }); const A = this.ctx.audio; for (const [n, pitch] of NOISE[beat] ?? []) A.play(n, at, pitch); if (beat === 'inhale' && len) A.tell(this, 'heavy', len); else if (beat === 'breath') A.play(BREATH[this.attack?.a.id ?? ''] ?? 'gust', at, 0.7); else if (beat === 'barEnd' || beat === 'calm') A.play(`chime:${BARS[this.bar].note}`, at); else if (beat === 'hush') A.dead(1); if (beat === 'great' || beat === 'answered') A.dead(0); }
  private get pace() { return this.hp / this.maxHp < 0.5 ? BARS[this.bar].haste : 1; }
  private blow(id: string, hitAt = BLOWS[id].hitAt): EnemyAttack { const b = BLOWS[id]; return { ...b, hitAt, dur: hitAt + 0.4, dmg: Math.round(b.dmg * BARS[this.bar].power * journeyPower(this.ctx.save.world.journey ?? 0) * (this.fang ? (this.rank ? 0.86 + 0.14 * this.rank : 0.76) : 1)), color: this.tint }; }
  /** Raises the sign of a blow, `hitAt` seconds before it lands. */
  private sign(id: string, hitAt = BLOWS[id].hitAt): EnemyAttack { const a = this.blow(id, hitAt); this.attack = { a, t: 0, was: 0, hit: false, fx: false, glint: false, timing: null, cut: null }; this.done = false; this.last = null; if (a.blow !== 'strike') this.ctx.audio.play('warn', this); return a; }
  private *wait(t: number): Act { for (let k = 0; k < t; k += this.dt) yield; }
  private *during(t: number, f: (k: number) => void): Act { for (let k = 0; k < t; ) { k += this.dt; f(Math.min(1, k / t)); yield; } }
  /** Tests one line of a blow against the player, and every place it passed since the last step. One answer to one blow, wherever it meets them. */
  private cross(a: EnemyAttack, e: Edge, r: number, fresh = false) {
    const was = fresh ? e : this.last ?? e; this.last = e; if (this.done) return null; const p = this.ctx.player, b = bodyOf('player', p.stand(), { r: p.radius, h: p.height }); if (a.blow === 'sweep') b.e.ay = Math.min(b.e.ay, this.arena.y + b.r); const pad = r + (p.iframes > 0 ? 0.45 : -0.04);
    for (let i = 1; i <= 6; i++) { const k = i / 6, q: Edge = { ax: lerp(was.ax, e.ax, k), ay: lerp(was.ay, e.ay, k), az: lerp(was.az, e.az, k), bx: lerp(was.bx, e.bx, k), by: lerp(was.by, e.by, k), bz: lerp(was.bz, e.bz, k) }; if (between(q, b.e).d > b.r + pad) continue; this.done = true; if (this.attack) this.attack.hit = true; const dx = e.bx - was.bx, dz = e.bz - was.bz, l = Math.hypot(dx, dz) || 1; return p.receive({ dmg: a.dmg, crit: false, from: { x: this.x, z: this.z }, knock: a.knock ?? 6, blow: a.blow, heavy: a.blow !== 'strike', status: a.status, attacker: this, at: { x: p.x, y: clamp(q.by, p.y + 0.5, p.y + 1.6), z: p.z, dx: dx / l, dy: 0, dz: dz / l } }); } return null;
  }
  private get head(): Edge { const h = this.spine.now.head, s = this.snout; return { ax: h.x, ay: h.y, az: h.z, bx: s.x, by: s.y, bz: s.z }; }
  private paw(i: number): Edge { const { a, f } = this.ankle(i); return { ax: a.x, ay: a.y, az: a.z, bx: a.x + f.x * 1.5, by: a.y - 0.25, bz: a.z + f.z * 1.5 }; }
  // ---------- getting about
  /** Head and eyes when nothing else is asked of them. */
  private watch() {
    const w = this.spine.want, p = this.ctx.player, f = this.ahead, { d, L } = this.to(), t = this.spine.t; if (this.spine.fly > 0.6) return; const a = Math.atan2(f.x, f.z) + clamp(Math.atan2(f.z * d.x - f.x * d.z, f.x * d.x + f.z * d.z), -1.75, 1.75), r = clamp(L - 4.6, 3.4, 6.6); w.head.set(this.S.x + Math.sin(a) * r + Math.sin(t * 0.7) * 0.4, this.arena.y + 3.5 + Math.sin(t * 1.1) * 0.22, this.S.z + Math.cos(a) * r + Math.cos(t * 0.6) * 0.3); w.look.set(p.x, p.y + 1.1, p.z); w.quick = 4.2; w.jaw = 0.1 + 0.05 * Math.sin(t * 1.5); w.neck = 1; w.sag = 0; w.tailFree = 0;
  }
  /** Head somewhere over the shoulders, `out` metres towards the player and `h` up. */
  private rear(out: number, h: number, jaw: number, sky = false) { const w = this.spine.want, p = this.ctx.player, { d } = this.to(); w.neck = 1; w.head.copy(this.S).addScaledVector(d, out).setY(this.arena.y + h); if (sky) w.look.copy(w.head).addScaledVector(d, 3).setY(this.arena.y + h + 7); else w.look.set(p.x, p.y + 1.2, p.z); w.jaw = jaw; w.quick = 4.5; }
  /** Follows a new way, from wherever it is. The head leads by the length of the neck. */
  private *along(pts: V3[], speed: number, land = true, each?: () => void): Act {
    const s = this.spine, w = s.want; w.feet.fill(null); s.path.extend(s.s, pts); const end = s.path.end - (land ? 0 : 0.5); for (;;) { const left = end - s.s; if (left < 0.35) break; w.fly = this.S.y > this.arena.y + H + 1.1 || (left > 14 && speed > 12) ? 1 : 0; w.neck = land && left < 15 ? 1 : 0; w.sag = w.tailFree = 0; w.jaw = 0.12; s.v = damp(s.v, land ? Math.min(speed, 2.2 + left * 1.5) : speed, 2.8, this.dt); each?.(); yield; } if (land) { s.v = 0; w.fly = 0; }
  }
  /** The way down: along the rim, then in towards the middle. `e` is where it turns in, `dir` the side its tail is left on. */
  private down(e: number, dir: number, from = 2) { const P: V3[] = []; for (let a = from; a > 0.5; a -= 0.3) P.push(this.at(14.8, e + dir * a, from - a < 0.1 ? 4.6 : from - a < 0.4 ? 2.7 : H)); P.push(this.at(13.6, e + dir * 0.26), this.at(11.6, e + dir * 0.08), this.at(9.4, e), this.at(7.2, e)); return P; }
  /** Where to come down so that the player is in front of it, in reach, and not under it. `after` asks for a place soon reached along the rim from an angle, going that way. */
  private site(after?: { a: number; dir: number }) {
    const p = this.ctx.player, S = this.S; let best = { e: 0, dir: 1 }, bs = 1e9; for (let i = 0; i < 24; i++) for (const dir of [1, -1]) {
      const e = (i / 24) * TURN, q = this.at(7.2, e), dx = p.x - q.x, dz = p.z - q.z, L = Math.hypot(dx, dz) || 1, off = Math.acos(clamp((-Math.sin(e) * dx - Math.cos(e) * dz) / L, -1, 1)); let s = Math.abs(L - 7) + Math.max(0, off - 0.9) * 7 + Math.random() * 0.8; for (let a = 0.4; a < 2; a += 0.4) { const r = this.at(14.8, e + dir * a); if (Math.hypot(r.x - p.x, r.z - p.z) < 4) s += 3; }
      if (after) { if (dir !== after.dir) continue; const g = round(e, after.a, dir); s += g < 1.3 ? 9 : (g - 1.3) * 2.5; } else { const r = this.at(14.8, e + dir * 2); if (Math.hypot(r.x - S.x, r.z - S.z) < 9) s += 4; } if (s < bs) { bs = s; best = { e, dir }; } } return best;
  }
  private climb(h = 8) { const f = this.ahead, P = this.S.clone().addScaledVector(f, 4.5); P.y = Math.max(this.S.y, this.arena.y + H) + 2.4; const Q = P.clone().addScaledVector(f, 4.5).setY(this.arena.y + h); for (const q of [P, Q]) { const r = Math.hypot(q.x - this.arena.x, q.z - this.arena.z); if (r > 13) { const e = this.at(13, this.angle(q)); q.x = e.x; q.z = e.z; } } return [P, Q]; }
  /** Takes off and comes down somewhere better. */
  private *travel(speed = 17, h = 8): Act { const { e, dir } = this.site(), a = this.climb(h), b = this.down(e, dir), m = a[1].clone().lerp(b[0], 0.55).setY(this.arena.y + h - 0.6); this.stayed = 0; yield* this.along([...a, m, ...b], speed); }
  private get inReach() { const { d, L } = this.to(); return L < 11.5 && L > 2.4 && this.ahead.dot(d) > 0.2; }
  /** Brings the shoulders to within `gap` of the player over `t` seconds. */
  private *close(gap: number, t: number, each: (k: number) => void): Act {
    const s = this.spine, { d, L } = this.to(), go = clamp(L - gap, -4.6, Math.min(8, 11 * t)), from = s.s; let to = from; if (go > 0.25 && this.ahead.dot(d) > -0.1) { const T = this.S.clone().addScaledVector(d, go); if (Math.hypot(T.x - this.arena.x, T.z - this.arena.z) > 13.4) T.copy(this.at(13.4, this.angle(T))); T.y = this.arena.y + H; s.path.extend(from, [T, T.clone().addScaledVector(d, 1.6)]); to = s.path.end - 1.6; } else if (go < -0.25) to = from + go;
    yield* this.during(t, k => { s.v = (from + (to - from) * ease(k) - s.s) / this.dt; each(k); }); s.v = 0;
  }
  // ---------- the moves
  private play(m: Move): Act { const k = this.taught.has(m) ? this.pace : SLOW; this.taught.add(m); switch (m) { case 'claws': return this.claws(k); case 'bite': return this.bite(k); case 'rake': return this.paws(this.handed, this.sign('rake', BLOWS.rake.hitAt * k), 3.6, true); case 'gale': return this.gale(k); case 'charge': return this.charge(k); case 'bolts': return this.bolts(k); case 'slam': return this.slam(k); case 'roar': return this.roar(k); case 'frost': return this.frost(k); case 'icicles': return this.rain(k, true); case 'coil': return this.coil(k); case 'fire': return this.flames(k); case 'meteors': return this.rain(k, false); case 'chorus': return this.chorus(k); case 'great': return this.great(); } }
  /** Sends a forefoot towards a point, as far as the leg allows. */
  private reachFor(i: number, q: V3) { const h = this.spine.hip(i, V()), d = q.clone().sub(h), l = d.length(); if (l > LEG) q.copy(h).addScaledVector(d, LEG / l); q.y = Math.max(this.arena.y, q.y - 0.38); this.spine.want.feet[i] = q; }
  /** One forefoot: up, held a moment, and across. `low` keeps it on the stones. */
  private *paws(i: number, a: EnemyAttack, gap: number, low: boolean): Act {
    const s = i ? -1 : 1, cut = low ? 0.34 : 0.24, p = this.ctx.player, P = this.ctx.world.particles, foot = this.spine.now.feet[i], from = (out: number, side: number, y: number) => { const { d } = this.to(); return this.S.clone().addScaledVector(d, out).addScaledVector(V(d.z, 0, -d.x), s * side).setY(this.arena.y + y); };
    yield* this.close(gap, a.hitAt - cut * 0.55, k => { this.reachFor(i, foot.clone().lerp(from(low ? 1.4 : 1.1, low ? 3.3 : 2.4, low ? 0.5 : 4.6), 0.1 + 0.2 * ease(k))); this.rear(0.9, low ? 5.4 : 4.9, 0.35); }); this.beat('claw', undefined, foot);
    const A = foot.clone(), C = from(2.7, low ? -3 : -1.9, 0.4), M = V(p.x, this.arena.y + (low ? 0.35 : 1.5), p.z).multiplyScalar(2).addScaledVector(A, -0.5).addScaledVector(C, -0.5);
    yield* this.during(cut, k => { const u = k * 0.85 + 0.15 * k * k, q = A.clone().multiplyScalar((1 - u) ** 2).addScaledVector(M, 2 * u * (1 - u)).addScaledVector(C, u * u); this.rear(0.9, 4.8, 0.7); this.reachFor(i, q); const e = this.paw(i); this.cross(a, e, 0.42); P.emit({ x: e.bx, y: e.by, z: e.bz, n: 3, spread: 0.4, life: 0.35, size: 0.5, grow: 0.2, color: a.color, glow: 1, alpha: 0.7 }); if (low) P.emit({ x: e.bx, y: this.arena.y + 0.1, z: e.bz, n: 3, spread: 0.4, vel: 2, up: 2, life: 0.4, size: 0.12, kind: 1, color: 0xffd090, glow: 1, gravity: 8 }); });
    this.ctx.shake(0.18); yield* this.during(0.1, () => { this.rear(1, 4.6, 0.4); this.cross(a, this.paw(i), 0.42); }); this.spine.want.feet[i] = null;
  }
  /** The forefoot on the player's side. */
  private get handed() { const f = this.ahead, { d } = this.to(); return f.z * d.x - f.x * d.z > 0 ? 0 : 1; }
  private *claws(k: number): Act { const i = this.handed; yield* this.paws(i, this.sign('claw', BLOWS.claw.hitAt * k), 3.7, false); yield* this.paws(1 - i, this.sign('claw2', BLOWS.claw2.hitAt * k), 3.5, false); }
  private *bite(k: number): Act {
    const a = this.sign('bite', BLOWS.bite.hitAt * k), w = this.spine.want, go = 0.2, wind = a.hitAt - go; yield* this.close(7.4, wind * 0.8, () => this.rear(1.6, 4.9, 0.75)); yield* this.during(wind * 0.2, () => this.rear(1.2, 5.1, 0.95));
    const from = this.spine.now.head.clone(), { d, L } = this.to(), p = this.ctx.player, T = this.S.clone().addScaledVector(d, Math.min(L - 2.3, NECK_LEN * 0.95)).setY(this.arena.y + 1.35), aim = V(p.x, this.arena.y + 1, p.z).addScaledVector(d, 2); this.beat('bite'); let how: string | null = null;
    yield* this.during(go + 0.12, q => { w.head.lerpVectors(from, T, Math.min(1, snap(q) * 1.02)); w.quick = 42; w.look.copy(aim); w.jaw = q > 0.6 ? 0 : 0.9; how ??= this.cross(a, this.head, 0.5); }); this.ctx.shake(0.2); const back = how === 'deflect' || how === 'counter'; if (back) { this.beat('hurt'); T.addScaledVector(V(d.z, 0, -d.x), 2).setY(T.y + 1.5); }
    yield* this.during(back ? 0.7 : 0.4, () => { w.head.copy(T); w.quick = back ? 9 : 5; w.look.copy(aim); w.jaw = back ? 0.7 : 0.1; });
  }
  /** Draws breath: head up and back, throat alight. */
  private *inhale(t: number, h = 4.4, back = 1.6): Act { const P = this.ctx.world.particles, c = this.hot.getHex(); this.beat('inhale', t); yield* this.during(t, k => { this.rear(back, h, 0.3 + 0.3 * k); this.skin.glow = k * 1.2; const s = this.snout, q = Math.random() * TURN; P.emit({ x: s.x + Math.sin(q) * 3, y: s.y + (Math.random() - 0.3) * 2.4, z: s.z + Math.cos(q) * 3, vx: -Math.sin(q) * 5, vz: -Math.cos(q) * 5, life: 0.55, size: 0.3, grow: 0.2, color: c, glow: 1, drag: 0 }); }); }
  /** Wind that pushes, and three blades in it. */
  private *gale(k: number): Act {
    const a = this.sign('gale', BLOWS.gale.hitAt * k + 0.3), c = this.ctx, p = c.player, T = 2.3; yield* this.inhale(BLOWS.gale.hitAt * k - 0.2, 3.6); this.beat('breath', T); let n = 0;
    yield* this.during(T, q => { const { d, L } = this.to(), f = (p.state === 'dodge' ? 0.4 : p.blocking ? 0.55 : 1) * 0.27 * smoothstep(0, 0.2, q) * smoothstep(1, 0.85, q); this.rear(2.6, 2.9, 0.95); this.skin.glow = 1.2; p.push(d.x * f, d.z * f); const s = this.snout; c.world.particles.emit({ x: s.x, y: s.y, z: s.z, n: 2, vx: d.x * 19, vy: -1.4, vz: d.z * 19, vel: 4, life: 0.8, size: 0.5, grow: 3, kind: 2, color: 0xc8ffd8, alpha: 0.28, drag: 0.2 });
      if (n < 3 && q * T > n * 0.72) { if (n) this.sign('gale', Math.max(0.3, (L - 5) / a.speed!)); this.blade(s, V(p.x - s.x, p.y + 1 - s.y, p.z - s.z).normalize(), a); n++; } }); this.beat('breathEnd'); this.skin.glow = 0; yield* this.wait(0.45);
  }
  /** A blade of wind: wide, flat, and as easily sent home as an arrow. */
  private blade(at: V3, dir: V3, a: EnemyAttack) { const C = this.ctx.combat; C.shoot({ x: at.x, y: at.y, z: at.z, dir, speed: a.speed!, dmg: a.dmg, foe: true, color: a.color, status: a.status, r: 0.42, by: this }); C.shots.at(-1)?.obj.scale.set(1.15, 0.13, 0.42); this.ctx.audio.play('swing_heavy', at, 1.3); }
  private *charge(k: number): Act {
    // Round to the far side first, so the whole length of the run is seen before it starts.
    const s = this.spine, w = s.want, p = this.ctx.player, speed = 21, a0 = this.angle(p) + Math.PI + (Math.random() - 0.5) * 0.5, w0 = this.at(13, a0, 7.5), f = this.climb(8.5), m = f[1].clone().lerp(w0, 0.5).setY(this.arena.y + 9); this.beat('charge', 3); this.stayed = 0; yield* this.along([...f, m, w0, this.at(13.5, a0 + 0.35, 7)], 17, false);
    const at = this.S.clone(), T = V(p.x, this.arena.y + H, p.z), d = V(T.x - at.x, 0, T.z - at.z).normalize(), S0 = this.at(13.5, this.angle(at), 3.4), ex = T.x - this.arena.x, ez = T.z - this.arena.z, b = ex * d.x + ez * d.z, run = -b + Math.sqrt(Math.max(0.1, b * b - ex * ex - ez * ez + 14.6 * 14.6)), E = T.clone().addScaledVector(d, run), ea = this.angle(E);
    // Out to the other rim, round it whichever way bends least, and in again to face whoever is left standing.
    const side = Math.cos(ea) * d.x - Math.sin(ea) * d.z > 0 ? 1 : -1, land = this.site({ a: ea, dir: -side }), rim = this.down(land.e, land.dir, Math.max(1, round(land.e, ea, land.dir) - 0.45)); rim.forEach(v => (v.y = this.arena.y + H));
    const len = Math.hypot(T.x - at.x, T.z - at.z) - NECK_LEN - 1.5, run0 = len / speed + 0.16, time = Math.max(BLOWS.charge.hitAt * k, run0 + 0.5), a = this.sign('charge', time); this.haz.lane(S0.x, S0.z, E.x, E.z, 1.9, time, a.color!); s.v = 0; yield* this.during(time - run0, () => { w.fly = 1; w.neck = 1; w.quick = 4; w.head.copy(this.S).addScaledVector(d, 4).setY(this.S.y + 1.6); w.look.copy(T); w.jaw = 0.5; }); this.beat('roar'); s.v = speed * 0.7;
    yield* this.along([S0.clone().addScaledVector(d, 3).setY(this.arena.y + 2.4), T.clone().addScaledVector(d, -3), T.clone().addScaledVector(d, 2.5), E.clone().addScaledVector(d, -3.4), ...rim], speed, true, () => { const n = s.now.at; w.jaw = 0.5; if (s.v < 9) return; /* The sign counts to the jaws, wherever the player has gone. */ if (!this.done && this.attack) { const h = this.snout, m = (p.x - h.x) * d.x + (p.z - h.z) * d.z; if (m > 0) a.hitAt = this.attack.t + Math.max(0, m - 1) / Math.max(s.v, 10); } this.cross(a, this.head, 0.5); for (let i = 0; i < 30 && !this.done; i += 3) { const u = n[i], v = n[i + 3]; if (Math.hypot(u.x - p.x, u.z - p.z) < 6) this.cross(a, { ax: u.x, ay: u.y, az: u.z, bx: v.x, by: v.y, bz: v.z }, girth(i) * 0.85, true); } }); this.attack = null;
  }
  private *bolts(k: number): Act {
    const c = this.ctx, p = c.player, n = this.hp < this.maxHp * 0.5 ? 4 : 3, T = BLOWS.bolt.hitAt * k, gap = 0.78 * k, L: { x: number; z: number; t: number }[] = [], up = () => { this.rear(0.6, 6.6, 0.85, true); this.skin.glow = 1; }; yield* this.during(0.5, up); this.beat('roar'); let a = this.sign('bolt', T), t = 0, made = 0;
    while (made < n || L.length) { t += this.dt; if (made < n && t >= made * gap) { made++; L.push({ x: p.x, z: p.z, t }); c.combat.mark(p.x, p.z, a.radius!, T, a.color); c.audio.play('warn', p); } if (L.length && t >= L[0].t + T) { const q = L.shift()!; this.haz.bolt(q.x, q.z, a); this.attack = null; if (L.length) { a = this.sign('bolt', T); this.attack!.t = t - L[0].t; } } up(); yield; } this.skin.glow = 0;
  }
  /** The tail comes down and sends a ring along the floor. The sign counts to the ring, since that is what has to be jumped. */
  private *slam(k: number): Act {
    const c = this.ctx, w = this.spine.want, p = c.player, root = this.spine.now.at[TAIL].clone(), d = V(p.x - root.x, 0, p.z - root.z), L = d.length() || 1; d.divideScalar(L); const reach = Math.min(L, 9.6), tip = root.clone().addScaledVector(d, reach).setY(this.arena.y + 0.35), wind = BLOWS.slam.hitAt * k, speed = BLOWS.slam.speed!, ring = Math.max(0, L - reach - 0.4) / speed, a = this.sign('slam', wind + ring); c.combat.mark(tip.x, tip.z, 1.6, wind, a.color);
    yield* this.during(wind - 0.17, q => { w.tailFree = 1; w.tailQuick = 5; w.tail.copy(root).addScaledVector(d, 2.5 - q * 2).setY(this.arena.y + 9.5); }); yield* this.during(0.17, () => { w.tailFree = 1; w.tailQuick = 26; w.tail.copy(tip); }); this.beat('slam', undefined, tip); c.shake(0.55); c.combat.ring(tip.x, this.arena.y, tip.z, a.radius!, speed, a.dmg, true, a.color!, undefined, this); c.world.particles.emit({ x: tip.x, y: tip.y, z: tip.z, n: 40, spread: 1.2, vel: 6, up: 5, life: 0.9, size: 0.7, grow: 2, kind: 2, color: 0x9a9080, alpha: 0.5 });
    yield* this.during(ring + 0.4, () => { w.tailFree = 1; w.tail.copy(tip); }); this.attack = null;
  }
  private *roar(k: number): Act {
    const a = this.sign('roar', BLOWS.roar.hitAt * k), c = this.ctx, w = this.spine.want, q = this.S.clone().addScaledVector(this.to().d, 4.6), out = () => { w.head.copy(q).setY(this.arena.y + 2.4); w.quick = 16; w.jaw = 1; w.look.set(c.player.x, c.player.y + 1, c.player.z); }; c.combat.mark(q.x, q.z, a.radius!, a.hitAt, a.color); yield* this.inhale(a.hitAt - 0.15, 4.8, 1); this.beat('roar'); yield* this.during(0.15, out); c.combat.fx.burst(q.x, this.arena.y + 0.6, q.z, a.radius!, a.color!); c.shake(0.8); this.haz.blast(q.x, q.z, a); this.skin.glow = 0; yield* this.during(0.7, out);
  }
  /** Turns the throat on a point of the floor. */
  private spit(G: V3, a: EnemyAttack, ice: boolean) { const w = this.spine.want, n = this.spine.now, s = V(0, -0.35, 2.3).applyQuaternion(n.look).add(n.head); w.look.copy(G).setY(G.y - 0.4); w.quick = 7; w.jaw = 1; this.skin.glow = 1.5; this.haz.stream(s, G, this.hot.getHex(), ice ? 'ice' : 'fire', a.radius!); this.cross(a, { ax: s.x, ay: s.y, az: s.z, bx: G.x, by: G.y + 0.4, bz: G.z }, 0.75); }
  /** Cold breath, straight out along a line: step to the side. */
  private *frost(k: number): Act {
    const w = this.spine.want, T0 = 0.75, far = 12; for (let i = 0; i < 2; i++) { const at = clamp((this.to().L - 2.4) / far, 0.1, 0.9) * T0, wind = BLOWS.frost.hitAt * (i ? 0.75 : k), a = this.sign('frost', wind + at); yield* this.inhale(wind - 0.3, 3.8, 1.2); const { d } = this.to(), S = this.S.clone(), G = (m: number) => S.clone().addScaledVector(d, m).setY(this.arena.y), A = G(2.4), B = G(2.4 + far); this.haz.lane(A.x, A.z, B.x, B.z, 0.9, 0.3 + T0, a.color!); yield* this.during(0.3, () => this.rear(1.4, 3.4, 0.9)); this.beat('breath', T0 + 0.35); let put = 0;
      yield* this.during(T0 + 0.35, q => { const m = 2.4 + far * Math.min(1, (q * (T0 + 0.35)) / T0), g = G(m); w.head.copy(S).addScaledVector(d, 1.4).setY(this.arena.y + 3.3); this.spit(g, a, true); if (m > put) { put = m + 1.5; this.haz.patch(g.x, g.z, 1.25, 6, 'ice'); } }); this.beat('breathEnd'); this.skin.glow = 0; yield* this.wait(0.25); }
  }
  /** Fire, swept from one side to the other: go through it, not away from it. */
  private *flames(k: number, once = false): Act {
    const w = this.spine.want, T0 = 1.7, wide = 1.15; for (let i = 0; i < (once || this.hp > this.maxHp * 0.6 ? 1 : 2); i++) { const side = Math.random() < 0.5 ? 1 : -1, wind = BLOWS.fire.hitAt * (i ? 0.7 : k), a = this.sign('fire', wind + T0 * 0.46); yield* this.inhale(wind, 4, 1.2); const { d, L } = this.to(), R = clamp(L, 4, 12) + 1.2, y0 = Math.atan2(d.x, d.z), S = this.S.clone(); this.beat('breath', T0); let put = 0;
      yield* this.during(T0, q => { const y = y0 + side * lerp(-wide, wide, q), D = V(Math.sin(y), 0, Math.cos(y)), G = S.clone().addScaledVector(D, R).setY(this.arena.y); w.head.copy(S).addScaledVector(D, 1.8).setY(this.arena.y + 3.2); this.spit(G, a, false); if (q * 2 * wide * R > put) { put += 1.7; for (const m of [0.55, 1]) this.haz.patch(S.x + D.x * R * m, S.z + D.z * R * m, 1.15, 2.6, 'fire'); } }); this.beat('breathEnd'); this.skin.glow = 0; yield* this.wait(0.3); }
  }
  /** Ice or bronze out of the sky. One always comes for the player; the gaps between the rest are the way out. */
  private *rain(k: number, ice: boolean, waves = 3): Act {
    const p = this.ctx.player, id = ice ? 'icicle' : 'meteor', T = BLOWS[id].hitAt * k, gap = (ice ? 0.95 : 1.15) * k, spin = Math.random() * TURN, up = () => { this.rear(0.8, 6, 0.9, true); this.skin.glow = 1; }; yield* this.during(0.4, up); this.beat('roar'); let t = 0, n = 0, shown = 0;
    while (t < (waves - 1) * gap + T + 0.1) { if (n < waves && t >= n * gap) { const a = this.blow(id), m = ice ? 4 : 2; this.haz.drop(p.x, p.z, a, T, ice); for (let i = 0; i < m; i++) { const g = spin + n * 0.8 + (i / m) * TURN, R = ice ? 5 : 6.2, x = p.x + Math.sin(g) * R, z = p.z + Math.cos(g) * R; if (Math.hypot(x - this.arena.x, z - this.arena.z) < 17) this.haz.drop(x, z, a, T, ice); } n++; } if (shown < n && t >= shown * gap && (!shown || t >= (shown - 1) * gap + T)) { this.sign(id, T); this.attack!.t = t - shown * gap; shown++; } t += this.dt; up(); yield; } this.attack = null; this.skin.glow = 0;
  }
  /** Winds round the player and tightens. Enough cuts anywhere on it and it lets go. */
  private *coil(k: number): Act {
    const s = this.spine, w = s.want, p = this.ctx.player, r0 = Math.min(Math.hypot(p.x - this.arena.x, p.z - this.arena.z), 8.2), Q = this.at(r0, this.angle(p), 0), turns = 1.42, a0 = Math.random() * TURN, dir = Math.random() < 0.5 ? 1 : -1, P: V3[] = [], ring = (r: number, a: number, y: number) => P.push(V(Q.x + Math.sin(a) * r, this.arena.y + y, Q.z + Math.cos(a) * r)); for (let i = 0; i <= 16; i++) { const u = 1 - i / 16; ring(4.3 + 2.25 * turns * u, a0 - dir * u * turns * TURN, i === 0 ? 3.6 : i === 1 ? 2.6 : H); } for (let i = 1; i <= 5; i++) ring(4.3 - i * 0.1, a0 + dir * i * 0.24, H);
    const f = this.climb(7), m = f[1].clone().lerp(P[0], 0.5).setY(this.arena.y + 7), T = BLOWS.coil.hitAt * k; this.stayed = 9; this.beat('charge', 3.6); this.binding = true; w.feet.fill(null); s.path.extend(s.s, [...f, m, ...P]); const end = s.path.end - 5; this.sign('coil', 4 + T);
    for (let left = end - s.s; left > 0.4; left = end - s.s) { w.fly = this.S.y > this.arena.y + H + 1.1 ? 1 : 0; w.neck = left < 5 ? 1 : 0; s.v = damp(s.v, Math.min(19, 2.5 + left * 1.4), 2.6, this.dt); if (left < 5) this.loom(Q); if (this.attack) this.attack.t = Math.min(this.attack.t, 4); yield; } s.v = 0; if (Math.hypot(p.x - Q.x, p.z - Q.z) > 5.2) { this.binding = false; this.attack = null; return; }
    const a = this.sign('coil', T), need = this.maxHp * COIL_CUT; this.cut = 0; this.says.push(TIP.coil); let t = 0; while (t < T && this.cut < need) { t += this.dt; s.v = 4.4 / T; this.loom(Q); yield; } s.v = 0; this.binding = false; this.attack = null;
    if (this.cut >= need) { this.beat('hurt'); this.ctx.number(this.x, this.y + 2, this.z, 'Cut loose', 'good'); this.ctx.shake(0.4); this.strain(this.def.posture * 0.3); return; } this.beat('roar'); this.ctx.shake(0.6); this.haz.blast(Q.x, Q.z, a);
  }
  private loom(Q: V3) { const w = this.spine.want, p = this.ctx.player; w.neck = 1; w.head.set(lerp(this.S.x, Q.x, 0.25), this.arena.y + 5 + Math.sin(this.spine.t * 1.3) * 0.3, lerp(this.S.z, Q.z, 0.25)); w.look.set(p.x, p.y + 1, p.z); w.jaw = 0.35; w.quick = 3.4; w.sag = 0; }
  /** Each voice in turn, in the order they were won. */
  private *chorus(k: number): Act { const as = (i: number) => this.hot.setHex(BARS[i].color); as(0); yield* this.gale(k); as(1); yield* this.slam(k); as(2); yield* this.rain(k, true, 1); as(3); yield* this.flames(k, true); this.hot.setHex(GOLD.color); }
  /** The great attack: up past the bell, a held breath, and straight down. A deflection or a step into it is the only true answer. */
  private *great(): Act {
    const s = this.spine, w = s.want, p = this.ctx.player, c = this.ctx, f = this.climb(9), a0 = this.angle(f[1]), turn = round(a0, this.angle(p) + Math.PI) + (round(a0, this.angle(p) + Math.PI) < 2 ? TURN : 0), P = [...f]; for (let i = 1; i <= 10; i++) P.push(this.at(9.5, a0 + (turn * i) / 10, 9 + 1.35 * i)); this.says.push(SAID.great); this.hot.setHex(GOLD.color); this.stayed = 0; yield* this.along(P, 17, false); s.v = 0;
    const speed = 31, HUSH = 1.2, time = () => Math.max(0.25, (Math.hypot(p.x - this.S.x, this.S.y - this.arena.y - 1.35, p.z - this.S.z) - NECK_LEN - 1.6) / speed + 0.1), a = this.sign('great', HUSH + time()); this.beat('hush', HUSH); this.wild = 0; yield* this.during(HUSH, k => { w.fly = 1; w.neck = 1; w.quick = 2; w.head.copy(this.S).addScaledVector(this.to().d, 4.4).setY(this.S.y - 1.2 + k * 0.6); w.look.set(p.x, p.y + 1, p.z); w.jaw = 0; }); this.wild = 1.6;
    const dive = () => { const Q = this.S.clone(), T = V(p.x, this.arena.y + 1.35, p.z), d = V(T.x - Q.x, 0, T.z - Q.z).normalize(); s.path.extend(s.s, [Q.clone().lerp(T, 0.45), Q.clone().lerp(T, 0.8), T, T.clone().addScaledVector(d, 4).setY(this.arena.y + H), T.clone().addScaledVector(d, 9).setY(this.arena.y + 3)]); if (this.attack) a.hitAt = this.attack.t + time(); }; const T = time(); dive(); this.beat('great', T); let how: string | null = null, again = true;
    for (let t = 0; t < T + 0.35 && !how; t += this.dt) { w.neck = 0; w.jaw = 0.9; s.v = damp(s.v, speed, 16, this.dt); if (again && t > T * 0.45) { again = false; dive(); } { const q = this.snout; if (this.attack) a.hitAt = this.attack.t + Math.max(0, Math.hypot(p.x - q.x, p.y + 1 - q.y, p.z - q.z) - 1) / Math.max(s.v, 18); } how = this.cross(a, this.head, 0.65); const h = s.now.head; c.world.particles.emit({ x: h.x, y: h.y, z: h.z, n: 6, spread: 0.9, vel: 2, life: 0.9, size: 0.5, grow: 0.2, color: 0xffd34d, color2: 0xff7a20, glow: 1 }); yield; }
    this.attack = null; c.shake(0.7); if (how === 'deflect' || how === 'counter') { this.free = true; this.beat('answered', 0.5, p); c.slow(0.5); c.combat.fx.burst(p.x, p.y, p.z, 6, 0xffe08a); this.firm = 0; if (!this.broken) this.strain(1e5); return; }
    if (++this.tries >= GOLD.tries) this.free = true; yield* this.travel(18, 7);
  }
  // ---------- the shape of the fight
  /** Asleep, wound about the bell. */
  private wound() { const P: V3[] = []; for (let i = 0; i <= 26; i++) P.push(this.at(6.4 + 0.5 * Math.sin(i), 2.6 - i * 0.3, 21.5 - i * 0.24)); const s = this.spine; s.path.lay(P); s.s = Math.min(s.path.end - 9, 46); s.want.fly = 0.55; s.want.neck = s.want.jaw = 0; s.settle(); this.skin.lids = 1; this.skin.burn = 0.25; this.wild = 0.4; this.place(true); }
  private *rising(): Act {
    const p = this.ctx.player, w = this.spine.want; for (let t = 0; t < 1.2 || Math.hypot(p.x - this.arena.x, p.z - this.arena.z) > 12.5; t += this.dt) { w.fly = 0.55; w.neck = 0; yield; } this.engaged = this.awake = true; this.says.push(this.fang?.hint ?? SAID.wake); this.beat('wake', 2.4); yield* this.during(1.6, k => { this.skin.lids = 1 - ease(k); this.skin.burn = 0.25 + k * 1.2; w.neck = 0.8 * k; w.head.copy(this.S).addScaledVector(this.ahead, 5).setY(this.S.y - 1.5); w.look.set(p.x, p.y + 1, p.z); w.jaw = k * 0.4; }); this.wild = 1.4;
    const { e, dir } = this.site(), a = this.angle(this.S), f = this.ahead, way = f.x * Math.cos(a) - f.z * Math.sin(a) > 0 ? 1 : -1, b = this.down(e, dir), P: V3[] = []; for (let i = 1; i <= 4; i++) P.push(this.at(9 + i, a + way * i * 0.55, this.S.y - this.arena.y - i * 3)); yield* this.along([...P, P[3].clone().lerp(b[0], 0.5).setY(this.arena.y + 6.5), ...b], 18); yield* this.greet();
  }
  /** It has landed: a roar that harms nobody, and the bar begins. */
  private *greet(): Act { const c = this.ctx; this.beat('barStart', 1.5); yield* this.during(1.3, k => { this.rear(2.4, 5.2 - k, 1); this.skin.glow = 1.2 * Math.sin(k * 3.14); if (k > 0.2) c.shake(0.05); }); this.hp = this.maxHp; this.sealed = false; this.skin.glow = 0; this.wild = 1; }
  private next(): Move[] {
    const B = BARS[this.bar]; if (this.gold) { if (!this.free && this.hp <= this.maxHp * (GOLD.floor + 0.02)) return ['great']; const m = GOLD.strings[this.used++ % GOLD.strings.length]; return m[0] === 'great' && this.free ? ['claws', 'bite'] : m; }
    if (this.fang && (this.again || !!this.ctx.save.world.journey) && this.turnNo % 2 === 0) return [...this.fang.trial];
    if (!this.fang && this.ctx.save.world.journey && this.turnNo % 3 === 1)
      return [['charge', 'gale'], ['bolts', 'slam'], ['coil', 'frost'], ['meteors', 'fire']][this.bar] as Move[];
    const fresh = B.teach.find(m => !this.taught.has(m)); return fresh && (this.bar === 0 || this.turnNo % 2 === 0) ? [fresh] : B.strings[this.used++ % B.strings.length];
  }
  /** Every Fang has a signature opening with a readable way out. Persisting
   * marks belong to the existing hazards collection and clear on a fall. */
  private *signature(): Act {
    const c = this.ctx, p = c.player, f = this.fang!;
    const start = V(p.x, this.arena.y, p.z), axis = this.to().d, side = V(axis.z, 0, -axis.x);
    const field = (q: V3) => Math.hypot(q.x - f.ox, q.z) <= 17.6;
    this.says.push(f.tactic);
    const t = this.rank >= 2 ? 1.25 : 1.65;
    if (f.bar === 0) {
      // The first feathered wingbeat shows where to jump. A trial adds an echo.
      yield* this.travel(22, 10);
      for (let i = 0; i < (this.rank === 3 ? 3 : 2); i++) {
        const tip = this.S.clone().setY(this.arena.y), wind = i ? 0.96 : t;
        const a = this.sign('slam', wind + this.to().L / 10);
        c.combat.mark(tip.x, tip.z, 1.6, wind, a.color);
        yield* this.inhale(wind, 4.5, 1.2);
        c.combat.ring(tip.x, tip.y, tip.z, 28, 10, a.dmg, true, f.color, 'gale', this);
        this.beat('slam', undefined, tip); this.skin.glow = 0; this.attack = null;
      }
    } else if (f.bar === 1) {
      // Ironclap traps a line, then strikes hard with both front paws.
      const a = this.sign('bolt', t), points: V3[] = [];
      for (let i = -2; i <= 2; i++) {
        const spot = start.clone().addScaledVector(side, i * 4.7);
        if (!field(spot)) continue;
        points.push(spot); c.combat.mark(spot.x, spot.z, a.radius!, t, f.color);
      }
      this.beat('roar');
      yield* this.during(t, q => {
        this.rear(1.6, 4 + 3 * Math.sin(q * 3.14), 0.85);
        for (let i = 0; i < 2; i++) this.reachFor(i, this.S.clone().addScaledVector(side, i ? 1.8 : -1.8)
          .addScaledVector(axis, 1.8).setY(this.arena.y + 3.8 * Math.sin(q * 3.14)));
      });
      this.spine.want.feet.fill(null); c.shake(0.42);
      for (const spot of points) this.haz.bolt(spot.x, spot.z, a);
      yield* this.wait(0.45);
    } else {
      const ice = f.bar === 2, a = this.sign(ice ? 'icicle' : 'meteor', t);
      const drop = (q: V3) => { if (field(q)) this.haz.drop(q.x, q.z, a, t, ice); };
      if (ice) {
        // A crown with a gap facing the neck. Running inward is safe.
        drop(start);
        for (let i = 1; i <= 7; i++) {
          const theta = i * TURN / 8;
          drop(start.clone().addScaledVector(side, 5.25 * Math.sin(theta)).addScaledVector(axis, -5.25 * Math.cos(theta)));
        }
      } else {
        for (const offset of [-3.8, 3.8]) for (let i = -2; i <= 2; i++)
          drop(start.clone().addScaledVector(side, offset).addScaledVector(axis, i * 5.6));
      }
      this.beat('roar'); this.skin.wind = 1.8;
      yield* this.during(t, () => { this.rear(1.2, 5.8, 0.96, true); this.skin.glow = 1; });
      this.skin.glow = 0;
    }
    this.attack = null;
  }
  private *fight(): Act {
    for (;;) {
      const L = this.next();
      if (this.fang && this.turnNo % (this.rank ? 2 : 3) === 0) yield* this.signature();
      this.turnNo++;
      for (const [i, m] of L.entries()) {
        const wind = this.fang?.bar === 0, ice = this.fang?.bar === 2;
        if (!['charge', 'great', 'coil'].includes(m) && (!this.inReach || (!i && this.stayed >= (wind ? 1 : ice ? 3 : 2))))
          yield* this.travel(wind ? 22 : ice ? 14 : 18, i ? 6.5 : wind ? 10 : 8);
        yield* this.play(m); this.attack = null; yield* this.wait(0.3 * this.pace);
      }
      this.stayed++;
      yield* this.rest(BARS[this.bar].rest * (this.rank ? 0.78 : this.fang?.bar === 0 ? 0.87 : 1));
    }
  }
  /** The player's turn: it lies along the stones with its head in reach, breathing hard. */
  private *rest(t: number): Act { if (!this.inReach && this.to().L > 5) yield* this.travel(18, 6.5); if (this.to().L < 7) yield* this.close(7.6, 0.7, () => this.rear(2.6, 3.4, 0.3)); this.beat('open', t); this.weakT = t; const f = this.lie(4.1, 1.15, 0.8); yield* this.during(t, f); }
  /** Head laid on the ground before the player. */
  private lie(short: number, y: number, sag: number) { const w = this.spine.want, { d, L } = this.to(), f = this.ahead; /* Beside them, not on top of them, when they are close. */ if (L < 6.8) d.applyAxisAngle(V(0, 1, 0), (f.x * d.z - f.z * d.x > 0 ? 1 : -1) * 0.75); const T = this.S.clone().addScaledVector(d, clamp(L - short, 2.6, NECK_LEN * 0.9)).setY(this.arena.y + y), look = T.clone().addScaledVector(d, 4).setY(this.arena.y + y - 0.4); w.feet.fill(null); return () => { const t = this.spine.t; w.neck = 1; w.quick = 5; w.head.copy(T).add(this.flinch); w.head.y += Math.sin(t * 2.2) * 0.08; w.look.copy(look).addScaledVector(this.flinch, 2); w.jaw = 0.32 + 0.12 * Math.sin(t * 2.2); w.sag = sag; w.tailFree = 0; }; }
  /** Stance broken: everything goes out from under it. */
  private *fallen(): Act {
    const s = this.spine, w = s.want, c = this.ctx; this.beat('reel', this.stagger); w.feet.fill(null); w.tailFree = 0; this.skin.glow = 0; const v = s.v; if (this.up) { w.drop = 1; w.neck = 0; this.stagger += 0.7; yield* this.during(0.55, k => { s.v = v * (1 - k) ** 2 * 0.3; }); c.shake(0.7); c.audio.play('slam', this); } s.v = 0;
    const f = this.lie(4, 0.8, 1); while (this.stagger > 0.05) { f(); this.skin.lids = damp(this.skin.lids, 0.55, 4, this.dt); yield; } this.skin.lids = 0; yield* this.wait(0.5);
  }
  /** One voice comes home. The next takes its place in the light. */
  private *turning(): Act {
    const w = this.spine.want, P = this.ctx.world.particles, col = this.hot.getHex(), S = this.spine; this.beat('barEnd', 2.6); this.says.push(SAID.bars[this.bar]); this.wild = 0.5; S.v = 0; if (this.up) w.drop = 1;
    yield* this.during(2.6, k => { this.rear(2.2, lerp(1.2, 6.8, ease(Math.min(1, k * 1.5))), 0.55 * smoothstep(0.25, 0.5, k), k > 0.3); w.quick = 3; w.sag = 1 - k; this.skin.burn = 1 + 3 * Math.sin(k * 3.14); const n = S.now.at[Math.floor(Math.random() * 40)]; P.emit({ x: n.x, y: n.y, z: n.z, n: 2, spread: 1, up: 2.6, life: 2, size: 0.3, grow: 0.2, color: col, glow: 1, drag: 0.4 }); });
    this.arm(this.bar + 1); this.hp = 1; this.used = this.turnNo = 0; const to = new THREE.Color(BARS[this.bar].color), was = this.hot.clone(), { e, dir } = this.site(), a = this.climb(9), b = this.down(e, dir), mid = this.at(8, this.angle(a[1]) + 1.4 * dir, 11.5); let t = 0;
    yield* this.along([...a, mid, mid.clone().lerp(b[0], 0.55).setY(this.arena.y + 8), ...b], 17, true, () => { t += this.dt; const k = ease(Math.min(1, t / 2.6)); this.hp = Math.max(1, Math.round(this.maxHp * k)); this.ghostHp = this.hp / this.maxHp; this.hot.copy(was).lerp(to, k); this.skin.burn = lerp(this.skin.burn, 1, 0.03); }); this.hot.copy(to); this.stayed = 0; yield* this.greet();
  }
  /** Quiet at last. It lays its head down before the player, and if they stand still, it bows. */
  private *rested(quick = false): Act {
    const s = this.spine, w = s.want, p = this.ctx.player; w.feet.fill(null); w.tailFree = s.v = 0; if (this.up) w.drop = 1; const { d, L } = this.to(), T = this.S.clone().addScaledVector(d, clamp(L - 4.6, 2.6, NECK_LEN * 0.88)).setY(this.arena.y + 0.85), look = T.clone().addScaledVector(d, 4).setY(this.arena.y + 0.7), low = s.now.head.clone(), gold = new THREE.Color(this.fang?.color ?? GOLD.color), was = this.hot.clone(), eyes = V(p.x, p.y + 1, p.z);
    yield* this.during(quick ? 0.1 : 4.6, k => { const q = ease(k); w.neck = 1; w.head.lerpVectors(low, T, q); w.head.y += Math.sin(q * 3.14) * 1.6; w.look.lerpVectors(eyes, look, q); w.quick = 3; w.jaw = 0.25 * (1 - q); w.sag = 0.9 * q; this.hot.copy(was).lerp(gold, q); this.skin.burn = lerp(1.6, 0.5, q); this.skin.lids = 0.35 * q; this.wild = 1 - 0.8 * q; this.skin.breath = 1 + q; }); let still = 0, bowed = quick;
    for (let t = 0; ; t += this.dt) { still = p.speedNow < 0.4 && p.state === 'move' ? still + this.dt : 0; if (!bowed && (still > 1.6 || t > 14)) { bowed = true; this.beat('bow', 3); const n = this.snout; for (let i = 0; i < 14; i++) this.ctx.combat.later(0.6 + i * 0.09, () => this.ctx.world.particles.emit({ x: n.x, y: n.y + 0.1, z: n.z, n: 3, spread: 0.3, vx: d.x * 4, vz: d.z * 4, vel: 0.8, up: 0.6, life: 1.8, size: 0.35, grow: 3, color: 0xffd98a, glow: 1, alpha: 0.35 })); }
      const b = Math.sin(t * 0.9); w.neck = 1; w.head.copy(T).setY(T.y + b * 0.05 - (bowed ? 0.25 : 0)); w.look.copy(look).setY(look.y - (bowed ? 0.4 : 0)); w.quick = 1.8; w.jaw = 0.03; w.sag = 0.95; w.fly = 0; this.skin.lids = damp(this.skin.lids, bowed ? 0.94 : 0.35, 1.2, this.dt); this.skin.burn = 0.45 + 0.12 * b; yield; }
  }
  /** Already at peace: how it is found by someone who comes back later. */
  settle() { const P = this.down(Math.PI, 1, 2.6), s = this.spine, w = s.want; P.forEach(v => (v.y = this.arena.y + H)); s.path.lay(P); s.s = s.path.end; w.fly = 0; w.neck = 1; w.head.copy(this.at(3.6, Math.PI, 0.9)); w.look.copy(this.at(0, 0, 0.7)); s.settle(); this.dead = this.calm = this.sealed = true; this.hp = 0; this.bar = BARS.length - 1; this.hot.setHex(GOLD.color); this.main = null; this.over = this.rested(true); this.place(true); }
  // ---------- being hit
  takeHit(h: Hit): boolean {
    if (this.dead || this.sealed) return false; const lastBar = !this.fang && this.bar === BARS.length - 1; if (lastBar && !this.free) h = { ...h, dmg: Math.max(0, Math.min(h.dmg, Math.round(this.hp - this.maxHp * GOLD.floor))) }; const hp = this.hp, r = super.takeHit(h); this.cut += Math.max(0, hp - this.hp); this.skin.flash = h.crit || h.heavy ? 0.8 : 0.5; if (h.at) this.flinch.set(h.at.dx, 0.1, h.at.dz).multiplyScalar(h.heavy || h.crit ? 0.7 : 0.35);
    if (lastBar && !this.gold && !this.dead && this.hp <= this.maxHp * GOLD.at) { this.gold = true; this.used = 0; this.hot.setHex(GOLD.color); this.beat('gold', 1.5); } return r;
  }
  execute(dmg: number) { if (this.sealed || this.dead) return; const bar = this.bar; super.execute(this.hp <= this.maxHp * LAST && (this.fang || bar < BARS.length - 1 || this.free) ? this.hp : dmg); if (!this.sealed && !this.dead) this.over = this.fallen(); }
  reel(t: number, text = 'Reeling') { if (this.dead || this.sealed) return; this.stagger = Math.max(this.stagger, t); this.attack = null; this.binding = false; this.over = this.fallen(); this.main = null; if (text) this.ctx.number(this.x, this.y + this.height + 0.3, this.z, text, 'good'); }
  interrupt() { if (this.dead || this.sealed || !this.attack || this.spine.fly > 0.4 || this.binding) return; this.reel(1, 'Interrupted'); }
  push() { /* Far too heavy. */ }
  rouse() { /* It wakes when it chooses. */ }
  die() {
    if (this.dead || this.sealed) return; this.sealed = true; this.attack = this.main = null; this.broken = this.binding = false; this.pressure = this.weakT = this.stagger = this.crack = this.posture = this.hp = 0; this.open.clear(); this.ailing.clear(); this.status.length = 0; this.haz.clear(); this.skin.glow = 0; if (!this.fang && this.bar < BARS.length - 1) { this.over = this.turning(); return; }
    this.dead = this.calm = true; this.engaged = false; this.beat('calm', 4.6); this.over = this.rested(); this.onDeath?.(this);
  }
  /** Goes straight to a bar, for looking at it. */
  jump(i: number) { this.haz.clear(); this.awake = this.engaged = true; this.skin.lids = 0; this.main = null; this.sealed = false; this.bar = i - 1; if (i < 1) { this.arm(0); this.hp = this.maxHp; this.over = this.travel(); } else { this.hp = 0; this.die(); } }
  /** Does one thing now, for looking at it. */
  *shown(m: Move): Act { if (!this.inReach) yield* this.travel(); yield* this.play(m); this.attack = null; yield* this.rest(3); }
  show(m: Move) { this.main = this.attack = null; this.over = this.shown(m); }
  // ---------- each step
  update(dt: number) {
    if (this.engaged && !this.dead) this.battleTime += dt;
    this.beginStep(); this.dt = dt; const s = this.spine, k = this.skin; if (this.dead) this.deadT += dt; else { this.barT = 1; const dot = this.tickStatus(dt); if (dot && !this.sealed) { this.hp -= dot; if (!this.fang && this.bar === BARS.length - 1 && !this.free) this.hp = Math.max(this.hp, this.maxHp * GOLD.floor); if (this.hp <= 0) this.die(); } this.tickStance(dt); if (this.stagger > 0 && (this.stagger -= dt) <= 0) this.recover(); if (!this.sealed) this.ghostHp = damp(this.ghostHp, this.hp / this.maxHp, 3, dt); if (this.awake) this.engaged = true; }
    if (this.attack) { this.attack.was = this.attack.t; this.attack.t += dt; if (this.attack.t > this.attack.a.hitAt + 1.2) this.attack = null; } this.flinch.multiplyScalar(Math.exp(-7 * dt)); if (!this.dead) this.watch();
    if (this.over) { const o = this.over; if (o.next().done && this.over === o) this.over = null; } else if (!this.ctx.player.dead) { this.main ??= this.fight(); const m = this.main; if (m.next().done && this.main === m) this.main = null; }
    s.update(dt); if (!this.dead) this.shove(); this.place(); this.haz.update(dt); k.voice.lerp(this.hot, 1 - Math.exp(-5 * dt)); k.wind = damp(k.wind, this.wild * (s.fly > 0.5 ? 1.5 : 1), 4, dt); if (!this.sealed && !this.dead) k.burn = damp(k.burn, this.weakT > 0 || this.broken ? 0.35 : this.gold ? 1.7 : 1, 3, dt);
  }
  /** Nobody walks through it, and it moves nobody but the player. */
  private shove() { const p = this.ctx.player; if (p.dead || (p.state === 'dodge' && !this.binding) || p.state === 'execute') return; const b = bodyOf('player', p.stand(), { r: p.radius, h: p.height }); for (const { e, r } of this.bodies()) { const m = between(e, b.e), gap = r * 0.92 + b.r - m.d; if (gap <= 0) continue; const x = p.x - lerp(e.ax, e.bx, m.s), z = p.z - lerp(e.az, e.bz, m.s), l = Math.hypot(x, z) || 1, k = Math.min(1.1, gap * 1.5); p.push((x / l) * k, (z / l) * k); } }
  render(alpha: number, dt: number) {
    super.render(alpha, dt);
    this.skin.group.visible = this.active;
    if (!this.active) return;
    const p = this.ctx.player;
    this.skin.framePlayer(p.root.position, this.engaged && !this.dead && !p.dead);
    this.pic.between(this.spine.was, this.spine.now, alpha);
    this.skin.draw(this.pic, this.spine, dt);
  }
  dispose() { this.ctx.audio.dead(0); this.haz.dispose(); this.skin.dispose(); super.dispose(); }
}
