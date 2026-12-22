import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../../core/math';

/** Nodes along the body, from the joint behind the head (0) to the tip of the tail. */
export const NODES = 49, GAP = 0.8, LENGTH = (NODES - 1) * GAP;
/** Nodes at the shoulder, the hips and the root of the free tail. */
export const SHOULDER = 13, HIP = 31, TAIL = 34;
export const NECK_LEN = SHOULDER * GAP, TAIL_LEN = (NODES - 1 - TAIL) * GAP;
const GIRTH: [number, number][] = [[0, 0.6], [2, 0.52], [6, 0.6], [10, 0.82], [13, 1.06], [17, 1.02], [23, 0.94], [28, 0.98], [31, 1.0], [35, 0.72], [41, 0.42], [46, 0.2], [48, 0.07]];
/** Half thickness of the body at a node, which may be fractional. */
export const girth = (n: number) => { for (let i = 1; i < GIRTH.length; i++) if (n <= GIRTH[i][0]) { const [a, x] = GIRTH[i - 1], [b, y] = GIRTH[i], k = (n - a) / (b - a); return lerp(x, y, k * k * (3 - 2 * k) * 0.5 + k * 0.5); } return 0.07; };

const DS = 0.2;
/** The way the shoulders have come and will go, in equal steps. The body follows it exactly, so it never slides sideways. */
export class Path {
  private p: number[] = []; /** Distance along the path at the first kept point. */ private from = 0;
  get end() { return this.from + (this.p.length / 3 - 1) * DS; }
  lay(pts: THREE.Vector3[]) { this.p = []; this.from = 0; this.put(pts); }
  private put(pts: THREE.Vector3[]) { const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); c.arcLengthDivisions = Math.max(80, pts.length * 40); const n = Math.max(1, Math.round(c.getLength() / DS)), v = new THREE.Vector3(); for (let i = this.p.length ? 1 : 0; i <= n; i++) { c.getPointAt(i / n, v); this.p.push(v.x, v.y, v.z); } }
  /** Replaces everything beyond `s` with a curve that leaves in the present direction. Old ground further back than `keep` is forgotten. */
  extend(s: number, pts: THREE.Vector3[], keep = LENGTH + 24) {
    const i = Math.max(1, Math.floor((s - this.from) / DS)); this.p.length = Math.min(this.p.length, (i + 1) * 3); const n = this.p.length / 3, a = new THREE.Vector3(...this.p.slice(-3) as [number, number, number]), b = this.at(this.from + Math.max(0, n - 6) * DS, new THREE.Vector3()), t = a.clone().sub(b).normalize();
    // The curve through the new points begins a little further along the old line, so the turn starts gently.
    const lead = a.clone().addScaledVector(t, Math.min(1.4, a.distanceTo(pts[0]) * 0.3)); this.put([a, lead, ...pts]);
    const drop = Math.floor((s - keep - this.from) / DS); if (drop > 40) { this.p.splice(0, drop * 3); this.from += drop * DS; } return this.end;
  }
  /** Brings the whole way down to the ground, once the body has fallen out of the air. */
  flatten(f: (x: number, z: number) => number, h: number) { const p = this.p; for (let i = 0; i < p.length; i += 3) { const g = f(p[i], p[i + 2]) + h; if (p[i + 1] > g && p[i + 1] < g + 60) p[i + 1] = g; } }
  at(s: number, o: THREE.Vector3) { const p = this.p, n = p.length / 3, f = (s - this.from) / DS; if (f <= 0) return this.beyond(o, 0, 1, f); if (f >= n - 1) return this.beyond(o, n - 1, n - 2, n - 1 - f); const i = Math.floor(f), k = f - i, j = i * 3; return o.set(lerp(p[j], p[j + 3], k), lerp(p[j + 1], p[j + 4], k), lerp(p[j + 2], p[j + 5], k)); }
  private beyond(o: THREE.Vector3, i: number, j: number, f: number) { const p = this.p, a = i * 3, b = j * 3, k = f; return o.set(p[a] + (p[b] - p[a]) * k, p[a + 1] + (p[b + 1] - p[a + 1]) * k, p[a + 2] + (p[b + 2] - p[a + 2]) * k); }
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
const hermite = (o: THREE.Vector3, p: THREE.Vector3, m: THREE.Vector3, q: THREE.Vector3, n: THREE.Vector3, k: number, t: number) => { const t2 = t * t, t3 = t2 * t; return o.copy(p).multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(m, k * (t3 - 2 * t2 + t)).addScaledVector(q, 3 * t2 - 2 * t3).addScaledVector(n, k * (t3 - t2)); };
/** A curve of a set length from `p` along `m` to `q` arriving along `n`. The slack is taken up by the bends. Writes `count` evenly spaced points after the first. */
export function limb(p: THREE.Vector3, m: THREE.Vector3, q: THREE.Vector3, n: THREE.Vector3, len: number, count: number, put: (i: number, v: THREE.Vector3) => void) {
  const S = 28, acc = new Float32Array(S + 1); let lo = 0.1, hi = len * 3.2, k = len; const measure = () => { let L = 0; A.copy(p); for (let i = 1; i <= S; i++) { hermite(B, p, m, q, n, k, i / S); L += A.distanceTo(B); acc[i] = L; A.copy(B); } return L; };
  for (let i = 0; i < 9; i++) { k = (lo + hi) / 2; if (measure() < len) lo = k; else hi = k; } const L = measure(); let j = 1; for (let i = 1; i <= count; i++) { const w = (i / count) * L; while (j < S && acc[j] < w) j++; const f = (w - acc[j - 1]) / (acc[j] - acc[j - 1] || 1); put(i, hermite(C, p, m, q, n, k, (j - 1 + clamp(f)) / S)); }
}

