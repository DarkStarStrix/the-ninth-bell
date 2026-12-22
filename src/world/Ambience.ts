import * as THREE from 'three';
import { mulberry32, damp, clamp } from '../core/math';
import { G, live } from '../rendering/Uniforms';
import type { Particles } from '../rendering/Particles';
import type { Sky } from '../rendering/Sky';
import type { LightSpec } from './Builder'; import { Rain } from './Rain';

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'mist' | 'snow';
/** Slow weather state machine driving sky, wind, rain and haze. Ground takes a while to soak and longer to dry. */
export class Weather {
  kind: WeatherKind = 'clear'; rain = 0; wet = 0; /** 0 to 1 of extra wind. Whoever raises it puts it back. */ gust = 0; /** How far the Vale has mended. */ mend = 0; private down = 0; private snow = 0; readonly fall = new Rain(); private left = 260; private oc = 0; private mist = 0; private rnd = mulberry32(31);
  constructor(private sky: Sky) {}
  set(k: WeatherKind, time = 200) { this.kind = k; this.left = time; }
  /** Strength of the wind: about 0.4 on a calm day, 1.3 in rain, more in a gust. */
  get wind() { return G.wind[2]; }
  update(dt: number, inside: boolean) {
    this.left -= dt; if (this.left <= 0) { const r = this.rnd(); this.set(this.kind !== 'clear' && r < 0.75 || this.rnd() < this.mend * 0.35 ? 'clear' : r < 0.4 ? 'cloudy' : r < 0.72 ? 'rain' : r < 0.86 ? 'mist' : 'clear', 110 + this.rnd() * 170); }
    this.oc = damp(this.oc, { clear: 0, cloudy: 0.6, rain: 0.95, mist: 0.4, snow: 0.9 }[this.kind], 0.14, dt); this.mist = damp(this.mist, this.kind === 'mist' ? 1 : this.kind === 'rain' ? 0.3 : 0, 0.12, dt); this.down = damp(this.down, (this.kind === 'rain' || this.kind === 'snow') && this.oc > 0.55 ? 1 : 0, 0.3, dt);
    if (this.down < 0.03) this.snow = this.kind === 'snow' ? 1 : 0; else if (this.kind === 'snow' || this.kind === 'rain') this.snow = clamp(this.snow + (this.kind === 'snow' ? dt : -dt) / 10); this.rain = this.down * (1 - this.snow);
    this.wet = clamp(this.wet + (this.rain > 0.08 ? this.rain / 24 : -(0.4 + this.sky.dayness * (1 - this.oc)) / 75) * dt); this.sky.overcast = this.oc; this.sky.mist = this.mist; G.wind[2] = 0.55 + this.oc * 0.75 + Math.sin(G.time[0] * 0.13) * 0.18 + this.gust * 1.4;
    G.rainB[2] = inside ? 0 : this.wet; G.rainB[3] = inside ? 0 : this.down; this.fall.snow = this.snow; G.rainT[0] = G.time[0] % 3600; this.fall.group.visible = this.down > 0.03 && !inside;
  }
}
/** Birds, motes, fireflies, chimney smoke, waterfall spray and flames near the viewer. */
export class Ambience {
  readonly group = new THREE.Group(); private birds: THREE.InstancedMesh; private flocks = [{ x: -60, z: 60, r: 38, h: 46, s: 0.16 }, { x: 60, z: -30, r: 55, h: 60, s: -0.12 }, { x: 170, z: 40, r: 44, h: 48, s: 0.14 }, { x: 14, z: -232, r: 26, h: 98, s: 0.21 }]; private acc = 0; private fire = 0;
  constructor() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, -1, 0, -0.1, 0, 0, -0.35, 0, 0, 0.35, 1, 0, -0.1], 3)); const m = new THREE.MeshBasicMaterial({ color: 0x20222a, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.vertexShader = live('uTime') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y+=abs(position.x)*sin(uTime*9.+instanceMatrix[3].x*.4+instanceMatrix[3].z)*.55;'); }; this.birds = new THREE.InstancedMesh(g, m, 72); this.birds.frustumCulled = false; this.birds.layers.set(1); this.group.add(this.birds); }
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler();
  update(dt: number, t: number, cam: THREE.Vector3, P: Particles, o: { day: number; forest: number; blight: number; inside: boolean; rain: number; ground: (x: number, z: number) => number; mend: number; lights: LightSpec[]; chimneys: [number, number, number][] }) {
    this.birds.visible = !o.inside && o.day > 0.25 && o.rain < 0.4; if (this.birds.visible) { const n = (this.birds.count = 16 + Math.round(o.mend * 14) * 4); for (let i = 0; i < n; i++) { const f = this.flocks[i % 4], a = t * f.s + i * 0.55 + Math.sin(i * 7) * 0.4, r = f.r + Math.sin(i * 3.3 + t * 0.2) * 9; this.E.set(0, -a + (f.s < 0 ? Math.PI : 0), f.s < 0 ? -0.3 : 0.3); this.M.compose(new THREE.Vector3(f.x + Math.cos(a) * r, f.h + Math.sin(i * 1.9 + t * 0.35) * 5, f.z + Math.sin(a) * r), this.Q.setFromEuler(this.E), new THREE.Vector3(0.75, 0.75, 0.75)); this.birds.setMatrixAt(i, this.M); } this.birds.instanceMatrix.needsUpdate = true; }
    this.acc += dt; if (this.acc > 0.06 && !o.inside) { this.acc = 0; const a = Math.random() * 6.28, r = 4 + Math.random() * 16, x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r, y = o.ground(x, z);
      if (o.blight > 0.4) P.emit({ x, y: y + Math.random() * 3, z, vy: 0.35, vel: 0.2, life: 4, size: 0.07, color: 0x9d7aff, glow: 1, alpha: 0.8 }); else if (o.day < 0.35 && o.rain < 0.3) P.emit({ x, y: y + 0.4 + Math.random() * 1.6, z, vel: 0.5, life: 3.5, size: 0.075, color: 0xc8f060, color2: 0x70a020, glow: 1, drag: 0.1 }); else if (o.forest > 0.35 && Math.random() < 0.5) P.emit({ x, y: y + 5 + Math.random() * 3, z, vx: G.wind[0], vy: -0.8, vz: G.wind[1], vel: 0.5, life: 6, size: 0.13, kind: 3, color: 0xb98a2c, color2: 0x8a5a20, drag: 0 }); else if (o.rain < 0.3) P.emit({ x, y: y + Math.random() * 3, z, vel: 0.25, vx: G.wind[0] * 0.4, life: 4, size: 0.045, color: 0xffe9b8, glow: 0.8, alpha: 0.6, drag: 0 });
      if (Math.abs(cam.x + 104) < 70 && Math.abs(cam.z + 92) < 80) P.emit({ x: -101 + (Math.random() - 0.5) * 8, y: 0.6, z: -95, n: 2, vy: 1.3, vel: 1.2, life: 2, size: 1.5, grow: 2.2, kind: 2, color: 0xdfeef2, alpha: 0.28 * (0.35 + 0.65 * o.day) });
      for (const c of o.chimneys) if (Math.hypot(c[0] - cam.x, c[2] - cam.z) < 130 && Math.random() < 0.3) P.emit({ x: c[0], y: c[1], z: c[2], vx: G.wind[0] * 0.7, vy: 1.1, vz: G.wind[1] * 0.6, vel: 0.15, life: 6, size: 0.8, grow: 4, kind: 2, color: 0x9a96a0, alpha: 0.2 * (0.3 + 0.7 * o.day), drag: 0 }); }
    this.fire += dt; if (this.fire > 0.045) { this.fire = 0; for (const l of o.lights) if (l.fire) { const d = Math.hypot(l.x - cam.x, l.z - cam.z); if (d > 48 || Math.random() < d / 80) continue; const big = clamp((l.power - 14) / 10, 0, 1); P.emit({ x: l.x, y: l.y - 0.25 - big * 0.7, z: l.z, spread: 0.07 + big * 0.24, vy: 1 + big * 0.7, vel: 0.15, life: 0.45 + big * 0.35, size: 0.34 + big * 0.55, grow: 0.25, color: 0xffb040, color2: 0xe03808, glow: 1, alpha: 0.75, drag: 0 }); if (Math.random() < 0.12) P.emit({ x: l.x, y: l.y, z: l.z, vy: 1.6, vel: 0.6, life: 1.4, size: 0.05, color: 0xffa040, glow: 1, drag: 0 }); } }
  }
}
