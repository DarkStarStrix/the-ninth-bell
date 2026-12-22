import * as THREE from 'three';
import type { CharacterBody } from '../physics/Physics';
import { Animator } from '../animation/Animator';
import { CharacterModel, type BodySpec } from '../animation/CharacterModel';
import { Trail } from '../rendering/Trail';
import type { Ctx } from '../core/Ctx';
import type { Affinity } from '../data/dragon';
import { STATUS, applyStatus, tickStatus, type Blow, type StatusInst } from '../combat/formulas';
import { aimTilt, type Contact, type Pose, type Timing } from '../combat/swings';
import type { BladePath } from '../data/blades';
import type { StatusId } from '../data/items';
import { damp, dampAngle, lerp, angleDelta } from '../core/math';

/** A blow after its damage has been worked out (against enemies) or before defence has answered it (against the player). */
export interface Hit { dmg: number; phys?: number; elem?: number; crit: boolean; from: { x: number; z: number }; knock: number; posture?: number; status?: StatusId; heavy?: boolean; blow?: Blow; projectile?: boolean; attacker?: Actor; magic?: boolean; guarded?: boolean; color?: number; aff?: Affinity; /** Where the blade met the body and which way it was going. */ at?: Contact }
/** Anything with a body, animation and health. Simulated at a fixed step and drawn interpolated. */
export abstract class Actor {
  readonly body: CharacterBody; readonly root = new THREE.Group(); model: CharacterModel | null = null; anim: Animator | null = null; readonly trail = new Trail(); hp = 1; maxHp = 1; dead = false; yaw = 0; status: StatusInst[] = []; stagger = 0; protected prev = new THREE.Vector3(); protected prevYaw = 0; protected kx = 0; protected kz = 0; swinging = false; protected a = new THREE.Vector3(); protected b = new THREE.Vector3(); slow = 0; root0 = 0; headY = 1.7;
  /** Lengthens the trail beyond the steel, for wind. */ protected reach = 1;
  /** Aim of the whole body while striking: leaning over the feet, turning into the cut, and height above the ground in a leap. The hit test and the picture share these. */
  tilt = 0; twist = 0; hop = 0; private was = { tilt: 0, twist: 0, hop: 0 }; /** How far the picture is between the last two steps. */ protected alpha = 1;
  constructor(protected ctx: Ctx, readonly radius: number, readonly height: number) { this.body = ctx.phys.body(radius, height); ctx.world.scene.add(this.root, this.trail.mesh); }
  get x() { return this.body.pos.x; } get y() { return this.body.pos.y; } get z() { return this.body.pos.z; }
  protected build(spec: BodySpec, scale: number) { this.model = new CharacterModel(this.ctx.assets, spec, scale); this.root.add(this.model.root); this.anim = new Animator(this.model.root, this.ctx.assets.clips); this.model.alive(); }
  /** Metres per second over the current step. */
  get velX() { return (this.x - this.prev.x) * 60; } get velZ() { return (this.z - this.prev.z) * 60; }
  teleport(x: number, y: number, z: number, yaw = this.yaw) { this.body.teleport(x, y, z); this.yaw = this.prevYaw = yaw; this.prev.set(x, y, z); this.kx = this.kz = 0; }
  turn(target: number, rate: number, dt: number) { this.yaw = dampAngle(this.yaw, target, rate, dt); }
  faceTo(x: number, z: number, rate: number, dt: number) { this.turn(Math.atan2(x - this.x, z - this.z), rate, dt); }
  distTo(o: { x: number; z: number }) { return Math.hypot(o.x - this.x, o.z - this.z); }
  /** 1 when o is straight ahead, -1 when behind. */
  facing(o: { x: number; z: number }) { return Math.cos(angleDelta(this.yaw, Math.atan2(o.x - this.x, o.z - this.z))); }
  beginStep() { this.prev.set(this.x, this.y, this.z); this.prevYaw = this.yaw; this.was.tilt = this.tilt; this.was.twist = this.twist; this.was.hop = this.hop; }
  stand(): Pose { return { x: this.x, y: this.y, z: this.z, yaw: this.yaw + this.twist, tilt: this.tilt, hop: this.hop }; }
  /** Brings the body into line for a blow by the time the blade is live, and lets it go afterwards. */
  protected aim(s: Timing | null, path: BladePath | null, t: number, foe: { dist: number; lo: number; hi: number } | null, most: number, dt: number, back = 0.2) {
    if (s && path && t < s.to) { if (t > s.from + dt) return; const left = s.from - t + dt, k = left <= dt ? 1 : dt / left; this.tilt += ((foe ? aimTilt(path, s, foe.dist, foe.lo, foe.hi, most, back) : 0) - this.tilt) * k; this.twist += (path.turn - this.twist) * k; } else { this.tilt = damp(this.tilt, 0, 9, dt); this.twist = damp(this.twist, 0, 9, dt); if (Math.abs(this.tilt) + Math.abs(this.twist) < 0.002) this.tilt = this.twist = 0; }
  }
  protected get leanNow() { return lerp(this.was.tilt, this.tilt, this.alpha); } protected get hopNow() { return lerp(this.was.hop, this.hop, this.alpha); }
  /** Applies velocity, gravity and decaying knockback. */
  protected step(vx: number, vz: number, dt: number, gravity = 21) { this.body.vy = Math.max(-28, this.body.vy - gravity * dt); this.body.move((vx + this.kx) * dt, this.body.vy * dt, (vz + this.kz) * dt); const d = Math.exp(-7 * dt); this.kx *= d; this.kz *= d; }
  push(x: number, z: number) { this.kx += x; this.kz += z; }
  afflict(id: StatusId, dmg: number, dur = 1) { applyStatus(this.status, id, dmg, dur); }
  protected tickStatus(dt: number) { if (!this.status.length) { this.slow = 0; return 0; } const r = tickStatus(this.status, dt); this.slow = r.slow; const s = this.status[0]; if (s && Math.random() < dt * 12) { this.ctx.world.particles.emit({ x: this.x, y: this.y + this.height * 0.5, z: this.z, spread: this.radius, up: 1, life: 0.6, size: 0.12, color: parseInt(STATUS[s.id].color.slice(1), 16), glow: s.id === 'bleed' || s.id === 'poison' ? 0 : 1 }); } return r.damage; }
  render(alpha: number, dt: number) {
    this.alpha = alpha; this.root.position.set(lerp(this.prev.x, this.x, alpha), lerp(this.prev.y, this.y, alpha), lerp(this.prev.z, this.z, alpha)); this.root.rotation.y = this.prevYaw + angleDelta(this.prevYaw, this.yaw) * alpha + lerp(this.was.twist, this.twist, alpha); if (this.model) this.model.root.rotation.x = this.leanNow;
    if (this.anim && this.model) { this.anim.timeScale = 1 - this.slow * 0.6; this.anim.update(dt); const s = this.status[0]; this.model.post(dt, s ? { color: parseInt(STATUS[s.id].color.slice(1), 16), k: 0.28 } : null); if (this.swinging && this.model.blade(this.a, this.b)) { if (this.reach !== 1) this.b.sub(this.a).multiplyScalar(this.reach).add(this.a); this.trail.push(this.a, this.b); } } this.trail.update(dt);
  }
  dispose() { this.root.removeFromParent(); this.trail.mesh.removeFromParent(); this.trail.mesh.geometry.dispose(); (this.trail.mesh.material as THREE.Material).dispose(); this.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) m.skeleton.dispose(); }); this.model?.dispose(); this.body.dispose(); }
}
