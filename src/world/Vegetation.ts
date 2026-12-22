import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, dist2, type Rng } from '../core/math';
import { MeshKit, kitMaterial } from './MeshKit';
import type { WorldGen } from './WorldGen';
import type { Physics } from '../physics/Physics';
import { HALF } from '../data/locations';

const CELL = 64;
/** Paints a cluster of leaves or a needle spray into an alpha texture. */
function leafTexture(kind: 'leaf' | 'needle' | 'fern') {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!, r = mulberry32(kind === 'leaf' ? 5 : 9);
  const put = (px: number, py: number, a: number, l: number, w: number, v: number) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.4, -w, l, 0); x.quadraticCurveTo(l * 0.4, w, 0, 0); x.fill(); x.restore(); };
  if (kind === 'leaf') for (let i = 0; i < 125; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 96; put(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, a + (r() - 0.5) * 2.4, 26 + r() * 16, 9 + r() * 5, 150 + (i / 125) * 105); }
  else if (kind === 'needle') { for (let i = 0; i < 74; i++) { const t = i / 74, px = 12 + t * 226, s = 74 * Math.sin(Math.min(1, t * 1.6 + 0.12) * 1.57) * (1 - t * 0.72); for (const k of [-1, 1]) put(px, 128 + (r() - 0.5) * 6, k * (0.95 - t * 0.35) + (r() - 0.5) * 0.25, s * (0.85 + r() * 0.3), 5.4, 145 + r() * 110); } put(4, 128, 0, 240, 5, 110); }
  else for (let i = 0; i < 26; i++) { const t = i / 26, s = 58 * Math.sin((t * 0.85 + 0.15) * Math.PI) + 6; for (const k of [-1, 1]) put(14 + t * 226, 128, k * 1.05, s, 6.5, 160 + r() * 90); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
type Built = { trunk: THREE.BufferGeometry; leaf: THREE.BufferGeometry | null };
interface CardOpt { n: number; size: number; seed: number; blobs: [number, number, number, number][]; tint: number }
function cards(o: CardOpt) { // leaf cards scattered over blobs, lit with spherical normals for a soft, painted crown
  const r = mulberry32(o.seed), p: number[] = [], nn: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(), q = new THREE.Quaternion(), v = new THREE.Vector3(), vol = o.blobs.reduce((s, b) => s + b[3] ** 2, 0), ymin = Math.min(...o.blobs.map(b => b[1] - b[3])), ymax = Math.max(...o.blobs.map(b => b[1] + b[3]));
  for (const b of o.blobs) for (let i = 0, k = Math.max(3, Math.round((o.n * b[3] ** 2) / vol)); i < k; i++) {
    const u = 1 - 2 * ((i + 0.5) / k), a = i * 2.39996 + r(), s = Math.sqrt(1 - u * u), d = new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s), rad = b[3] * (0.72 + r() * 0.3), P = new THREE.Vector3(b[0], b[1], b[2]).addScaledVector(d, rad);
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize()); const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), r() * 6.28), S = o.size * (0.75 + r() * 0.5), base = p.length / 3;
    const hy = (P.y - ymin) / (ymax - ymin), ao = 0.68 + 0.45 * hy; c.setHex(o.tint).offsetHSL((r() - 0.5) * 0.035, 0, (r() - 0.5) * 0.05).multiplyScalar(ao);
    for (const [ux, uy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { v.set((ux - 0.5) * S, (uy - 0.5) * S, 0).applyQuaternion(roll).applyQuaternion(q).add(P); p.push(v.x, v.y, v.z); const N = v.clone().sub(new THREE.Vector3(b[0], b[1] - b[3] * 0.4, b[2])).normalize(); nn.push(N.x, N.y, N.z); uv.push(ux, uy); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
function pine(seed: number, H: number, rows: number, per: number, tint: number): THREE.BufferGeometry {
  const r = mulberry32(seed), p: number[] = [], nn: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  for (let i = 0; i < rows; i++) { const t = i / (rows - 1), y = H * (0.16 + t * 0.82), L = (1 - t) * H * 0.27 + 0.35, n = Math.max(4, Math.round(per * (1 - t * 0.5)));
    for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + i * 1.7 + r() * 0.4, len = L * (0.85 + r() * 0.3), w = len * 0.58, dr = 0.42 + r() * 0.16, dx = Math.cos(a), dz = Math.sin(a), b = p.length / 3; c.setHex(tint).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.04);
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const s = (v - 0.5) * 2 * w, X = dx * u * len - dz * s, Z = dz * u * len + dx * s, Y = y - u * len * dr - Math.abs(v - 0.5) * 0.1; p.push(X, Y, Z); const N = new THREE.Vector3(X, len * 0.75, Z).normalize(); nn.push(N.x, N.y, N.z); uv.push(u, v); const ao = (0.42 + 0.58 * u) * (0.62 + 0.45 * t); col.push(c.r * ao, c.g * ao, c.b * ao); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
function trunkOf(seed: number, H: number, r: number, color: number, branches: number): THREE.BufferGeometry {
  const k = new MeshKit(seed), R = k.rnd, bx = (R() - 0.5) * H * 0.12, bz = (R() - 0.5) * H * 0.12; k.limb([[0, -0.6, 0], [0, H * 0.12, 0], [bx, H * 0.55, bz], [bx * 0.6, H, bz * 1.3]], r * 1.25, r * 0.28, 7, color);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + R(); k.limb([[0, 0.5, 0], [Math.cos(a) * r * 1.3, 0.12, Math.sin(a) * r * 1.3], [Math.cos(a) * r * 2.6, -0.35, Math.sin(a) * r * 2.6]], r * 0.55, r * 0.12, 5, color); }
  for (let i = 0; i < branches; i++) { const a = i * 2.4 + R(), y = H * (0.42 + 0.4 * (i / Math.max(1, branches))), l = H * (0.3 - i * 0.02); k.limb([[bx * 0.7, y, bz * 0.7], [Math.cos(a) * l * 0.55, y + l * 0.32, Math.sin(a) * l * 0.55], [Math.cos(a) * l, y + l * 0.75, Math.sin(a) * l]], r * 0.42, r * 0.1, 5, color); }
  return k.build();
}
export type Mask = (x: number, z: number, r: number) => boolean;
interface Batch { mesh: THREE.InstancedMesh; cx: number; cz: number; near: boolean | null; max: number }

export class Vegetation {
  readonly group = new THREE.Group(); private batches: Batch[] = []; private leafMat: THREE.Material[] = []; near = 90;
  /** Distant versions of every leafy crown, light enough to draw from above. */ readonly canopies: THREE.InstancedMesh[] = [];
  readonly trees: { x: number; z: number; r: number }[] = [];
  private bark = kitMaterial();
  constructor(gen: WorldGen, phys: Physics, blocked: Mask) {
    const LT = leafTexture('leaf'), NT = leafTexture('needle'), FT = leafTexture('fern');
    const lm = this.leaf(LT, 1), nm = this.leaf(NT, 0.55), fm = this.leaf(FT, 0.8);
    const oakB: [number, number, number, number][] = [[0, 6.6, 0, 2.5], [1.9, 5.6, 0.7, 1.8], [-1.8, 5.9, -0.8, 1.9], [0.3, 5.5, -2, 1.7], [-0.5, 5.3, 1.9, 1.7], [0.4, 8.3, 0.2, 1.7]], oak2: typeof oakB = [[0, 5.2, 0, 2.2], [1.5, 4.4, -0.9, 1.6], [-1.4, 4.7, 0.9, 1.6], [0.2, 6.7, 0, 1.5]];
    const birchB: typeof oakB = [[0, 6, 0, 1.3], [0.4, 7.4, 0.2, 1.2], [-0.3, 8.8, 0, 0.9], [0.8, 5, -0.4, 1], [-0.7, 4.7, 0.5, 1]];
    const T: Record<string, { near: Built; far: Built; mat: THREE.Material; r: number }> = {
      oak: { near: { trunk: trunkOf(3, 6.2, 0.42, 0x5a4330, 5), leaf: cards({ n: 150, size: 2.5, seed: 4, blobs: oakB, tint: 0x6d8a34 }) }, far: { trunk: trunkOf(3, 5, 0.42, 0x5a4330, 0), leaf: cards({ n: 34, size: 4.4, seed: 4, blobs: oakB, tint: 0x647f31 }) }, mat: lm, r: 0.45 },
      ash: { near: { trunk: trunkOf(8, 5, 0.32, 0x65503c, 4), leaf: cards({ n: 110, size: 2.2, seed: 14, blobs: oak2, tint: 0x8c9438 }) }, far: { trunk: trunkOf(8, 4, 0.32, 0x65503c, 0), leaf: cards({ n: 26, size: 3.8, seed: 14, blobs: oak2, tint: 0x818a35 }) }, mat: lm, r: 0.35 },
      amber: { near: { trunk: trunkOf(21, 6, 0.26, 0xb8ae9c, 3), leaf: cards({ n: 100, size: 1.75, seed: 24, blobs: birchB, tint: 0xc98a2c }) }, far: { trunk: trunkOf(21, 5, 0.26, 0xb8ae9c, 0), leaf: cards({ n: 26, size: 2.9, seed: 24, blobs: birchB, tint: 0xba7f2a }) }, mat: lm, r: 0.28 },
      pine: { near: { trunk: trunkOf(31, 10.5, 0.34, 0x4c382a, 0), leaf: pine(32, 11.5, 13, 9, 0x4a6a3c) }, far: { trunk: trunkOf(31, 8, 0.34, 0x4c382a, 0), leaf: pine(32, 11.5, 7, 6, 0x456338) }, mat: nm, r: 0.36 },
      spruce: { near: { trunk: trunkOf(41, 7, 0.26, 0x4c382a, 0), leaf: pine(42, 8, 11, 8, 0x3d6150) }, far: { trunk: trunkOf(41, 5, 0.26, 0x4c382a, 0), leaf: pine(42, 8, 6, 6, 0x395b4b) }, mat: nm, r: 0.3 },
      dead: { near: { trunk: trunkOf(55, 6, 0.32, 0x4d4650, 8), leaf: null }, far: { trunk: trunkOf(55, 6, 0.32, 0x4d4650, 5), leaf: null }, mat: lm, r: 0.32 },
    };
    const bush = cards({ n: 26, size: 1.25, seed: 61, blobs: [[0, 0.55, 0, 0.62], [0.55, 0.4, 0.2, 0.45], [-0.45, 0.42, -0.25, 0.48]], tint: 0x66802f }), fern = this.fernGeo();
    const inst: Record<string, [THREE.BufferGeometry, THREE.Material, number, boolean]> = {}, lists: Record<string, Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>> = {};
    const put = (key: string, x: number, y: number, z: number, s: number, ry: number, tint = 1, sy = s, tilt = 0) => { const ck = `${Math.floor((x + HALF) / CELL)},${Math.floor((z + HALF) / CELL)}`, L = (lists[key] ??= new Map()); if (!L.has(ck)) L.set(ck, []); L.get(ck)!.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, ry, tilt * 0.6)), new THREE.Vector3(s, sy, s)), c: new THREE.Color(tint, tint * (0.97 + 0.03 * Math.sin(ry)), tint) }); };
    for (const k in T) { const t = T[k]; inst[k + ':t'] = [t.near.trunk, this.bark, 1, true]; inst[k + ':T'] = [t.far.trunk, this.bark, 2, false]; if (t.near.leaf) { inst[k + ':l'] = [t.near.leaf, t.mat, 1, true]; inst[k + ':L'] = [t.far.leaf!, t.mat, 2, false]; } }
    const rocks = [71, 72, 73].map((s, i) => new MeshKit(s).rock(0, 0, 0, 1, [0x86827c, 0x7a7672, 0x908a80][i], { moss: 0.6, sy: [0.8, 0.6, 1.1][i], detail: 2 }).build());
    rocks.forEach((g, i) => (inst['rock' + i] = [g, this.bark, 0, true])); inst.bush = [bush, lm, 3, false]; inst.fern = [fern, fm, 4, false];
    const r: Rng = mulberry32(gen.seed + 5), G4 = 4.6;
    for (let z = -HALF + 6; z < HALF - 6; z += G4) for (let x = -HALF + 6; x < HALF - 6; x += G4) {
      const px = x + (r() - 0.5) * G4 * 0.95, pz = z + (r() - 0.5) * G4 * 0.95, a = r(), b = r(), c = r(), d = r(), y = gen.height(px, pz), f = gen.forest(px, pz), sl = gen.slope(px, pz), s = gen.splatAt(px, pz), road = gen.roadDistance(px, pz);
      if (Math.max(Math.abs(px), Math.abs(pz)) > 306 && a < 0.6) continue;
      if (y < 0.9 || gen.water(px, pz) > y || blocked(px, pz, 2)) continue;
      const pTree = f * 0.62 + 0.012; if (a < pTree && sl < 0.95 && road > 4.2 && y < 78) {
        const high = y > 27 || pz < -90, k = s.blight > 0.45 ? (b < 0.62 ? 'dead' : 'spruce') : high ? (b < 0.6 ? 'pine' : 'spruce') : px > 110 && pz > -60 ? (b < 0.52 ? 'oak' : b < 0.72 ? 'pine' : b < 0.9 ? 'amber' : 'ash') : b < 0.4 ? 'oak' : b < 0.66 ? 'ash' : b < 0.82 ? 'amber' : 'pine';
        const sc = (0.8 + c * 0.55) * (px > 150 && pz > -40 && pz < 120 ? 1.22 : 1), ry = d * 6.28, tint = 0.82 + b * 0.34, ti = (c - 0.5) * 0.08; for (const m of ['t', 'T', 'l', 'L']) if (inst[`${k}:${m}`]) put(`${k}:${m}`, px, y - 0.1, pz, sc, ry, tint, sc * (0.92 + d * 0.2), ti);
        phys.cylinder(px, y + 2, pz, T[k].r * sc, 3); this.trees.push({ x: px, z: pz, r: T[k].r * sc });
      } else if (a > 0.985 - sl * 0.05 - s.blight * 0.02 && road > 3.4 && sl < 1.2) {
        const R = 0.45 + b * b * 2.1; put('rock' + ((c * 3) | 0), px, y - R * 0.15, pz, R, d * 6.28, 0.85 + c * 0.3, R * (0.8 + d * 0.5)); if (R > 0.7) phys.ball(px, y + R * 0.12, pz, R * 0.92);
      } else if (a < pTree + f * 0.2 + 0.02 && road > 2.8 && sl < 0.8 && s.blight < 0.5) put('bush', px, y - 0.08, pz, 0.7 + b * 0.8, d * 6.28, 0.8 + c * 0.4);
      else if (f > 0.35 && b < 0.42 && sl < 0.8 && road > 2.5 && s.blight < 0.6) for (let i = 0; i < 2; i++) { const fx = px + (i ? c * 2 : 0), fz = pz + (i ? d * 2 - 1 : 0); put('fern', fx, gen.height(fx, fz) - 0.03, fz, 0.6 + c * 0.6, (d + i) * 6.28, 0.8 + a * 0.4); }
    }
    for (const key in lists) for (const [ck, L] of lists[key]) {
      const [g, m, kind, sh] = inst[key], mesh = new THREE.InstancedMesh(g, m, L.length); L.forEach((e, i) => { mesh.setMatrixAt(i, e.m); mesh.setColorAt(i, e.c); }); mesh.computeBoundingSphere(); mesh.castShadow = sh; mesh.receiveShadow = kind !== 2; mesh.matrixAutoUpdate = false;
      const dm = (m as THREE.Material & { depth?: THREE.Material }).depth; if (dm) mesh.customDepthMaterial = dm; if (kind >= 3) mesh.layers.set(1); if (key.endsWith(':L')) this.canopies.push(mesh);
      const [i, j] = ck.split(',').map(Number); this.batches.push({ mesh, cx: (i + 0.5) * CELL - HALF, cz: (j + 0.5) * CELL - HALF, near: kind === 1 ? true : kind === 2 ? false : null, max: kind === 3 ? 130 : kind === 4 ? 75 : 1e9 }); this.group.add(mesh);
    }
  }
  /** Standalone tree meshes for landmarks. */
  hero(scale: number) { const B: [number, number, number, number][] = [[0, 8, 0, 3], [2.8, 7, 1, 2.3], [-2.8, 7.2, -1, 2.4], [0.4, 6.9, -3, 2.2], [-0.6, 6.7, 2.9, 2.2], [0.5, 10, 0, 2.1], [-2.4, 9, 1.8, 1.7]], g = new THREE.Group(), t = new THREE.Mesh(trunkOf(99, 7.4, 1.0, 0x5b4a38, 7), this.bark), l = new THREE.Mesh(cards({ n: 420, size: 2.1, seed: 98, blobs: B, tint: 0xa58a30 }), this.leafMat[0]); l.customDepthMaterial = (this.leafMat[0] as never as { depth: THREE.Material }).depth; for (const m of [t, l]) { m.castShadow = m.receiveShadow = true; g.add(m); } g.scale.setScalar(scale); return g; }
  private fernGeo() { const gs: THREE.BufferGeometry[] = []; for (let i = 0; i < 6; i++) { const g = new THREE.PlaneGeometry(1, 0.5, 3, 1); g.translate(0.5, 0, 0); g.rotateX(-Math.PI / 2); const p = g.attributes.position, n = g.attributes.normal; for (let k = 0; k < p.count; k++) { const u = p.getX(k); p.setY(k, 0.1 + Math.sin(u * 2.3) * 0.5); n.setXYZ(k, 0, 1, 0); } g.rotateY(i * 1.047 + (i % 2) * 0.2); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(p.count * 3).fill(0).map((_, k) => [0.16, 0.3, 0.09][k % 3]), 3)); gs.push(g); } return mergeGeometries(gs)!; }
  private leaf(map: THREE.Texture, sway: number) {
    const wind = (s: { vertexShader: string }) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${live('uTime')} uniform vec3 uWind;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 o=vec3(0.);\n #ifdef USE_INSTANCING\n o=instanceMatrix[3].xyz;\n #endif\n float hh=max(position.y,0.), ph=o.x*.13+o.z*.17; float g=.55+.45*sin(uTime*.7+ph); transformed.xz+=uWind.xy*uWind.z*(.0022*hh*hh*g*${sway.toFixed(2)}+.05*sin(uTime*2.3+position.x*2.+position.z*1.7+ph)); transformed.y+=.045*uWind.z*sin(uTime*3.1+position.x*3.+position.y*2.); }`); };
    const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.38 }) as THREE.MeshLambertMaterial & { depth: THREE.Material };
    m.onBeforeCompile = s => { wind(s); s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n { float nd=gl_FragCoord.z/gl_FragCoord.w; float dz=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); if(nd<5.2 && smoothstep(2.6,5.2,nd)<=dz) discard; }').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*(.13+.75*pow(max(dot(normalize(vFogRay),uSunDir),0.),3.));'); };
    m.customProgramCacheKey = () => 'leaf' + sway;
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.38, side: THREE.DoubleSide }); d.onBeforeCompile = s => { s.uniforms.uTime = (this.wu.t); s.uniforms.uWind = this.wu.w; wind(s); }; d.customProgramCacheKey = () => 'leafd' + sway; m.depth = d; this.leafMat.push(m); return m;
  }
  private wu = { t: { value: WU.t }, w: { value: WU.w } };
  update(cam: THREE.Vector3) { for (const b of this.batches) { const d = dist2(cam.x, cam.z, b.cx, b.cz); b.mesh.visible = b.near === null ? d < b.max : b.near ? d < this.near + CELL * 0.5 : d >= this.near + CELL * 0.5; } }
}
import { G, live } from '../rendering/Uniforms';
const WU = { t: G.time, w: G.wind };
