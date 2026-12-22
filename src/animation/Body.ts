import * as THREE from 'three';
import type { Animator } from './Animator';
import { clamp } from '../core/math';
import { reachLeg, turnBone } from './Ik';

interface Foot { up: THREE.Bone; low: THREE.Bone; foot: THREE.Bone; toes: THREE.Bone; /** Where the ball of the foot was set down, and how far that is from where the clip has it now. */ lock: THREE.Vector3; off: THREE.Vector3; from: THREE.Vector3; down: boolean; /** Progress of a step taken to catch up, or -1. */ step: number; ankle: THREE.Vector3; toe: THREE.Vector3; q: THREE.Quaternion }
/** Swings back to rest after a push. */
class Spring { v = 0; x = 0; constructor(private k: number, private c: number) {} tick(dt: number) { this.v += (-this.k * this.x - this.c * this.v) * dt; this.x += this.v * dt; } }
/** What the clips cannot know: where the ground is, how fast the body is really moving, where a blow came from and who is worth looking at. Runs after the mixer. The torso is left alone during attacks, whose blades follow recorded paths. */
export class Body {
  /** Standing on something. Feet are only planted then. */ grounded = true; /** Off for bodies too far away to be worth it. */ near = true;
  /** Counts footfalls, for sounds. */ steps = 0; /** World point to look at. */ look: THREE.Vector3 | null = null; /** Height of the ground under a point; without it the ground is flat. */ ground: ((x: number, z: number) => number) | null = null;
  /** How tired someone looks at rest: shoulders forward and head down at 1, chest lifted below 0. */ weary = 0; /** Heavier bodies give less. */ mass = 1; private feet: Foot[]; private last = new THREE.Vector3(NaN); private v = new THREE.Vector3(); private lag = new THREE.Vector3(); private fall = new Spring(150, 15); private side = new Spring(150, 15); private twist = new Spring(130, 14); private sink = new Spring(170, 17); private yaw = 0; private pitch = 0; private drop = 0; private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private fwd = new THREE.Vector3(); private left = new THREE.Vector3(); private Y = new THREE.Vector3(0, 1, 0);
  constructor(private root: THREE.Object3D, private bones: Map<string, THREE.Bone>, readonly scale: number) { const b = (n: string) => bones.get(n)!; this.feet = ['l', 'r'].map(s => ({ up: b('upperleg' + s), low: b('lowerleg' + s), foot: b('foot' + s), toes: b('toes' + s), lock: new THREE.Vector3(), off: new THREE.Vector3(), from: new THREE.Vector3(), down: false, step: -1, ankle: new THREE.Vector3(), toe: new THREE.Vector3(), q: new THREE.Quaternion() })); }
  /** A push from a blow: `x`,`z` is the way it was going, in the world; `turn` spins the shoulders, positive to the left. */
  hit(x: number, z: number, power: number, turn = 0) { const l = Math.hypot(x, z) || 1; this.axes(); const f = (x * this.fwd.x + z * this.fwd.z) / l, s = (x * this.left.x + z * this.left.z) / l, k = power / this.mass; this.fall.v += f * 5.2 * k; this.side.v += s * 7 * k; this.twist.v += clamp(turn - s * 0.6, -1.2, 1.2) * 4.5 * k; }
  /** Knees give under a landing or a stop. */
  dip(v: number) { this.sink.v += v; }
  /** Forget where the feet were, after being put somewhere else. */
  reset() { this.last.x = NaN; }
  private axes() { this.root.getWorldQuaternion(this.q); this.fwd.set(0, 0, 1).applyQuaternion(this.q).setY(0).normalize(); this.left.set(this.fwd.z, 0, -this.fwd.x); }
  private bend(n: string, pitch: number, yaw: number, roll: number) { const b = this.bones.get(n)!; if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) < 1e-4) return; turnBone(b, this.q.setFromAxisAngle(this.left, pitch)); if (roll) turnBone(b, this.q.setFromAxisAngle(this.fwd, -roll)); if (yaw) turnBone(b, this.q.setFromAxisAngle(this.Y, yaw)); }
  solve(anim: Animator, dt: number) {
    const R = this.root; R.updateWorldMatrix(true, true); this.axes(); const pos = this.p.setFromMatrixPosition(R.matrixWorld), S = this.scale, on = this.grounded && this.near; if (!dt) return;
    if (isNaN(this.last.x) || pos.distanceTo(this.last) > Math.max(1.2, 22 * dt)) { this.last.copy(pos); this.v.set(0, 0, 0); this.lag.set(0, 0, 0); for (const f of this.feet) { f.off.set(0, 0, 0); f.down = false; f.step = -1; } }
    this.v.lerp(this.e2.subVectors(pos, this.last).divideScalar(dt).setY(0), 1 - Math.exp(-18 * dt)); this.last.copy(pos); this.lag.lerp(this.v, 1 - Math.exp(-4.2 * dt)); const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) for (const s of [this.fall, this.side, this.twist, this.sink]) s.tick(dt / n); if (!this.near) return;
    const acting = anim.acting, calm = 1 - acting, speed = this.v.length(), dx = this.v.x - this.lag.x, dz = this.v.z - this.lag.z, ahead = dx * this.fwd.x + dz * this.fwd.z, lean = clamp(ahead * (speed < this.lag.length() ? 0.075 : 0.05), -0.36, 0.28) * calm + clamp((speed - 5.6) * 0.06, 0, 0.13) * calm * Math.sign(this.v.dot(this.fwd)), bank = clamp((dx * this.left.x + dz * this.left.z) * 0.04, -0.2, 0.2) * calm;
    for (const f of this.feet) { f.ankle.setFromMatrixPosition(f.foot.matrixWorld); f.toe.setFromMatrixPosition(f.toes.matrixWorld); f.foot.getWorldQuaternion(f.q); } const floor = pos.y;
    // Body: momentum, then whatever a blow did to it, with the head following late.
    const fall = clamp(this.fall.x, -0.6, 0.6), side = clamp(this.side.x, -0.55, 0.55), tw = clamp(this.twist.x, -0.7, 0.7); this.bend('hips', lean * 0.45 + fall * 0.35, 0, bank * 0.4 + side * 0.3); this.bend('spine', lean * 0.55 + fall * 0.4, tw * 0.45, bank * 0.6 + side * 0.4); this.bend('chest', fall * 0.45, tw * 0.55, side * 0.4); this.bend('head', -lean * 0.8 - this.fall.v * 0.022, -tw * 0.4, -bank * 0.7 - this.side.v * 0.022);
    if (this.weary) { const k = this.weary * calm * clamp(1 - speed / 4); this.bend('spine', 0.1 * k, 0, 0); this.bend('chest', 0.1 * k, 0, 0); this.bend('head', 0.09 * k, 0, 0); } this.watch(dt, calm); if (!on) { for (const f of this.feet) { f.down = false; f.step = -1; f.off.set(0, 0, 0); } return; }
    // Knees bend for a landing, and when a planted foot would otherwise be out of reach.
    const gait = anim.moving, slack = calm > 0.6 ? 0.075 * S : 0; let need = 0; this.plant(dt, gait, acting, floor, S); for (const f of this.feet) { this.p.setFromMatrixPosition(f.up.matrixWorld); const reach = (f.low.position.length() + f.foot.position.length()) * S * 0.995, gx = f.ankle.x + f.off.x - this.p.x, gz = f.ankle.z + f.off.z - this.p.z, h = this.p.y - (f.ankle.y + f.off.y), flat = Math.min(reach * 0.96, Math.hypot(gx, gz)); if (f.down) need = Math.max(need, h - Math.sqrt(reach * reach - flat * flat)); }
    this.drop += (clamp(need, 0, slack) - this.drop) * (1 - Math.exp(-22 * dt)); const low = this.drop + clamp(this.sink.x, -0.02, 0.16) * S * Math.max(0.35, calm); if (Math.abs(low) > 1e-4) { const h = this.bones.get('hips')!; h.parent!.getWorldQuaternion(this.q).invert(); h.position.add(this.e2.set(0, -low / S, 0).applyQuaternion(this.q)); h.updateMatrixWorld(true); }
    for (const f of this.feet) { this.p.copy(f.ankle).add(f.off); reachLeg(f.up, f.low, f.foot, this.p, f.q, this.fwd); }
  }
  private e2 = new THREE.Vector3();
  /** Holds each sole where it came down until the gait lifts it, or a small step brings it back under the body. */
  private plant(dt: number, gait: number, acting: number, floor: number, S: number) {
    const far = (gait > 0.5 ? 0.24 : 0.3) * S, tol = gait > 0.3 ? 9 : (acting > 0.5 ? 0.2 : 0.075) * S;
    for (let i = 0; i < 2; i++) { const f = this.feet[i], o = this.feet[1 - i], toe = f.toe.y - floor, touching = toe < 0.075 * S;
      if (f.step >= 0) { f.step += dt / (acting > 0.5 ? 0.12 : 0.2); const k = Math.min(1, f.step), s = k * k * (3 - 2 * k); f.off.copy(f.from).multiplyScalar(1 - s); f.off.y = Math.sin(k * Math.PI) * 0.07 * S; if (k >= 1) { f.step = -1; f.off.y = 0; f.down = false; } else continue; }
      if (touching) { if (!f.down) { f.down = true; f.lock.copy(f.toe).add(f.off); if (gait > 0.3) this.steps++; } f.off.subVectors(f.lock, f.toe).setY(0); const l = f.off.length(); if (l > far) { f.off.multiplyScalar(far / l); f.lock.copy(f.toe).add(f.off); } if (l > tol && o.step < 0) { f.step = 0; f.from.copy(f.off); } }
      else { f.down = false; f.off.multiplyScalar(Math.exp(-16 * dt)); }
      if (this.ground) { const y = clamp(this.ground(f.ankle.x + f.off.x, f.ankle.z + f.off.z) - floor, -0.2 * S, 0.25 * S); f.off.y = y * clamp(1 - (toe - 0.05 * S) / (0.3 * S)); }
    }
  }
  /** Turns the head, and a little of the shoulders, to whatever is worth looking at. */
  private watch(dt: number, calm: number) {
    let y = 0, p = 0; if (this.look) { const h = this.e2.setFromMatrixPosition(this.bones.get('head')!.matrixWorld), dx = this.look.x - h.x, dz = this.look.z - h.z, f = dx * this.fwd.x + dz * this.fwd.z, s = dx * this.left.x + dz * this.left.z, d = Math.hypot(dx, dz); if (d > 0.4 && f > -d * 0.35) { y = clamp(Math.atan2(s, f), -1.05, 1.05); p = clamp(-Math.atan2(this.look.y - h.y - 0.25 * this.scale, d), -0.45, 0.5); } }
    const k = 1 - Math.exp(-6 * dt); this.yaw += (y - this.yaw) * k; this.pitch += (p - this.pitch) * k; const c = calm * calm; this.bend('chest', 0, this.yaw * 0.25 * c, 0); this.bend('head', this.pitch * c, this.yaw * 0.65 * c, 0);
  }
}
