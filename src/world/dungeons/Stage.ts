import * as THREE from 'three';
import { MeshKit, kitMaterial } from '../MeshKit';
import { Noise, clamp } from '../../core/math';
import type { LightSpec } from '../Builder';
import type { Game } from '../../core/Game';
import { bake, withBake, type Baked, type Lamp } from './Bake';
import { Field, type Plan, type Seg } from './Field';
import type { Built, Parts, Spawn } from './types';

export type Face = 'wall' | 'roof' | 'floor' | 'cliff';
export interface Skin {
  /** Colour of a face at a point; `n` is slow noise from -1 to 1. */ paint(f: Face, x: number, y: number, z: number, n: number): number;
  /** How far the rock wanders from its true line, always away from the player. 0 for dressed stone. */ rough: number;
  /** Height of one course. */ course: number;
  /** Depth at which drops stop being drawn. */ deep?: number;
}
const CHUNK = 26;
/** Turns a floor plan into a place: ground, walls, roof, colliders, props and baked light. Everything given to it is in the dungeon's own coordinates. */
export class Stage {
  readonly f: Field; readonly b; readonly ox: number; readonly out: Built; readonly spawns: Spawn[] = []; readonly mat = withBake(kitMaterial(), 'kit');
  private queue: Baked[] = []; private fills: Lamp[] = []; private kits = new Map<string, MeshKit>(); private glows = new Map<string, MeshKit>(); private props = new Map<THREE.Material, THREE.Material>(); private noise = new Noise(77); private first: number; private air!: Uint8Array; private after: (() => void)[] = [];
  constructor(readonly p: Parts, plan: Plan, readonly skin: Skin) {
    this.f = new Field(plan); this.b = p.b; this.ox = p.def.ox; this.first = p.b.lights.length; const f = this.f, [x0, z0, x1, z1] = f.box, ox = this.ox; let map: HTMLCanvasElement | null = null;
    this.out = { def: p.def, id: p.def.id, ox, oz: 0, b: p.b, entry: [ox, 0, Math.PI], spawns: this.spawns, boss: [ox, 0], parts: {}, cols: {}, area: [ox + x0, z0, x1 - x0, z1 - z0], solid: (x, z) => f.blocked(x - ox, z), floor: (x, z) => f.floor(x - ox, z), roof: (x, z) => f.roof(x - ox, z),
      plan: c => {
        if (!map) {
          const { width, height, pixels } = this.chart!;
          map = document.createElement('canvas');
          map.width = width; map.height = height;
          const q = map.getContext('2d')!, data = q.createImageData(width, height);
          data.data.set(pixels);
          q.putImageData(data, 0, 0);
          this.chart = undefined;
        }
        c.imageSmoothingEnabled = true;
        c.drawImage(map, ox + x0, z0, x1 - x0, z1 - z0);
      }
    };
  }
  private chart?: { width: number; height: number; pixels: Uint8ClampedArray };
  /** Sample the same half-metre cells in the build budget, before the first HUD frame. */
  private *prepareChart() {
    const f = this.f, [x0, z0, x1, z1] = f.box;
    const width = (x1 - x0) * 2, height = (z1 - z0) * 2;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let j = 0; j < height; j++) {
      const z = z0 + (j + 0.5) / 2;
      for (let i = 0; i < width; i++) {
        const x = x0 + (i + 0.5) / 2, e = f.edge(x, z), k = 4 * (j * width + i);
        if (e <= -0.7) {
          const l = clamp(0.75 + f.level(x, z) * 0.028, 0.42, 1);
          pixels[k] = (118 * l) | 0;
          pixels[k + 1] = (108 * l) | 0;
          pixels[k + 2] = (126 * l) | 0;
        } else if (e < 0) {
          pixels[k] = 169; pixels[k + 1] = 156; pixels[k + 2] = 176;
        } else if (f.pit(x, z) < 0) {
          pixels[k] = 12; pixels[k + 1] = 10; pixels[k + 2] = 18;
        } else continue;
        pixels[k + 3] = 255;
      }
      yield;
    }
    this.chart = { width, height, pixels };
  }
  /** Geometry near (x, z), lit by the bake. Coordinates stay the dungeon's own. */
  kit(x: number, z: number) { return this.chunk(this.kits, x, z, 900); }
  /** Geometry that glows by itself. */
  glow(x: number, z: number) { return this.chunk(this.glows, x, z, 1700); }
  private chunk(m: Map<string, MeshKit>, x: number, z: number, seed: number) { const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK), k = `${i},${j}`; let q = m.get(k); if (!q) m.set(k, (q = new MeshKit(seed + i * 31 + j * 7 + 200))); return q; }
  y(x: number, z: number) { return this.f.floor(x, z); }
  light(x: number, y: number, z: number, color: number, power: number, range: number, o: Partial<LightSpec> = {}) { this.b.light(this.ox + x, y, z, color, power, range, { flicker: false, ...o }); return this.b.lights.at(-1)!; }
  /** Light that exists only in the bake: fill, bounce, glow from things too many to light for real. */
  fill(x: number, y: number, z: number, color: number, power: number, range: number) { this.fills.push({ x: this.ox + x, y, z, color, power, range }); }
  prop(name: string, x: number, y: number, z: number, ry = 0, s = 1, solid = false, rx = 0, rz = 0) {
    const p = this.p.assets.prop(name); let l = this.props.get(p.mat); if (!l) { l = withBake(p.mat.clone(), 'prop'); this.props.set(p.mat, l); } const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).scale(new THREE.Vector3(s, s, s)); this.queue.push({ g: p.geo.clone().applyMatrix4(m), mat: l, x: this.ox + x, y, z });
    if (solid) { const c = p.box.getCenter(new THREE.Vector3()).applyMatrix4(m), h = p.box.getSize(new THREE.Vector3()).multiplyScalar(s / 2); this.p.phys.box(this.ox + x + c.x, y + c.y, z + c.z, h.x * 0.94, h.y, h.z * 0.94, ry); }
  }
  /** Scenery built round its own origin, set down once and merged with the rest. */
  place(k: MeshKit | THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, s = 1) { const g = (k instanceof MeshKit ? k.build() : k.clone()).applyMatrix4(new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s))); this.queue.push({ g, mat: this.mat, x: this.ox + x, y, z }); }
  /** Prop standing on the ground. */
  gprop(name: string, x: number, z: number, ry = 0, s = 1, solid = false) { this.prop(name, x, this.y(x, z), z, ry, s, solid); }
  /** Lit geometry that stays its own mesh, because it moves. Build it round its own origin; it is lit as it stands at (x, y, z). */
  moving(k: MeshKit | THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, mat: THREE.Material = this.mat) {
    const g = k instanceof MeshKit ? k.build() : k, m = new THREE.Mesh(g, mat), w = g.clone().rotateY(ry); this.queue.push({ g: w, mat, x: this.ox + x, y, z, keep: true }); this.after.push(() => { g.setAttribute('bake', w.attributes.bake); }); m.position.set(this.ox + x, y, z); m.rotation.y = ry; return m;
  }
  /** A torch on a short post, for places with no wall to hang one on. */
  torch(x: number, z: number, ry = 0) { const y = this.y(x, z), k = this.kit(x, z); k.cyl(x, y - 0.1, z, 0.09, 0.07, 1.7, 6, 0x5a4030); this.prop('torch_lit', x, y + 1.35, z, ry); this.light(x, y + 2.35, z, 0xff9448, 18, 14, { fire: true, flicker: true }); this.p.phys.cylinder(this.ox + x, y + 1, z, 0.16, 1); }
  put<T extends THREE.Object3D>(o: T) { this.b.dynamic.add(o); return o; }
  spawn(type: string, x: number, z: number, group: string, o: Partial<Spawn> = {}) { this.spawns.push({ type, x: this.ox + x, z, group: this.p.def.id + group, ...o }); }
  /** A column of light falling from above. */
  shaft(x: number, z: number, y0: number, y1: number, r0: number, r1: number, color: number, k = 0.16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, y1 - y0, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(k) } }, vertexShader: 'varying float h; varying vec3 n,v; void main(){ h=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float h; varying vec3 n,v; uniform vec3 c; void main(){ float f=abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(c*f*f*smoothstep(0.,.35,h)*(.35+.65*h),1.); }' })); m.position.set(this.ox + x, (y0 + y1) / 2, z); m.layers.set(1); m.renderOrder = 4; return this.put(m);
  }
  private ns(x: number, y: number, z: number) { return this.noise.at(x * 0.17 + y * 0.11, z * 0.17 - y * 0.09 + 40); }
  private quad(k: MeshKit, q: number[][], up: [number, number, number], color: number, vary = 0.09) { const [A, B, C, D] = q, u = B.map((v, i) => v - A[i]), v = (D === C || D.every((w, i) => w === C[i]) ? C : D).map((w, i) => w - A[i]), f = (u[1] * v[2] - u[2] * v[1]) * up[0] + (u[2] * v[0] - u[0] * v[2]) * up[1] + (u[0] * v[1] - u[1] * v[0]) * up[2]; if (f > 0) k.quad(A, B, C, D, color, vary); else k.quad(D, C, B, A, color, vary); }
  private *wall(chain: Seg[], face: Face, base: (x: number, z: number) => number, top: (x: number, z: number) => number): Generator<void, void> {
    const S = this.skin, N = this.noise, n = chain.length, closed = Math.hypot(chain[0].ax - chain[n - 1].bx, chain[0].az - chain[n - 1].bz) < 1e-3, cliff = face === 'cliff', norm = (i: number) => { const p = i === 0 && !closed ? chain[0] : chain[(i - 1 + n) % n], q = i === n && !closed ? chain[n - 1] : chain[i % n], x = p.nx + q.nx, z = p.nz + q.nz, l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    const at = (x: number, z: number, m: number[], y: number) => { const o = Math.max(0, S.rough * (0.2 + 1.1 * Math.abs(N.at(x * 0.42 + y * 0.31, z * 0.42 - y * 0.27)) + 0.3 * N.at(x * 1.1 - y, z * 1.1 + y * 0.8))) * (cliff ? -0.8 : 1); return [x + m[0] * o, y + N.at(x * 0.7 + 9, z * 0.7 + y) * 0.35 * S.rough, z + m[1] * o]; };
    for (const [i, s] of chain.entries()) {
      if (i % 8 === 7) yield;
      const m0 = norm(i), m1 = norm(i + 1), lo = Math.min(base(s.ax, s.az), base(s.bx, s.bz)) - 0.5, ta = top(s.ax, s.az), tb = top(s.bx, s.bz), hi = Math.max(ta, tb) + (cliff ? 0 : 0.5), k = this.kit(s.ax, s.az), x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2, dir = cliff ? 1 : -1;
      for (let c = Math.floor(lo / S.course); c * S.course < hi; c++) {
        const y = c * S.course, y1 = y + S.course, a = at(s.ax, s.az, m0, y), b = at(s.bx, s.bz, m1, y), d = at(s.bx, s.bz, m1, y1), e = at(s.ax, s.az, m0, y1);
        // The last course of a cliff ends exactly at the lip.
        if (cliff) { if (y >= Math.min(ta, tb)) continue; if (y1 >= ta - 0.35) { e[0] = s.ax; e[1] = ta; e[2] = s.az; } if (y1 >= tb - 0.35) { d[0] = s.bx; d[1] = tb; d[2] = s.bz; } a[1] = Math.min(a[1], e[1]); b[1] = Math.min(b[1], d[1]); }
        this.quad(k, [a, b, d, e], [s.nx * dir, 0, s.nz * dir], S.paint(face, x, y, z, this.ns(x, y, z)));
      }
    }
  }
  private *fan(polys: [number, number][][], face: Face, y: (x: number, z: number) => number, up: number): Generator<void, void> { let n = 0; for (const p of polys) { if (++n % 60 === 0) yield; const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length, k = this.kit(cx, cz), P = p.map(([x, z]) => [x, y(x, z), z]), col = this.skin.paint(face, cx, P[0][1], cz, this.ns(cx, up < 0 ? 9 : 0, cz)); for (let i = 1; i < P.length - 1; i += 2) this.quad(k, [P[0], P[i], P[i + 1], P[Math.min(i + 2, P.length - 1)]], [0, up, 0], col, 0.07); } }
  /** The outline of the rock, for growing things along it. */
  walls: Seg[] = [];
  /** Ground, rock and roof, with their colliders. */
  *shell(): Generator<void, void> {
    const f = this.f, S = this.skin, deep = S.deep ?? -20, box = f.box, N = this.noise, rough = S.rough;
    const [x0,z0,x1,z1] = box, width = x1-x0;
    this.air = new Uint8Array(width * (z1-z0));
    // The unit cut already samples every lighting cell. Use the raw distance,
    // before the contour mesh rounds it to Float32 or biases exact zeroes.
    const rock = (x: number,z: number) => {
      const d = f.rock(x,z);
      if (x < x1 && z < z1 && d < .6) this.air[(z-z0)*width + x-x0] = 1;
      return d;
    };
    const pits = !!f.plan.pits?.length;
    const ground = yield* Field.cut(pits ? (x,z) => f.edge(x,z) : rock, box);
    const lie = (x: number, z: number) => f.level(x, z) + (rough ? N.at(x * 0.6, z * 0.6) * 0.05 : 0);
    yield;
    const all = pits ? yield* Field.cut(rock, box) : ground;
    yield;
    yield* this.fan(ground.polys, 'floor', lie, 1); yield;
    // Where the ground ends in the air there is a cliff; everywhere else the outline is rock.
    for (const c of ground.chains) { const runs: Seg[][] = [[]]; for (const s of c) if (f.rock((s.ax + s.bx) / 2 + s.nx * 0.3, (s.az + s.bz) / 2 + s.nz * 0.3) < 0) runs.at(-1)!.push(s); else if (runs.at(-1)!.length) runs.push([]); for (const r of runs) if (r.length) yield* this.wall(r, 'cliff', () => deep, lie); yield; }
    for (const c of all.chains) { yield* this.wall(c, 'wall', (x, z) => (f.edge(x, z) < 0.35 ? f.level(x, z) : deep), (x, z) => f.roof(x, z)); let n = 0; for (const s of Field.straighten(c)) { if (++n % 12 === 0) yield; const l = Math.hypot(s.bx - s.ax, s.bz - s.az), t = 0.45; this.p.phys.box(this.ox + (s.ax + s.bx) / 2 + s.nx * t, -10, (s.az + s.bz) / 2 + s.nz * t, l / 2 + 0.12, 34, t, Math.atan2(-(s.bz - s.az), s.bx - s.ax)); } yield; }
    yield* this.fan((yield* Field.cut((x, z) => f.rock(x, z) - 1.3, box, 1.5)).polys, 'roof', (x, z) => f.roof(x, z) + (N.at(x * 0.35 + 70, z * 0.35) + 0.4) * rough, -1); yield;
    this.walls = all.chains.flat();
  }
  /** Lights everything and hands it to the builder. Call last. */
  *finish(): Generator<void, Built> {
    const { ox } = this, [x0, z0, x1, z1] = this.f.box, W = x1 - x0, H = z1 - z0, open = (x: number, z: number) => { const i = Math.round(x - ox - x0), j = Math.round(z - z0); return i >= 0 && j >= 0 && i < W && j < H && this.air[j * W + i] === 1; }, chunks: Baked[] = [];
    for (const k of this.kits.values()) if (!k.empty) { chunks.push({ g: k.build(), mat: this.mat, x: ox, y: 0, z: 0, keep: true }); yield; } yield* bake([...this.queue, ...chunks], [...this.b.lights.slice(this.first), ...this.fills], open); this.after.forEach(f => f());
    yield* this.prepareChart();
    const still = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.position.x = ox; q.updateMatrix(); q.matrixAutoUpdate = false; this.put(q); }; for (const c of chunks) still(c.g, c.mat); for (const k of this.glows.values()) if (!k.empty) still(k.build(), this.b.glowMat);
    for (const q of this.queue) if (!q.keep) this.b.add(q.g, q.mat, new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)); return this.out;
  }
  private safe = { x: 0, z: 0, yaw: 0 };
  /** Remembers firm ground and brings back whoever steps off it. Foes that go over are gone. */
  catchFalls(g: Game, depth: number) {
    const p = g.player; if (p.body.grounded && p.y > depth && this.f.edge(p.x - this.ox, p.z) < -1.1) { this.safe.x = p.x; this.safe.z = p.z; this.safe.yaw = p.yaw; } if (p.y < depth && !p.dead) void g.slip(this.safe.x, this.safe.z, this.safe.yaw);
    for (const e of g.enemies) if (!e.dead && !e.def.boss && e.y < depth) e.die();
  }
  arrive(g: Game) { this.safe.x = g.player.x; this.safe.z = g.player.z; }
}
