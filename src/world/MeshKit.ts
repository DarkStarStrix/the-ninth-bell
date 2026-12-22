import * as THREE from 'three';
import { Noise, mulberry32, type Rng } from '../core/math';
import { NOISE_GLSL } from '../rendering/Uniforms';

/** Builds hand-shaped, vertex-coloured geometry: buildings, ruins, rocks, trunks. */
export class MeshKit {
  private p: number[] = []; private c: number[] = []; private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = []; private col = new THREE.Color(); private v = new THREE.Vector3();
  readonly rnd: Rng; private noise: Noise;
  constructor(seed = 1) { this.rnd = mulberry32(seed); this.noise = new Noise(seed); }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); return this; }
  pop() { this.m = this.stack.pop()!; return this; }
  private tri(a: number[], b: number[], c: number[], col: THREE.Color) { for (const q of [a, b, c]) { this.v.set(q[0], q[1], q[2]).applyMatrix4(this.m); this.p.push(this.v.x, this.v.y, this.v.z); this.c.push(col.r, col.g, col.b); } }
  quad(a: number[], b: number[], c: number[], d: number[], color: number, vary = 0.08) { const k = this.shade(color, vary); this.tri(a, b, c, k); this.tri(a, c, d, k); }
  private shade(color: number, vary: number) { return this.col.setHex(color).multiplyScalar(1 + (this.rnd() - 0.5) * 2 * vary); }
  /** Box centred on x,z with its base at y. taper shrinks the top; jit offsets corners for a hand-cut look. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: { ry?: number; rx?: number; rz?: number; taper?: number; jit?: number; vary?: number } = {}) {
    this.push(x, y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0); const t = 1 - (o.taper ?? 0), j = o.jit ?? 0, r = () => (this.rnd() - 0.5) * 2 * j, hw = w / 2, hd = d / 2;
    const P = [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [-hw * t, h, -hd * t], [hw * t, h, -hd * t], [hw * t, h, hd * t], [-hw * t, h, hd * t]].map(q => q.map(v => v + r()));
    const s = this.rnd() * 0; for (const [a, b, c, e, l] of [[3, 2, 6, 7, 1], [1, 0, 4, 5, 1], [2, 1, 5, 6, 1], [0, 3, 7, 4, 1], [7, 6, 5, 4, 1], [0, 1, 2, 3, 1]]) this.quad(P[a], P[b], P[c], P[e], color, (o.vary ?? 0.07) * l + s);
    return this.pop();
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, color: number, o: { rx?: number; rz?: number; ry?: number; cap?: boolean; vary?: number; jit?: number } = {}) {
    this.push(x, y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0); const A: number[][] = [], B: number[][] = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, j = 1 + (this.rnd() - 0.5) * (o.jit ?? 0); A.push([Math.cos(a) * r0 * j, 0, Math.sin(a) * r0 * j]); B.push([Math.cos(a) * r1 * j, h, Math.sin(a) * r1 * j]); }
    for (let i = 0; i < seg; i++) { const k = (i + 1) % seg; if (r1 > 0.001) this.quad(A[k], A[i], B[i], B[k], color, o.vary ?? 0.05); else this.tri(A[k], A[i], B[i], this.shade(color, o.vary ?? 0.05)); if (o.cap !== false) { const c = this.shade(color, 0.03); if (r1 > 0.001) this.tri(B[k], B[i], [0, h, 0], c); this.tri(A[i], A[k], [0, 0, 0], c); } }
    return this.pop();
  }
  /** Surface of revolution from [radius, height] pairs. Used for the bells. */
  lathe(x: number, y: number, z: number, prof: [number, number][], seg: number, color: number, vary = 0.04) {
    this.push(x, y, z); for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, P = (q: [number, number], t: number) => [Math.cos(t) * q[0], q[1], Math.sin(t) * q[0]]; for (let j = 0; j < prof.length - 1; j++) this.quad(P(prof[j], b), P(prof[j], a), P(prof[j + 1], a), P(prof[j + 1], b), color, vary); } return this.pop();
  }
  /** Faceted boulder: displaced icosphere, flattened at the base. */
  rock(x: number, y: number, z: number, r: number, color: number, o: { sy?: number; sx?: number; sz?: number; ry?: number; rough?: number; detail?: number; moss?: number } = {}) {
    this.push(x, y, z, o.ry ?? this.rnd() * 6); const g = new THREE.IcosahedronGeometry(1, o.detail ?? 2), a = g.attributes.position, off = this.rnd() * 90, ro = o.rough ?? 0.38, P: number[][] = [];
    for (let i = 0; i < a.count; i++) { const vx = a.getX(i), vy = a.getY(i), vz = a.getZ(i), f = 1 + this.noise.fbm(vx * 1.3 + off + vy, vz * 1.3 - off + vy * 0.7, 3) * ro * 1.6, q = Math.round(f * 7) / 7; const k = f * 0.5 + q * 0.5; P.push([vx * k * r * (o.sx ?? 1), Math.max(-0.35, vy * k) * r * (o.sy ?? 0.75), vz * k * r * (o.sz ?? 1)]); }
    for (let i = 0; i < P.length; i += 3) { const [A, B, C] = [P[i], P[i + 1], P[i + 2]], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, up = ny / (Math.hypot(nx, ny, nz) || 1);
      const col = this.shade(color, 0.09); if (o.moss && up > 0.55) col.lerp(new THREE.Color(0x5d6b2c), o.moss * (0.5 + this.rnd() * 0.5)); this.tri(A, B, C, col); }
    g.dispose(); return this.pop();
  }
  /** Curved tapering tube through points; used for trunks, branches and roots. */
  limb(pts: [number, number, number][], r0: number, r1: number, seg: number, color: number) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = Math.max(3, pts.length * 2), fr = curve.computeFrenetFrames(n), rings: number[][][] = [];
    for (let i = 0; i <= n; i++) { const c = curve.getPoint(i / n), r = r0 + (r1 - r0) * Math.pow(i / n, 0.75), ring: number[][] = []; for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2, nx = Math.cos(a) * r, ny = Math.sin(a) * r, N = fr.normals[i], B = fr.binormals[i]; ring.push([c.x + N.x * nx + B.x * ny, c.y + N.y * nx + B.y * ny, c.z + N.z * nx + B.z * ny]); } rings.push(ring); }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; this.quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j], color, 0.09); }
    return this;
  }
  /** Pitched roof laid with overlapping rows of shingles. Ridge runs along z. */
  roof(w: number, d: number, h: number, y: number, color: number, over = 0.45) {
    const sl = Math.hypot(w / 2 + over, h * (1 + over / (w / 2))), ang = Math.atan2(h, w / 2), rows = Math.ceil(sl / 0.42), cols = Math.ceil((d + over * 2) / 0.5);
    for (const s of [-1, 1]) { this.push(0, y + h, 0, s > 0 ? 0 : Math.PI, 0, 0); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const t = (r + 0.5) * (sl / rows), cw = (d + over * 2) / cols, zz = -d / 2 - over + (c + 0.5 + (r % 2) * 0.25 - 0.12) * cw; this.box(Math.cos(ang) * t, -Math.sin(ang) * t, zz, sl / rows + 0.14, 0.09 + this.rnd() * 0.03, cw * 0.97, color, { rz: -ang + 0.09, vary: 0.2 }); } this.pop(); }
    this.box(0, y + h - 0.02, 0, 0.3, 0.2, d + over * 2 + 0.1, 0x4a3524);
    return this;
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
  /** The same shape as separate geometries, one per square of the map, each placed at the centre of its square. For kits as large as a dungeon: they build in slices and can be culled. */
  *parts(cell: number): Generator<void, { g: THREE.BufferGeometry; x: number; z: number }[]> {
    const by = new Map<string, { x: number; z: number; t: number[] }>(), { p, c } = this, out: { g: THREE.BufferGeometry; x: number; z: number }[] = [];
    for (let i = 0; i < p.length; i += 9) { if (i % 90000 === 0) yield; const X = Math.floor(p[i] / cell), Z = Math.floor(p[i + 2] / cell), k = X + '|' + Z; let q = by.get(k); if (!q) by.set(k, (q = { x: (X + 0.5) * cell, z: (Z + 0.5) * cell, t: [] })); q.t.push(i); }
    for (const { x, z, t } of by.values()) {
      const P = new Float32Array(t.length * 9), C = new Float32Array(t.length * 9); let o = 0; for (const i of t) for (let j = 0; j < 9; j++, o++) { P[o] = p[i + j] - (j % 3 === 0 ? x : j % 3 === 2 ? z : 0); C[o] = c[i + j]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); yield; g.computeVertexNormals(); out.push({ g, x, z }); yield;
    }
    return out;
  }
  get empty() { return !this.p.length; }
}
/** Painterly vertex-colour material: world-space noise adds brush-like variation and grime near the ground. */
export function kitMaterial(o: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, ...o });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\n { vec4 q=vec4(transformed,1.);\n #ifdef USE_INSTANCING\n q=instanceMatrix*q;\n #endif\n vWP=(modelMatrix*q).xyz; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWP; ${NOISE_GLSL}`).replace('#include <color_fragment>', '#include <color_fragment>\n { vec2 a=vec2(vWP.x+vWP.z*.8,vWP.y); float n=vnoise(a*vec2(1.6,4.5))*.5+vnoise(a*vec2(7.,13.))*.3+vnoise(vWP.xz*2.1)*.3; diffuseColor.rgb*=.74+n*.48; }');
  };
  m.customProgramCacheKey = () => 'kit'; return m;
}
