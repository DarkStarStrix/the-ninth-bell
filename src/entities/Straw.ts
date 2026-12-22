import * as THREE from 'three';
import { Enemy } from './Enemy';
import type { Ctx } from '../core/Ctx';
import type { StatusId } from '../data/items';
import type { EnemyDef } from '../data/enemies';
import type { StrawId } from '../data/lessons';
import { BODY, PATHS } from '../data/blades';
import { STATUS } from '../combat/formulas';
import { MeshKit, kitMaterial } from '../world/MeshKit';

const CHOP = '1H_Melee_Attack_Chop', IDLE = 'Skeleton_Inactive_Standing_Pose', IDS: StrawId[] = ['straw', 'straw_stick', 'straw_guard'];
// They have the build of the Restless Dead and swing the same chop, so what was measured for those holds here.
for (const id of IDS) { PATHS[`${id}/${CHOP}`] = PATHS[`drowned/${CHOP}`]; BODY[id] = BODY.drowned; }
/** The captain goes up a rank every time he is beaten: a better hat, and a slightly quicker arm. */
export const RANKS = ['The Straw Captain', 'The Straw Major', 'The Straw General', 'The Straw King'];
const NAME: Record<StrawId, string> = { straw: 'Mister Barnaby', straw_stick: 'Cousin Whack', straw_guard: RANKS[0] };
const define = (id: StrawId): EnemyDef => ({ id, name: NAME[id], kind: 'humanoid', level: 1, hp: 160, defense: 0, posture: id === 'straw' ? 99 : 120, aff: { fire: 'weak' }, note: '', xp: 0, gold: [0, 0], speed: 0, run: 0, radius: 0.4, height: 1.85, scale: 0.98, sight: 0, undead: true, body: { body: 'knight', hat: null, cape: null, headScale: 0.95, legs: 1.1 }, r: id === 'straw' ? undefined : 'Skeleton_Blade', idle: IDLE, walk: IDLE, attacks: [{ id: 'slow', kind: 'melee', clip: CHOP, dur: 1.9, hitAt: 1.1, range: 2.1, dmg: 3, cd: 0 }, { id: 'quick', kind: 'melee', clip: CHOP, dur: 1.5, hitAt: 0.8, range: 2.1, dmg: 10, cd: 0 }], drops: [] });