/** Something heavy pulled towards a mark: quick when `w` is high, never past it by much. */
export class Pull { readonly v = new THREE.Vector3(); constructor(readonly p = new THREE.Vector3()) {}
  step(to: THREE.Vector3, w: number, dt: number) { const e = Math.exp(-w * dt); D.copy(this.p).sub(to); const t = A.copy(this.v).addScaledVector(D, w).multiplyScalar(dt); this.v.addScaledVector(t, -w).multiplyScalar(e); this.p.copy(to).add(D.add(t).multiplyScalar(e)); }
  set(p: THREE.Vector3) { this.p.copy(p); this.v.set(0, 0, 0); } }

/** Everything the picture and the hit tests need to know about where the body is. */
export class Pose {
  readonly at = Array.from({ length: NODES }, () => new THREE.Vector3()); readonly turn = Array.from({ length: NODES }, () => new THREE.Quaternion()); readonly head = new THREE.Vector3(); readonly look = new THREE.Quaternion(); jaw = 0; readonly feet = Array.from({ length: 4 }, () => new THREE.Vector3()); /** How far each foot has come off the ground, 0 flat to 1 hanging. */ readonly lift = [0, 0, 0, 0];
  copy(o: Pose) { for (let i = 0; i < NODES; i++) { this.at[i].copy(o.at[i]); this.turn[i].copy(o.turn[i]); } this.head.copy(o.head); this.look.copy(o.look); this.jaw = o.jaw; for (let i = 0; i < 4; i++) { this.feet[i].copy(o.feet[i]); this.lift[i] = o.lift[i]; } return this; }
  between(a: Pose, b: Pose, k: number) { for (let i = 0; i < NODES; i++) { this.at[i].lerpVectors(a.at[i], b.at[i], k); this.turn[i].slerpQuaternions(a.turn[i], b.turn[i], k); } this.head.lerpVectors(a.head, b.head, k); this.look.slerpQuaternions(a.look, b.look, k); this.jaw = lerp(a.jaw, b.jaw, k); for (let i = 0; i < 4; i++) { this.feet[i].lerpVectors(a.feet[i], b.feet[i], k); this.lift[i] = lerp(a.lift[i], b.lift[i], k); } return this; }
}
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
/** A frame looking along `z` with its back to the sky, or to `up` when it runs straight up or down. */
export const facing = (q: THREE.Quaternion, z: THREE.Vector3, up = UP) => { Z.copy(z).normalize(); X.crossVectors(up, Z); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z, X); return q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); };

