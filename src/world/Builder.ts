import * as THREE from 'three';
import type { AssetManager } from '../core/AssetManager';
import type { Physics } from '../physics/Physics';
import { MeshKit, kitMaterial } from './MeshKit';

export interface LightSpec { x: number; y: number; z: number; color: number; power: number; range: number; night?: boolean; flicker?: boolean; fire?: boolean; phase: number; /** Moves, so its place is read every frame. */ live?: boolean }
export interface Interactable { id: string; /** `use` shows `label` and runs `use`; the others are known to Interactions. */ kind: string; x: number; y: number; z: number; r: number; label?: () => string | null; use?: () => void; obj?: THREE.Object3D; data?: string; hidden?: boolean; /** Called when a blade or an art passes through it. */ struck?: (heavy: boolean) => void }
export interface Door { id: string; pivot: THREE.Object3D; open: number; target: number; col: ReturnType<Physics['box']> | null; mk: () => ReturnType<Physics['box']> }

/** Merges geometries like mergeGeometries, but pauses every few thousand vertices and keeps the index when only some have one. */
function* join(gs: THREE.BufferGeometry[]): Generator<void, THREE.BufferGeometry> {
  const names = Object.keys(gs[0].attributes); if (gs.length === 1) return gs[0].clone(); type A = THREE.BufferAttribute & Partial<THREE.InterleavedBufferAttribute>; const raw = (a: A) => a.data?.array ?? a.array;
  const out = new THREE.BufferGeometry(); let n = 0, m = 0, w = 0; for (const g of gs) { const c = g.attributes.position.count; n += c; m += g.index?.count ?? c; }
  for (const name of names) {
    const a0 = gs[0].attributes[name] as A, S = a0.itemSize, arr = new (raw(a0).constructor as Float32ArrayConstructor)(n * S); let o = 0;
    for (const g of gs) {
      const a = g.attributes[name] as A | undefined; if (!a || a.itemSize !== S || raw(a).constructor !== raw(a0).constructor) throw new Error(`cannot merge ${name}`);
      if (a.data) { const q = a.data.array, d = a.data.stride; for (let i = 0, j = a.offset!; i < a.count; i++, j += d) { for (let k = 0; k < S; k++) arr[o++] = q[j + k]; if (++w > 12000) { w = 0; yield; } } } else { arr.set(a.array, o); o += a.count * S; w += a.count >> 3; if (w > 12000) { w = 0; yield; } }
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized));
  }
  if (gs.some(g => g.index)) {
    const ix = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); let o = 0, v = 0;
    for (const g of gs) { const q = g.index?.array, c = q?.length ?? g.attributes.position.count; for (let i = 0; i < c; i++) { ix[o++] = v + (q ? q[i] : i); if (++w > 60000) { w = 0; yield; } } v += g.attributes.position.count; }
    out.setIndex(new THREE.BufferAttribute(ix, 1));
  }
  return out;
}
/** Accumulates static scenery with colliders and merges it into one mesh per material per map cell. */
export class Builder {
  private buckets = new Map<string, { mat: THREE.Material; gs: THREE.BufferGeometry[]; lit: boolean }>();
  readonly kitMat = kitMaterial(); readonly glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }); readonly windowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  readonly group = new THREE.Group(); readonly lights: LightSpec[] = []; readonly things: Interactable[] = []; readonly doors: Door[] = []; readonly dynamic = new THREE.Group(); readonly zonesClear: [number, number, number][] = []; readonly solids: THREE.Mesh[] = []; readonly floors: [number, number, number, number, number][] = [];
  constructor(readonly assets: AssetManager, readonly phys: Physics, readonly ground: (x: number, z: number) => number, private cell = 56) {}
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4) { const g = geo.clone().applyMatrix4(m), e = m.elements, k = `${mat.uuid}|${Math.floor(e[12] / this.cell)}|${Math.floor(e[14] / this.cell)}`; if (!this.buckets.has(k)) this.buckets.set(k, { mat, gs: [], lit: mat !== this.glowMat && mat !== this.windowMat }); this.buckets.get(k)!.gs.push(g); }
  private mtx(x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)); }
  kit(k: MeshKit, x = 0, y = 0, z = 0, ry = 0, mat: THREE.Material = this.kitMat, s = 1) { if (!k.empty) this.add(k.build(), mat, this.mtx(x, y, z, ry, s)); }
  prop(name: string, x: number, y: number, z: number, ry = 0, s = 1, solid = false, rx = 0, rz = 0) {
    const p = this.assets.prop(name); this.add(p.geo, p.mat, this.mtx(x, y, z, ry, s, rx, rz));
    if (solid) { const c = p.box.getCenter(new THREE.Vector3()).multiplyScalar(s), h = p.box.getSize(new THREE.Vector3()).multiplyScalar(s / 2), cs = Math.cos(ry), sn = Math.sin(ry); this.phys.box(x + c.x * cs + c.z * sn, y + c.y, z - c.x * sn + c.z * cs, h.x * 0.94, h.y, h.z * 0.94, ry); }
  }
  /** Prop resting on the ground. */
  gprop(name: string, x: number, z: number, ry = 0, s = 1, solid = false) { this.prop(name, x, this.ground(x, z) - 0.02, z, ry, s, solid); }
  light(x: number, y: number, z: number, color = 0xffa050, power = 14, range = 13, o: Partial<LightSpec> = {}) { this.lights.push({ x, y, z, color, power, range, phase: this.lights.length * 1.7, flicker: true, ...o }); }
  campfire(x: number, z: number, y = this.ground(x, z)) { const k = new MeshKit((x * 7 + z) | 0); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; k.rock(Math.cos(a) * 0.72, 0.05, Math.sin(a) * 0.72, 0.2, 0x7c766e, { detail: 1 }); } for (let i = 0; i < 5; i++) { const a = i * 1.257; k.cyl(Math.cos(a) * 0.42, 0.08, Math.sin(a) * 0.42, 0.075, 0.06, 0.95, 5, 0x3e2a1c, { rz: Math.cos(a) * 0.95, rx: -Math.sin(a) * 0.95 }); } this.kit(k, x, y, z); this.light(x, y + 1.1, z, 0xff8a3a, 26, 17, { fire: true }); this.phys.cylinder(x, y + 0.2, z, 0.6, 0.3); }
  torch(x: number, y: number, z: number, ry = 0) { this.prop('torch_mounted', x, y, z, ry); this.light(x + Math.sin(ry) * 0.38, y + 0.85, z + Math.cos(ry) * 0.38, 0xff9448, 15, 13, { fire: true }); }
  lampPost(x: number, z: number, ry = 0) { const y = this.ground(x, z); this.prop('post_lantern', x, y, z, ry, 1); this.phys.cylinder(x, y + 1.5, z, 0.2, 1.5); this.light(x + Math.sin(ry) * 1.05, y + 2.35, z + Math.cos(ry) * 1.05, 0xffb765, 26, 16, { night: true }); const k = new MeshKit(1); k.box(0, 0, 0, 0.2, 0.3, 0.2, 0xffb050); this.kit(k, x + Math.sin(ry) * 1.05, y + 2.0, z + Math.cos(ry) * 1.05, ry, this.windowMat); }
  /** Framed text on the face of an existing wall or post. No extra collision. */
  plaque(id: string, x: number, z: number, ry = 0) {
    const k = new MeshKit(705), ink = new MeshKit(706);
    k.box(0, 0, 0, 1.08, 0.89, 0.12, 0x573c32);
    k.box(0, 0.055, 0.058, 0.97, 0.78, 0.033, 0x927252);
    ink.box(0, 0.108, 0.082, 0.84, 0.68, 0.024, 0xc8b68b);
    for (let i = 0; i < 5; i++) {
      const width = [0.45, 0.65, 0.58, 0.62, 0.34][i];
      k.box(width * 0.5 - 0.33, 0.65 - i * 0.096, 0.1, width, 0.022, 0.012, 0x513b2c);
    }
    k.cyl(0.27, 0.17, 0.105, 0.076, 0.076, 0.035, 8, 0xa32e32, { rx: Math.PI / 2 });
    this.kit(k,x,0.9,z,ry);
    this.kit(ink,x,0.9,z,ry,this.glowMat);
    this.thing('read',id,x,1.34,z,2.25);
  }
  thing(kind: string, id: string, x: number, y: number, z: number, r = 1.8, o: Partial<Interactable> = {}) { const t = { id, kind, x, y, z, r, ...o }; this.things.push(t); return t; }
  chest(id: string, x: number, z: number, ry = 0, gold = false, y = this.ground(x, z)) { const m = this.assets.clone(gold ? 'chest_gold' : 'chest'); m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(0.85); this.dynamic.add(m); this.phys.box(x, y + 0.5, z, 0.7, 0.55, 0.55, ry); this.thing('chest', id, x, y + 0.6, z, 1.9, { obj: m }); }
  /** A gatherable plant or ore node. */
  harvest(item: string, id: string, x: number, z: number, obj: THREE.Object3D, y = this.ground(x, z)) { obj.position.set(x, y, z); this.dynamic.add(obj); this.thing('harvest', id, x, y + 0.5, z, 1.7, { obj, data: item }); }
  pickup(item: string, id: string, x: number, y: number, z: number, obj: THREE.Object3D, hidden = false) { obj.position.set(x, y, z); this.dynamic.add(obj); this.thing('pickup', id, x, y, z, 1.8, { obj, data: item, hidden }); }
  /** Local-space collider for a building placed at (x,y,z,ry). */
  lbox(x: number, y: number, z: number, ry: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, rz = 0) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), c = new THREE.Vector3(cx, cy, cz).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); return this.phys.boxQ(x + c.x, y + c.y, z + c.z, hx, hy, hz, q);
  }
  build() { for (const _ of this.assemble()) void _; return this.group; }
  /** The same in slices, one merged mesh at a time. */
  *assemble(): Generator<void, void> {
    for (const { mat, gs, lit } of this.buckets.values()) { const g = yield* join(gs); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = lit; m.matrixAutoUpdate = false; this.group.add(m); this.solids.push(m); gs.forEach(q => q.dispose()); yield; }
    this.buckets.clear(); this.group.add(this.dynamic);
  }
}
/** Cheap pool of real point lights reassigned to whichever light sources are nearest. */
export class LightPool {
  readonly group = new THREE.Group(); private pool: { l: THREE.PointLight; cur: LightSpec | null; k: number }[] = [];
  setCount(n: number) { this.pool.forEach(p => this.group.remove(p.l)); this.pool = Array.from({ length: n }, () => { const l = new THREE.PointLight(0xffffff, 0, 12, 1.7); this.group.add(l); return { l, cur: null, k: 0 }; }); }
  update(specs: LightSpec[], p: THREE.Vector3, night: number, t: number, dt: number) {
    const want = specs.filter(s => Math.abs(s.x - p.x) < 45 && Math.abs(s.z - p.z) < 45 && (!s.night || night > 0.05)).map(s => ({ s, d: (s.x - p.x) ** 2 + (s.z - p.z) ** 2 + (s.y - p.y) ** 2 })).sort((a, b) => a.d - b.d).slice(0, this.pool.length).map(x => x.s);
    for (const q of this.pool) { const keep = q.cur && want.includes(q.cur); q.k = Math.max(0, Math.min(1, q.k + (keep ? dt : -dt) * 4)); if (!keep && q.k <= 0) { const n = want.find(s => !this.pool.some(o => o.cur === s)); q.cur = n ?? null; if (n) { q.l.position.set(n.x, n.y, n.z); q.l.color.setHex(n.color); q.l.distance = n.range; } } const s = q.cur; if (s?.live) { q.l.position.set(s.x, s.y, s.z); q.l.color.setHex(s.color); } q.l.intensity = s ? s.power * q.k * (s.night ? night : 1) * (s.flicker ? 0.86 + 0.14 * Math.sin(t * 11 + s.phase) * Math.sin(t * 7.3 + s.phase * 2) : 1) : 0; }
  }
}