const SACK = 0xb59a66, HAY = 0xcfa945, HAYD = 0xa98432, ROPE = 0x6b4f30, WOOD = 0x5d4330, DARK = 0x2a211c;
type Put = (bone: string, f: (k: MeshKit) => void) => THREE.Mesh;
/** A bundle of straw along y, tied near its end, with loose ends sticking out. */
const bundle = (k: MeshKit, h: number, r: number, tuft = true) => { k.cyl(0, 0, 0, r * 0.82, r, h, 9, HAY, { jit: 0.22, vary: 0.2 }); k.cyl(0, h * 0.8, 0, r * 1.08, r * 1.08, 0.035, 9, ROPE); if (tuft) for (let i = 0; i < 11; i++) { const a = i * 0.571 + k.rnd() * 0.3, t = 0.25 + k.rnd() * 0.4; k.cyl(Math.cos(a) * r * 0.6, h * 0.92, Math.sin(a) * r * 0.6, 0.018, 0.004, 0.17 + k.rnd() * 0.08, 4, i % 3 ? HAY : HAYD, { rz: -Math.cos(a) * t, rx: Math.sin(a) * t }); } };
const brim = (k: MeshKit, y: number, r: number, color: number) => { k.cyl(0, y, 0, r, r * 0.94, 0.035, 14, color, { jit: 0.07, vary: 0.14 }); };
/** Straw, sacking and a pole hung on the humanoid rig. Pell's work, so nothing is quite level. */
function dress(put: Put, id: StrawId) {
  const swings = id !== 'straw';
  put('root', k => { k.box(0, -0.35, -0.17, 0.09, 1.75, 0.09, WOOD, { jit: 0.01, rz: 0.02 }); k.box(0, 0.02, -0.17, 0.62, 0.07, 0.09, WOOD, { ry: 0.6 }); for (let i = 0; i < 16; i++) { const a = i * 2.4, d = 0.15 + k.rnd() * 0.42; k.cyl(Math.cos(a) * d, 0.01, Math.sin(a) * d, 0.014, 0.004, 0.24, 4, i % 2 ? HAY : HAYD, { rz: 1.45, ry: k.rnd() * 6 }); } });
  put('hips', k => k.rock(0, 0.08, 0, 0.21, SACK, { sy: 0.8, rough: 0.14 })); put('spine', k => { k.rock(0, 0.14, 0.01, 0.255, SACK, { sy: 0.95, rough: 0.12 }); k.cyl(0, 0.05, 0, 0.23, 0.23, 0.04, 12, ROPE); k.box(0.1, 0.13, 0.215, 0.13, 0.13, 0.03, 0x8a5a44, { rz: 0.2, jit: 0.008 }); });
  put('chest', k => {
    k.rock(0, 0.1, 0, 0.29, SACK, { sy: 0.78, rough: 0.12 }); k.cyl(0, 0.235, 0, 0.13, 0.15, 0.05, 10, ROPE); for (const s of swings ? [1] : [-1, 1]) { k.push(s * 0.18, 0.13, -0.05, 0, 0, s * -1.5); k.box(0, 0, -0.06, 0.05, 0.78, 0.05, WOOD, { jit: 0.006 }); bundle(k, 0.52, 0.085); k.pop(); }
    if (id === 'straw') { k.cyl(0, 0.03, 0.245, 0.15, 0.15, 0.02, 14, 0xe2d4b0, { rx: 1.45 }); k.cyl(0, 0.032, 0.262, 0.095, 0.095, 0.015, 14, 0xa8402e, { rx: 1.45 }); k.cyl(0, 0.034, 0.275, 0.04, 0.04, 0.012, 10, 0xe2d4b0, { rx: 1.45 }); }
    if (id === 'straw_guard') { k.box(0.02, -0.17, 0.25, 0.1, 0.5, 0.03, 0x9b2f2c, { rz: 0.75, jit: 0.006 }); for (const [x, y, c] of [[-0.1, 0.12, 0xd9a93f], [-0.1, 0.03, 0xb8b4aa], [-0.02, 0.15, 0xb07a35]] as const) k.cyl(x, y, 0.27, 0.032, 0.032, 0.015, 8, c, { rx: 1.57 }); }
  });
  put('head', k => {
    k.rock(0, 0.17, 0, 0.22, SACK, { sy: 0.95, rough: 0.1 }); for (const q of [-1, 1]) { k.box(q * 0.085, 0.17, 0.2, 0.062, 0.062, 0.03, DARK, { rz: 0.785 * (id === 'straw' ? 1 : 0.3 * q), jit: 0.004 }); }
    if (id === 'straw') { for (let i = -2; i <= 2; i++) k.box(i * 0.032, 0.065 + i * i * 0.006, 0.205, 0.022, 0.022, 0.02, DARK); brim(k, 0.3, 0.36, HAYD); k.cyl(0, 0.31, 0, 0.19, 0.11, 0.2, 10, HAY, { jit: 0.08, vary: 0.16 }); k.cyl(0, 0.32, 0, 0.197, 0.187, 0.045, 10, 0x7c3a30); }
    if (id === 'straw_stick') { k.box(0, 0.075, 0.205, 0.13, 0.022, 0.02, DARK, { rz: 0.14 }); for (const q of [-1, 1]) k.box(q * 0.09, 0.225, 0.205, 0.1, 0.022, 0.025, DARK, { rz: q * 0.42 }); for (let i = 0; i < 15; i++) { const a = i * 2.4, d = 0.1 * Math.sqrt(k.rnd()); k.cyl(Math.cos(a) * d, 0.34, Math.sin(a) * d, 0.02, 0.004, 0.2 + k.rnd() * 0.1, 4, i % 2 ? HAY : HAYD, { rz: -Math.cos(a) * 0.7, rx: Math.sin(a) * 0.7 }); } k.cyl(0, 0.27, 0, 0.215, 0.205, 0.05, 12, 0x3f6a72); }
    if (id === 'straw_guard') { for (let i = -3; i <= 3; i++) k.cyl(i * 0.028, 0.1 - Math.abs(i) * 0.006, 0.215, 0.012, 0.003, 0.09, 4, HAYD, { rz: Math.PI + i * 0.13 }); k.cyl(0, 0.24, 0, 0.25, 0.2, 0.25, 14, 0x74777c, { vary: 0.1 }); k.cyl(0, 0.25, 0, 0.262, 0.258, 0.03, 14, 0x54565c); k.cyl(0, 0.42, 0, 0.222, 0.218, 0.025, 14, 0x54565c); }
  });
  for (const s of ['l', 'r']) { put('upperleg' + s, k => bundle(k, 0.26, 0.095, false)); put('lowerleg' + s, k => bundle(k, 0.17, 0.085)); }
  if (swings) { put('upperarmr', k => bundle(k, 0.24, 0.08, false)); put('lowerarmr', k => bundle(k, 0.2, 0.075)); put('handslotr', k => { k.cyl(0, -0.2, 0, 0.032, 0.026, 1.15, 7, WOOD, { jit: 0.16, vary: 0.12 }); k.cyl(0, -0.06, 0, 0.042, 0.042, 0.13, 7, ROPE); if (id === 'straw_guard') { k.box(0, 0.12, 0, 0.3, 0.05, 0.06, WOOD); } }); }
}
/** What the captain wears for each rank, above the bucket. */
const plume = (k: MeshKit, rank: number) => { const y = 0.48; if (rank === 1) for (let i = 0; i < 5; i++) k.box(0, y - 0.02, -0.06 + i * 0.035, 0.03, 0.2 + i * 0.015, 0.03, 0x9b2f2c, { rx: -0.5 + i * 0.2, taper: 0.6 }); if (rank === 2) { k.box(0, y - 0.04, 0, 0.72, 0.13, 0.12, 0x2f4a5c, { taper: 0.35 }); k.cyl(0, y + 0.03, 0.065, 0.045, 0.045, 0.02, 9, 0xb8b4aa, { rx: 1.57 }); } if (rank >= 3) for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.box(Math.sin(a) * 0.17, y - 0.05, Math.cos(a) * 0.17, 0.125, i % 2 ? 0.11 : 0.19, 0.02, 0xe6d9b8, { ry: a, taper: 0.55, vary: 0.05 }); } };