/** Where the limbs are wanted. Behaviour writes it, the spine carries it out with weight. */
export interface Want { head: THREE.Vector3; /** Point the head looks at. */ look: THREE.Vector3; /** 0 the neck runs on along the path, 1 it is free. */ neck: number; quick: number; jaw: number; tail: THREE.Vector3; tailFree: number; tailQuick: number; /** Feet under their own control, by leg; null walks. */ feet: (THREE.Vector3 | null)[]; roll: number; /** 0 standing, 1 in the air. */ fly: number; /** 1 lets the whole body sag to the ground. */ sag: number; /** 1 lets it fall out of the air. */ drop: number }
/** The living spine: a body drawn along its path, a neck and tail that move freely, four legs that step, and breath under it all. */
export class Spine {
  readonly path = new Path(); /** How far along the path the shoulders are, and how fast they go. */ s = 0; v = 0; t = 0; readonly now = new Pose(); readonly was = new Pose(); private headP = new Pull(); private lookP = new Pull(); private tailP = new Pull(); neck = 0; private tail = 0; fly = 0; private sag = 0; private roll = 0; private step = [0, 0, 0, 0].map(() => ({ from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 })); private up = new THREE.Vector3(0, 1, 0);
  /** Called when a foot comes down. */ onStep: ((i: number, p: THREE.Vector3) => void) | null = null;
  readonly want: Want = { head: new THREE.Vector3(), look: new THREE.Vector3(0, 0, 1), neck: 0, quick: 4, jaw: 0, tail: new THREE.Vector3(), tailFree: 0, tailQuick: 4, feet: [null, null, null, null], roll: 0, fly: 0, sag: 0, drop: 0 }; private low = 0;
  constructor(readonly floor: (x: number, z: number) => number) {}
  /** Shoulder height above the floor when standing. */ static readonly STAND = 1.75;
  tangent(s: number, o: THREE.Vector3) { this.path.at(s + 0.4, o); return o.sub(this.path.at(s - 0.4, D)).normalize(); }
  /** Puts every part straight into its wanted place, for the first frame. */
  settle() { const w = this.want; this.neck = w.neck; this.tail = w.tailFree; this.fly = w.fly; this.sag = w.sag; this.headP.set(w.head); this.lookP.set(w.look); this.tailP.set(w.tail); this.solve(0); for (let i = 0; i < 4; i++) { this.footing(i, this.now.feet[i]); this.step[i].t = 1; this.step[i].to.copy(this.now.feet[i]); } this.solve(0); this.was.copy(this.now); }
  update(dt: number) {
    this.was.copy(this.now); this.t += dt; const w = this.want; this.s += this.v * dt; this.neck = damp(this.neck, w.neck, 3.2, dt); if (Math.abs(this.neck - w.neck) < 0.004) this.neck = w.neck; this.tail = damp(this.tail, w.tailFree, 4, dt); this.fly = damp(this.fly, w.fly, 3, dt); this.sag = damp(this.sag, w.sag, w.sag > this.sag ? 7 : 2.4, dt); this.roll = damp(this.roll, w.roll, 4, dt);
    // Out of the air it falls faster and faster; once it lies on the stone its path does too, and nothing holds it up any more.
    if (w.drop) { this.low = Math.min(1, this.low + dt * (0.5 + this.low * 5)); if (this.low >= 1) { this.path.flatten(this.floor, Spine.STAND); w.drop = this.low = 0; this.fly = w.fly = 0; } }
    // A free limb starts from wherever it already is, so taking hold of it never jerks.
    if (this.neck < 0.02) { this.headP.set(this.now.head); Z.set(0, 0, 9).applyQuaternion(this.now.look); this.lookP.set(Z.add(this.now.head)); } if (this.tail < 0.02) this.tailP.set(this.now.at[NODES - 1]);
    this.headP.step(w.head, w.quick, dt); this.lookP.step(w.look, Math.max(5, w.quick), dt); this.tailP.step(w.tail, w.tailQuick, dt); this.solve(dt);
  }
  private wave(i: number, o: THREE.Vector3, side: THREE.Vector3) {
    const t = this.t, f = this.fly, far = smoothstep(SHOULDER, SHOULDER + 5, i); if (f > 0.01) { const a = Math.sin(i * 0.36 - t * 3.4) * 0.55 * f * (0.35 + 0.65 * far), b = Math.cos(i * 0.31 - t * 2.6) * 0.5 * f * (0.3 + 0.7 * far); o.addScaledVector(side, a); o.y += b; }
    const g = 1 - f; if (g > 0.01 && i > SHOULDER) { // Standing, the back rises over the legs and rests between them.
      const mid = smoothstep(SHOULDER + 2, SHOULDER + 8, i) * (1 - smoothstep(HIP - 7, HIP - 1, i)), end = smoothstep(HIP + 1, HIP + 7, i); o.y -= (mid * 0.62 + end * 1.1 + this.sag * (1 - mid) * (1 - end) * 0.8) * g; o.addScaledVector(side, Math.sin(i * 0.42 - t * 0.9) * 0.16 * g * far); } else if (i <= SHOULDER) o.y -= this.sag * 0.8 * g;
  }
  private solve(dt: number) {
    const N = this.now, w = this.want, P = N.at, side = new THREE.Vector3(), T = new THREE.Vector3(); void w;
    for (let i = 0; i < NODES; i++) { const s = this.s - (i - SHOULDER) * GAP; this.path.at(s, P[i]); this.tangent(s, T); side.crossVectors(UP, T).normalize(); this.wave(i, P[i], side); if (this.low > 0) { const g = this.floor(P[i].x, P[i].z) + Spine.STAND; if (P[i].y > g && P[i].y < g + 60) P[i].y = lerp(P[i].y, g, this.low * this.low); } }
    if (this.neck > 0) { const root = new THREE.Vector3().copy(P[SHOULDER]), m = this.tangent(this.s, new THREE.Vector3()); m.y += 0.55; m.normalize(); const head = new THREE.Vector3().copy(this.headP.p), d = head.clone().sub(root), L = d.length(), most = NECK_LEN * 0.965; if (L > most) head.copy(root).addScaledVector(d, most / L);
      const n = this.lookP.p.clone().sub(head).normalize(), arrive = n.clone().multiplyScalar(0.8).add(d.normalize().multiplyScalar(0.55)).normalize(); limb(root, m, head, arrive, NECK_LEN, SHOULDER, (i, v) => P[SHOULDER - i].lerp(v, this.neck)); }
    if (this.tail > 0) { const root = new THREE.Vector3().copy(P[TAIL]), m = P[TAIL].clone().sub(P[TAIL - 2]).normalize(); if (this.tail > 0.3) m.y += 0.3 * this.tail; const tip = new THREE.Vector3().copy(this.tailP.p), d = tip.clone().sub(root), L = d.length(), most = TAIL_LEN * 0.97; if (L > most) tip.copy(root).addScaledVector(d, most / L); const n = tip.clone().sub(root); n.y *= 0.4; n.y -= 1; n.normalize(); limb(root, m, tip, n, TAIL_LEN, NODES - 1 - TAIL, (i, v) => P[TAIL + i].lerp(v, this.tail)); }
    // Nothing sinks into the stone.
    for (let i = 0; i < NODES; i++) { const g = this.floor(P[i].x, P[i].z) + girth(i) * 0.86; if (P[i].y < g && P[i].y > g - 6) P[i].y = g; }
    // Frames, carried from the shoulder both ways so the back stays uppermost and never flips where the body climbs.
    const frame = (i: number, up: THREE.Vector3) => { T.copy(P[Math.max(0, i - 1)]).sub(P[Math.min(NODES - 1, i + 1)]).normalize(); const f = Math.abs(T.y); up.lerp(UP, 1 - smoothstep(0.55, 0.92, f)).addScaledVector(T, -up.dot(T)); if (up.lengthSq() < 1e-5) up.set(0, 0, 1); up.normalize(); facing(N.turn[i], T, up); };
    const up = this.up.set(0, 1, 0); for (let i = SHOULDER; i < NODES; i++) frame(i, up); up.set(0, 1, 0); for (let i = SHOULDER; i >= 0; i--) frame(i, up);
    N.head.copy(P[0]); const run = new THREE.Quaternion().copy(N.turn[0]), free = facing(new THREE.Quaternion(), Z.copy(this.lookP.p).sub(P[0]).clone()); N.look.slerpQuaternions(run, free, this.neck * 0.92); if (this.roll) N.look.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.roll)); N.jaw = dt ? damp(N.jaw, this.want.jaw, 11, dt) : this.want.jaw; this.legs(dt);
  }
  /** The joint a leg hangs from. */
  hip(i: number, o: THREE.Vector3, p: Pose = this.now) { const n = i < 2 ? SHOULDER : HIP, s = i % 2 ? -1 : 1; return o.set(s * girth(n) * 0.52, -0.22, 0).applyQuaternion(p.turn[n]).add(p.at[n]); }
  /** Where a foot would like to stand: beside the joint, a little ahead. */
  private footing(i: number, o: THREE.Vector3) { const n = i < 2 ? SHOULDER : HIP, s = i % 2 ? -1 : 1; o.set(s * (i < 2 ? 2.15 : 1.9), 0, i < 2 ? 1.5 : 0.5).applyQuaternion(this.now.turn[n]).add(this.now.at[n]); o.y = this.floor(o.x, o.z); return o; }
  private legs(dt: number) {
    const N = this.now, hang = new THREE.Vector3(), rest = new THREE.Vector3(); for (let i = 0; i < 4; i++) {
      const own = this.want.feet[i], S = this.step[i], n = i < 2 ? SHOULDER : HIP, s = i % 2 ? -1 : 1; if (own) { N.feet[i].lerp(own, dt ? 1 - Math.exp(-22 * dt) : 1); S.to.copy(N.feet[i]); S.t = 1; N.lift[i] = dt ? damp(N.lift[i], clamp((N.feet[i].y - this.floor(N.feet[i].x, N.feet[i].z)) / 0.8), 14, dt) : 0; continue; }
      this.footing(i, rest); const ground = rest.y > N.at[n].y - 4.2, air = Math.max(smoothstep(0.15, 0.6, this.fly), ground ? 0 : 1), pair = this.step[i ^ 1];
      if (S.t >= 1 && pair.t >= 0.6 && S.to.distanceTo(rest) > (this.v > 3 ? 1.5 : 1.0)) { S.from.copy(S.to); S.t = 0; }
      if (S.t < 1) { S.t = Math.min(1, S.t + dt * (2.6 + Math.abs(this.v) * 0.22)); S.to.lerp(A.copy(rest).addScaledVector(this.tangent(this.s, B), this.v * 0.12), 1 - Math.exp(-14 * dt)); S.to.y = rest.y; if (S.t >= 1 && air < 0.3) this.onStep?.(i, S.to); }
      const k = S.t * S.t * (3 - 2 * S.t), swing = Math.sin(this.t * 3.1 + i * 1.7) * 0.4; hang.set(s * 1.25, -1.9 + swing * 0.4, -1.5 + swing).applyQuaternion(N.turn[n]).add(N.at[n]); if (dt) { rest.lerpVectors(S.from, S.to, k); rest.y += Math.sin(k * Math.PI) * 0.9; if (S.t >= 1) rest.copy(S.to); } rest.lerp(hang, air); N.feet[i].lerp(rest, dt ? 1 - Math.exp(-20 * dt) : 1); N.lift[i] = Math.max(air, S.t < 1 ? Math.sin(k * Math.PI) * 0.8 : 0);
    }
  }
}
