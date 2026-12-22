import * as THREE from 'three';
import { clamp, lerp } from '../../core/math';
import { GAP, NODES } from './spine';

export type V3 = [number, number, number]; export type Tint = (x: number, y: number, z: number, k: number) => THREE.Color;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z); const col = (h: number) => new THREE.Color(h), tmp = new THREE.Color();
export const GOLD = col(0xf2b23a), DEEP = col(0xa8590f), RED = col(0x8e1a10), PALE = col(0xffe6a8), IVORY = col(0xf3e3c0), HORN = col(0x6b3a18), GUM = col(0x5a0f12), FLESH = col(0xa8302a);
export const mix = (a: THREE.Color, b: THREE.Color, k: number) => tmp.copy(a).lerp(b, clamp(k)); export const flat = (c: THREE.Color): Tint => () => tmp.copy(c);

const solid = (pos: number[], uv: number[], c: number[], idx: number[]) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); G.setIndex(idx); G.computeVertexNormals(); return G; };
/** Makes the first and last vertex of every ring share a normal, so the join does not show. */
const heal = (G: THREE.BufferGeometry, rings: number, around: number) => { const N = G.attributes.normal, n = V(); for (let i = 0; i < rings; i++) { const a = i * (around + 1), b = a + around; n.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); } return G; };
/** One cross-section: place along z, half width, top, bottom, squareness (2 is round). */
export type Sec = [z: number, w: number, top: number, bot: number, sq?: number];
/** A closed skin over cross-sections, smoothed between them. */
export function loft(secs: Sec[], around: number, along: number, tint: Tint, o: { uv?: [number, number]; bend?: (v: THREE.Vector3, k: number) => void } = {}) {
  const pos: number[] = [], uv: number[] = [], c: number[] = [], idx: number[] = [], n = secs.length - 1, q = V(), cat = (a: number, b: number, d: number, e: number, t: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  for (let i = 0; i <= along; i++) {
    const f = (i / along) * n, j = Math.min(n - 1, Math.floor(f)), t = f - j, S = (k: number) => cat((secs[j - 1] ?? secs[j])[k] ?? 2, secs[j][k] ?? 2, secs[j + 1][k] ?? 2, (secs[j + 2] ?? secs[j + 1])[k] ?? 2, t), z = S(0), w = Math.max(0.001, S(1)), top = S(2), bot = S(3), sq = S(4), mid = (top + bot) / 2, h = (top - bot) / 2, k = i / along;
    for (let a = 0; a <= around; a++) { const g = (a / around) * Math.PI * 2 + Math.PI / 2, C = Math.cos(g), s = Math.sin(g); q.set(Math.sign(C) * Math.abs(C) ** (2 / sq) * w, mid + Math.sign(s) * Math.abs(s) ** (2 / sq) * h, z); const T = tint(q.x, q.y, q.z, k); c.push(T.r, T.g, T.b); o.bend?.(q, k); pos.push(q.x, q.y, q.z); uv.push((a / around) * (o.uv?.[0] ?? 1), k * (o.uv?.[1] ?? 1)); if (i && a) { const b = i * (around + 1) + a; idx.push(b - around - 2, b - around - 1, b, b - around - 2, b, b - 1); } }
  }
  for (const [r, back] of [[0, true], [along, false]] as const) { const at = r * (around + 1), m = V(); for (let a = 0; a < around; a++) m.add(q.fromArray(pos, (at + a) * 3)); m.divideScalar(around); const k = pos.length / 3; pos.push(m.x, m.y, m.z); uv.push(0.5, 0); c.push(c[at * 3], c[at * 3 + 1], c[at * 3 + 2]); for (let a = 0; a < around; a++) idx.push(...(back ? [k, at + a + 1, at + a] : [k, at + a, at + a + 1])); }
  return heal(solid(pos, uv, c, idx), along + 1, around);
}
/** A round tapering limb through points. */
export function tube(pts: V3[], r: (k: number) => number, tint: Tint, seg = 7, along = pts.length * 4) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p))), pos: number[] = [], uv: number[] = [], c: number[] = [], idx: number[] = [], t = V(), p = V(), up = V(0, 1, 0), x = V(); cv.getTangent(0, t); if (Math.abs(t.y) > 0.9) up.set(0, 0, 1);
  for (let i = 0; i <= along; i++) { const k = i / along; cv.getPoint(k, p); cv.getTangent(k, t); up.addScaledVector(t, -up.dot(t)).normalize(); x.crossVectors(up, t); const R = r(k), T = tint(p.x, p.y, p.z, k); for (let a = 0; a <= seg; a++) { const g = (a / seg) * Math.PI * 2, C = Math.cos(g) * R, s = Math.sin(g) * R; pos.push(p.x + x.x * C + up.x * s, p.y + x.y * C + up.y * s, p.z + x.z * C + up.z * s); uv.push(a / seg, k); c.push(T.r, T.g, T.b); if (i && a) { const b = i * (seg + 1) + a; idx.push(b - seg - 2, b - seg - 1, b, b - seg - 2, b, b - 1); } } }
  return heal(solid(pos, uv, c, idx), along + 1, seg);
}
export const move = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1)));
/** The piece and its twin on the other side, still facing outwards. */
export const both = (g: THREE.BufferGeometry) => { const m = g.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)), i = m.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } return [g, m]; };
export const paint = (g: THREE.BufferGeometry, c: THREE.Color) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

/** Collects flame-shaped locks of hair and fins. `aSway` runs from 0 at the root to 1 at the tip and drives both the wind and the glow. */
export class Locks {
  private p: number[] = []; private c: number[] = []; private s: number[] = []; private i: number[] = [];
  add(base: THREE.Vector3, dir: THREE.Vector3, bend: THREE.Vector3, len: number, wide: number, phase: number, a: THREE.Color, b: THREE.Color, thick = 0.26, S = 7) {
    const o = this.p.length / 3, t = V(), side = V().crossVectors(dir, bend).normalize(), q = V(), n = V();
    for (let i = 0; i <= S; i++) { const k = i / S; q.copy(base).addScaledVector(dir, len * k).addScaledVector(bend, len * k * k); t.copy(dir).addScaledVector(bend, 2 * k).normalize(); n.crossVectors(side, t); const w = wide * lerp(0.48, 2.2, k) * (1 - k) ** 0.8 + 0.004, C = mix(a, b, k ** 1.5); for (const [u, v] of [[1, 0], [0, thick], [-1, 0], [0, -thick]]) { this.p.push(q.x + (side.x * u + n.x * v) * w, q.y + (side.y * u + n.y * v) * w, q.z + (side.z * u + n.z * v) * w); this.c.push(C.r, C.g, C.b); this.s.push(k, phase); } if (i) for (let j = 0; j < 4; j++) { const e = o + i * 4 + j, f = o + i * 4 + ((j + 1) % 4); this.i.push(e - 4, f, f - 4, e - 4, e, f); } }
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 2)); g.setIndex(this.i); g.computeVertexNormals(); return g; }
}
/** Binds a straight body to its nodes. Node n lies at z = -n * GAP. */
export function bind(g: THREE.BufferGeometry) { const p = g.attributes.position, si: number[] = [], sw: number[] = []; for (let i = 0; i < p.count; i++) { const f = clamp(-p.getZ(i) / GAP, 0, NODES - 1), a = Math.min(NODES - 2, Math.floor(f)), k = f - a; si.push(a, a + 1, 0, 0); sw.push(1 - k, k, 0, 0); } g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); return g; }