/** One of Pell's straw men: a real target on a pole. It stays where it was planted, comes back when it falls, and teaches nothing by itself. */
export class Straw extends Enemy {
  /** What it does in the lesson under way. */ duty: 'none' | 'stand' | 'slow' | 'quick' = 'none'; /** Its stance can be worn down. */ soft = false; /** It never quite breaks. */ firmly = false; /** Seconds it stays open once broken, 0 for the usual. */ openFor = 0; rank = 0; private wait = 1; private mat = kitMaterial({ emissive: 0xffffff, emissiveIntensity: 0 }); private hat: THREE.Mesh | null = null; private mark: THREE.Mesh; private face0: number;
  constructor(ctx: Ctx, readonly kind: StrawId, x: number, z: number, yaw: number, rank = 0) {
    super(ctx, kind, { x, z, r: 0, group: 'straw' }, undefined, { def: define(kind) }); this.face0 = yaw; this.model!.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.visible = false; }); let seed = 700 + IDS.indexOf(kind) * 20;
    const put: Put = (bone, f) => { const k = new MeshKit(seed++); f(k); const m = new THREE.Mesh(k.build(), this.mat); m.castShadow = m.receiveShadow = true; m.userData.straw = 1; this.model!.bones.get(bone)!.add(m); return m; };
    dress(put, kind); if (kind === 'straw_guard') this.hat = put('head', k => plume(k, rank)); this.rank = rank; if (kind === 'straw_guard') this.def.name = RANKS[Math.min(rank, RANKS.length - 1)];
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.5) })); this.mark.rotation.x = Math.PI; this.mark.visible = false; this.root.add(this.mark);
    this.hostile = false; this.brain.alert = () => {}; this.brain.calm = () => {}; this.brain.update = dt => this.drive(dt); this.spawn(x, z, yaw);
  }
  /** Marks this one as the straw man to work with. */
  set chosen(v: boolean) { this.mark.visible = v; }
  promote(rank: number) { if (rank === this.rank || !this.hat) return; this.rank = rank; this.def.name = RANKS[Math.min(rank, RANKS.length - 1)]; const k = new MeshKit(790); plume(k, rank); this.hat.geometry.dispose(); this.hat.geometry = k.build(); }
  /** Sets it up for a lesson. `tough` is how many plain cuts it can take. */
  assign(duty: Straw['duty'], o: { soft?: boolean; firmly?: boolean; posture?: number; open?: number; tough?: number } = {}) { this.duty = duty; this.soft = !!o.soft; this.firmly = !!o.firmly; this.openFor = o.open ?? 0; this.def.posture = o.posture ?? (this.kind === 'straw' ? 99 : 120); this.maxHp = Math.max(160, Math.round(this.ctx.stats.phys * (o.tough ?? 40))); this.hp = this.maxHp; this.wait = 1.2; this.settle(); if (this.dead) this.rise(); }
  /** Forgets every mark, crack and strain. */
  settle() { this.posture = 0; this.pressure = 0; this.broken = false; this.crack = this.weakT = 0; this.open.clear(); this.status.length = 0; if (this.attack) { this.attack = null; this.swinging = false; this.anim!.clear(CHOP, 0.2); } }
  /** Back on its pole after falling. */
  rise() { this.dead = false; this.deadT = 0; this.stagger = 0; this.hp = this.maxHp; this.settle(); this.anim!.clear(undefined, 0.5); this.chaff(22); this.ctx.audio.play('equip', this); }
  private chaff(n: number) { this.ctx.world.particles.emit({ x: this.x, y: this.y + 1.1, z: this.z, n, spread: 0.3, vel: 1.8, up: 1, life: 1.1, size: 0.09, color: 0xe0bd62, gravity: 3 }); }
  private drive(dt: number) {
    const p = this.ctx.player; if (this.duty !== 'slow' && this.duty !== 'quick') { this.turn(this.face0, 4, dt); return; } const d = this.distTo(p); if (d < 6) this.faceTo(p.x, p.z, 4, dt); if ((this.wait -= dt) > 0 || d > 2.35 || p.state === 'talk' || p.dead || this.facing(p) < 0.8) return;
    const a = this.def.attacks[this.duty === 'slow' ? 0 : 1], k = this.duty === 'quick' ? 1 - Math.min(3, this.rank) * 0.07 : 1; this.begin(k === 1 ? a : { ...a, dur: a.dur * k, hitAt: a.hitAt * k }); this.wait = this.duty === 'slow' ? 1.5 : 1.1 + Math.random() * 0.8;
  }
  push() { /* planted */ } provoke() { /* straw holds no grudge */ } feed(id: StatusId, n: number, dmg: number) { return super.feed(id, n, Math.min(dmg, 6)); }
  protected step(_x: number, _z: number, dt: number) { super.step(0, 0, dt); }
  strain(n: number) { if (!this.soft) return; const most = this.def.posture * 0.8 - this.posture; super.strain(this.firmly ? Math.min(n, most) : n); }
  reel(t: number, text?: string) { super.reel(this.openFor && this.broken ? this.openFor : t, text); }
  update(dt: number) { super.update(dt); if (this.dead) { if (this.deadT > 2.1) this.rise(); return; } if (this.duty !== 'quick' && this.barT < 4.6) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.6 * dt); }
  takeHit(h: Parameters<Enemy['takeHit']>[0]) { const hit = super.takeHit(h); if (hit && !h.guarded) this.chaff(6); return hit; }
  render(alpha: number, dt: number) { super.render(alpha, dt); const f = this.model!.flash, s = this.status[0]; this.mat.emissive.setHex(f > 0 || !s ? 0xffe8d0 : parseInt(STATUS[s.id].color.slice(1), 16)); this.mat.emissiveIntensity = f > 0 ? f : s ? 0.22 : 0; if (this.mark.visible) { this.mark.position.y = 2.95 + Math.sin(this.ctx.time * 3) * 0.07; this.mark.rotation.y = this.ctx.time * 1.6; } }
  dispose() { this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.straw) m.geometry.dispose(); }); this.mark.geometry.dispose(); (this.mark.material as THREE.Material).dispose(); this.mat.dispose(); super.dispose(); }
}
