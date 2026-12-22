import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import { turnBone } from './Ik';

/** What the wolf wants to show, each from 0 to 1. */
export interface Mood { /** Gathering for a leap. */ coil: number; /** Jaws thrown forward. */ snap: number; howl: number; /** Stance broken. */ slump: number; /** Stalking: head low, eyes up. */ stalk: number; dead: number }
/** The fox rig has a walk, a run and a look around, and nothing else. This gives it a neck that means something: threat, leap, bite, pain and song. */
export class Dog {
  private b: Record<string, THREE.Object3D> = {}; private m: Mood = { coil: 0, snap: 0, howl: 0, slump: 0, stalk: 0, dead: 0 }; private pitch = 0; private side = 0; private vp = 0; private vs = 0; private yaw = 0; private t = Math.random() * 9; private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private X = new THREE.Vector3(); private Y = new THREE.Vector3(0, 1, 0); private Z = new THREE.Vector3(); private rest = new Map<THREE.Object3D, THREE.Quaternion>();
  constructor(private g: THREE.Object3D) { for (const [k, n] of [['hip', 'Hip'], ['back', 'Spine01'], ['chest', 'Spine02'], ['neck', 'Neck'], ['head', 'Head'], ['tail', 'Tail01'], ['tip', 'Tail02']]) g.traverse(o => { if ((o as THREE.Bone).isBone && o.name.includes(n)) this.b[k] ??= o; }); }
  /** A push from a blow, in the world. */
  hit(x: number, z: number, power: number) { const l = Math.hypot(x, z) || 1; this.axes(); this.vp += ((x * this.Z.x + z * this.Z.z) / l) * 5 * power; this.vs += ((x * this.X.x + z * this.X.z) / l) * 7 * power; }
  private axes() { this.g.getWorldQuaternion(this.q); this.Z.set(0, 0, 1).applyQuaternion(this.q).setY(0).normalize(); this.X.set(this.Z.z, 0, -this.Z.x); }
  /** Before the mixer runs: undo what was added last frame, since it leaves unchanged bones alone. */
  before() { for (const [o, q] of this.rest) o.quaternion.copy(q); }
  private bend(n: string, pitch: number, yaw = 0, roll = 0) { const b = this.b[n]; if (!b) return; if (pitch) turnBone(b, this.q.setFromAxisAngle(this.X, pitch)); if (yaw) turnBone(b, this.q.setFromAxisAngle(this.Y, yaw)); if (roll) turnBone(b, this.q.setFromAxisAngle(this.Z, -roll)); }
  after(dt: number, want: Partial<Mood>, look: THREE.Vector3 | null) {
    this.t += dt; this.g.updateWorldMatrix(true, true); this.axes(); for (const k in this.b) { let q = this.rest.get(this.b[k]); if (!q) this.rest.set(this.b[k], (q = new THREE.Quaternion())); q.copy(this.b[k].quaternion); }
    const m = this.m; for (const k in m) { const K = k as keyof Mood, w = want[K] ?? 0; m[K] = damp(m[K], w, K === 'snap' ? 30 : K === 'howl' ? 5 : w > m[K] ? 14 : 8, dt); }
    const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) { const h = dt / n; this.vp += (-140 * this.pitch - 13 * this.vp) * h; this.pitch += this.vp * h; this.vs += (-140 * this.side - 13 * this.vs) * h; this.side += this.vs * h; }
    let y = 0; if (look && !m.dead) { this.p.setFromMatrixPosition(this.b.neck.matrixWorld); const dx = look.x - this.p.x, dz = look.z - this.p.z; y = clamp(Math.atan2(dx * this.X.x + dz * this.X.z, dx * this.Z.x + dz * this.Z.z), -0.9, 0.9); if (dx * this.Z.x + dz * this.Z.z < 0) y = 0; } this.yaw = damp(this.yaw, y, 7, dt);
    const sway = Math.sin(this.t * 3.1), breath = Math.sin(this.t * 2.2) * 0.02, live = 1 - m.dead, w = live * (1 - m.slump * 0.8);
    this.bend('back', 0.16 * m.coil - 0.12 * m.snap + 0.1 * m.slump + this.pitch * 0.3, this.side * 0.4, this.side * 0.35 + 0.1 * sway * m.slump); this.bend('chest', 0.24 * m.coil - 0.2 * m.howl - 0.1 * m.snap + 0.16 * m.slump + 0.1 * m.stalk + this.pitch * 0.4, this.side * 0.4, 0.08 * sway * m.slump);
    this.bend('neck', breath * live + 0.42 * m.stalk + 0.35 * m.coil - 0.25 * m.snap - 0.85 * m.howl + 0.75 * m.slump + 0.5 * m.dead + this.pitch * 0.6, this.yaw * 0.55 * w - this.side * 0.5 + 0.18 * sway * m.slump, this.side * 0.3); this.bend('head', -0.38 * m.stalk - 0.42 * m.coil + (0.3 - 0.5 * m.snap) * m.snap - 0.45 * m.howl + 0.2 * m.slump - this.vp * 0.03, this.yaw * 0.4 * w - this.side * 0.3, 0.2 * sway * m.slump);
    const wag = Math.sin(this.t * 1.7) * 0.12 * live; this.bend('tail', -0.35 * m.coil - 0.5 * m.snap - 0.25 * m.stalk + 0.55 * m.slump + 0.3 * m.howl, wag * (1 - m.coil)); this.bend('tip', -0.1 * m.coil, wag * 1.3);
  }
}
