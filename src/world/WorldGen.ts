import type { PreparedVale } from './PreparedVale';
import { Noise, clamp, lerp, smoothstep, dist2 } from '../core/math';
import { HALF, PADS, PATHS, RIVER, WATER_Y } from '../data/locations';

/** Deterministic terrain. 1 m height grid plus a splat map: R path, G forest floor, B blight, A grass density. */
export class WorldGen {
  readonly n = HALF * 2 + 1;
  readonly h = new Float32Array(this.n * this.n);
  readonly splat = new Uint8Array(this.n * this.n * 4);
  readonly noise: Noise;
  readonly river: { x: number; z: number; y: number; w: number }[] = [];
  readonly prepared: boolean;
  constructor(readonly seed: number, cache?: PreparedVale) {
    this.noise = new Noise(seed);
    for (let i = 0; i < RIVER.length - 1; i++) { const a = RIVER[i], b = RIVER[i + 1], k = Math.ceil(dist2(a[0], a[1], b[0], b[1]) / 3); for (let j = 0; j < k; j++) { const t = j / k; this.river.push({ x: lerp(a[0], b[0], t) + Math.sin((i + t) * 5) * 2 * Math.sin(t * Math.PI), z: lerp(a[1], b[1], t), y: lerp(a[2], b[2], t), w: lerp(a[3], b[3], t) }); } }
    const e = RIVER[RIVER.length - 1]; this.river.push({ x: e[0], z: e[1], y: e[2], w: e[3] });
    if (cache && cache.seed === seed) {
      this.h.set(cache.heights);
      // Buildings clear grass, so never share mutable instances with the asset.
      this.splat.set(cache.splat);
      this.roadDist = cache.distances.slice();
      const a = cache.roads;
      for (let i = 0; i < a.length; i += 4) this.roadPts.push({ x: a[i], z: a[i+1], y: a[i+2], w: a[i+3] });
      this.prepared = true;
    } else {
      this.build();
      this.prepared = false;
    }
  }
  /** Raw landform before roads and pads. */
  private base(x: number, z: number): number {
    const N = this.noise;
    let h = 9 + N.fbm(x * 0.007, z * 0.007, 4) * 13 + N.fbm(x * 0.03, z * 0.03, 3) * 2.2;
    // Land climbs to the north; ridges break it up.
    const north = smoothstep(-20, -150, z);
    h += north * 17 + N.ridged(x * 0.012 + 4, z * 0.012, 4) * 34 * smoothstep(-70, -190, z) * smoothstep(18, 95, Math.abs(x - 14));
    h += smoothstep(-160, -300, z) * 12;
    // Forest shelf in the east, terraced for vantage points.
    h += smoothstep(90, 190, x) * smoothstep(-90, 0, z) * (5 + N.at(x * 0.02, z * 0.02) * 4);
    // Starting hill with a sheer north face.
    const sd = dist2(x, z, -66, 214); h = lerp(h, 31 + N.at(x * 0.05, z * 0.05), smoothstep(46, 15, sd) );
    // Lake basin and outlet.
    const la = Math.atan2(z - 6, x + 140), lr = 74 + Math.sin(la * 3 + 1) * 9 + N.at(x * 0.03, z * 0.03) * 7, ld = Math.hypot((x + 140) * 0.92, z - 6);
    h = lerp(h, -8, smoothstep(lr + 16, lr - 20, ld)); h = lerp(h, Math.min(h, 3.5), smoothstep(lr + 36, lr + 8, ld));
    const oz = clamp(z, 60, 320), ox = -143 + Math.sin(oz * 0.035) * 9 - 2.5, od = Math.hypot(x - ox, z - oz); if (z > 50) { h = lerp(h, -3.2, smoothstep(13, 4, od)); h = lerp(h, Math.min(h, 2.6), smoothstep(30, 12, od)); }
    // Encircling mountains.
    const ed = Math.max(Math.abs(x), Math.abs(z)) + N.at(x * 0.02, z * 0.02) * 16;
    h += smoothstep(262, 318, ed) * (42 + N.ridged(x * 0.018, z * 0.018, 3) * 46) * (od < 26 && z > 60 ? smoothstep(10, 26, od) : 1);
    return h;
  }
  private build() {
    const { n, h } = this;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = this.base(i - HALF, j - HALF);
    // Castle crag: cliff ring around the pad, gorge in front.
    this.stamp(14, -232, 62, (x, z, v) => { const d = dist2(x, z, 14, -232); return lerp(v, 46, smoothstep(60, 47, d + this.noise.at(x * 0.09, z * 0.09) * 5)); });
    // A dry ravine rings the crag and drains into the gorge, so the causeway is the only way to the gate.
    this.stamp(14, -232, 70, (x, z, v) => { const d = dist2(x, z, 14, -232) + this.noise.at(x * 0.09, z * 0.09) * 1.5, floor = lerp(33, 20, clamp(0.5 + (z + 232) / 116)); return Math.min(v, lerp(floor, 46, smoothstep(53, 48.5, d)) + Math.max(0, d - 57.5) * 4.5); });
    // River channel, gorge walls and retaining banks, from the distance to the nearest point on the river.
    this.stamp(80, -150, 215, (x, z, v) => {
      if (z > -99 || z < -230) return v;
      const { d, p } = this.nearRiver(x, z), bed = p.y - 1.5;
      if (d < p.w) return bed + (d / p.w) * 0.6;
      const steep = Math.abs(p.x - 14) < 40 ? 3.4 : 1.5; v = Math.min(v, p.y + 0.4 + Math.pow(d - p.w, 1.35) * steep);
      return d < p.w + 8 ? Math.max(v, p.y + 0.4) : v;
    });
    // Pool under the falls runs out into the lake.
    this.stamp(-112, -74, 30, (x, z, v) => (z > -96 ? lerp(v, -3, smoothstep(9, 3, Math.abs(x + 106 + (z + 88) * 0.3))) : v));
    // The falls: a clean cliff below the lip with a pool under it.
    this.stamp(-103, -90, 26, (x, z, v) => { const d = dist2(x, z, -104, -88); return z > -99 ? lerp(v, d < 9 ? -3 : Math.min(v, 2 + d * 0.12), smoothstep(22, 12, d)) : v; });
    for (const [px, pz, r, y, b] of PADS) this.stamp(px, pz, r + b, (x, z, v) => lerp(v, y, smoothstep(r + b, r, dist2(x, z, px, pz) + this.noise.at(x * 0.12, z * 0.12) * 1.5)));
    // Ansgar's cove: an inlet that brings the lake up to the jetty.
    this.stamp(-96, 65, 32, (x, z, v) => { const t = clamp(((x + 86) * -24 + (z - 72) * -18) / 900), d = dist2(x, z, -86 - 24 * t, 72 - 18 * t) + this.noise.at(x * 0.15, z * 0.15) * 1.5; return Math.min(v, lerp(v, -2.6, smoothstep(12, 5, d))); });
    this.roads();
    this.paint();
  }
  nearRiver(x: number, z: number) { let d = 1e9, p = this.river[0]; for (const q of this.river) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; p = q; } } return { d: Math.sqrt(d), p }; }
  private stamp(cx: number, cz: number, r: number, f: (x: number, z: number, v: number) => number) {
    const { n, h } = this;
    for (let j = Math.max(0, Math.floor(cz - r + HALF)); j <= Math.min(n - 1, cz + r + HALF); j++) for (let i = Math.max(0, Math.floor(cx - r + HALF)); i <= Math.min(n - 1, cx + r + HALF); i++) {
      if (dist2(i - HALF, j - HALF, cx, cz) <= r) h[j * n + i] = f(i - HALF, j - HALF, h[j * n + i]);
    }
  }
  readonly roadPts: { x: number; z: number; y: number; w: number }[] = [];
  private roads() {
    const { n, h } = this, best = new Float32Array(n * n).fill(1e9), tgt = new Float32Array(n * n), wid = new Float32Array(n * n);
    for (const p of PATHS) {
      const s: { x: number; z: number; y: number }[] = [];
      for (let i = 0; i < p.pts.length - 1; i++) {
        const P = (k: number) => p.pts[clamp(k, 0, p.pts.length - 1)], a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), len = Math.ceil(dist2(b[0], b[1], c[0], c[1]));
        for (let j = 0; j < len; j++) { const t = j / len, cr = (k: 0 | 1 | 2) => { const A = a[k] ?? 0, B = b[k] ?? 0, C = c[k] ?? 0, D = d[k] ?? 0; return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t); }; s.push({ x: cr(0), z: cr(1), y: lerp(b[2]!, c[2]!, t * t * (3 - 2 * t) * 0.5 + t * 0.5) }); }
      }
      for (const q of s) {
        this.roadPts.push({ ...q, w: p.w }); const R = p.w + 9;
        for (let j = Math.max(0, Math.floor(q.z - R + HALF)); j <= Math.min(n - 1, q.z + R + HALF); j++) for (let i = Math.max(0, Math.floor(q.x - R + HALF)); i <= Math.min(n - 1, q.x + R + HALF); i++) {
          const d = dist2(i - HALF, j - HALF, q.x, q.z), k = j * n + i; if (d < best[k]) { best[k] = d; tgt[k] = q.y; wid[k] = p.w; }
        }
      }
    }
    for (let k = 0; k < n * n; k++) if (best[k] < 14) { const w = wid[k], t = smoothstep(w + 8, w * 0.7, best[k]); if (h[k] < WATER_Y - 0.5 && Math.abs(tgt[k] - 2.6) < 0.4) continue; h[k] = lerp(h[k], tgt[k], t); }
    this.roadDist = best;
  }
  private roadDist!: Float32Array;
  roadDistance(x: number, z: number) { const i = clamp(Math.round(x + HALF), 0, this.n - 1), j = clamp(Math.round(z + HALF), 0, this.n - 1); return this.roadDist[j * this.n + i]; }
  /** 0..1 forest density used for trees, undergrowth and floor colour. */
  forest(x: number, z: number) {
    const N = this.noise, n = N.fbm(x * 0.016 + 9, z * 0.016 - 3, 3);
    let f = smoothstep(0.02, 0.3, n + 0.12);
    f = Math.max(f, smoothstep(105, 150, x) * smoothstep(-75, -40, z) * smoothstep(175, 135, z) * (0.75 + n)); // the Elderwood
    f = Math.max(f, smoothstep(-175, -205, x) * smoothstep(120, 80, z) * 0.8);
    f *= 1 - smoothstep(-60, -130, z) * 0.55;
    f *= smoothstep(40, 58, dist2(x, z, 0, 108)) * smoothstep(20, 34, dist2(x, z, 62, 92));
    f *= smoothstep(16, 34, Math.hypot((x + 62) * 0.8, Math.max(0, Math.abs(z - 186) - 20))); // keep the opening view clear
    return clamp(f);
  }
  private paint() {
    const { n, splat, noise: N } = this;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i - HALF, z = j - HALF, k = j * n + i, d = this.roadDist[k], y = this.h[k];
      const s = this.slope(x, z), wob = N.at(x * 0.25, z * 0.25) * 0.8;
      let path = smoothstep(3.1, 1.3, d + wob);
      path = Math.max(path, smoothstep(9, 5, dist2(x, z, 0, 106) + wob), smoothstep(16, 9, dist2(x, z, -232, -20) + wob * 2), smoothstep(8, 3, dist2(x, z, 104, 52) + wob * 2), smoothstep(12, 6, dist2(x, z, 168, -114) + wob * 2), smoothstep(42, 34, dist2(x, z, 14, -232) + wob * 2) * 0.85);
      const forest = this.forest(x, z), blight = smoothstep(-95, -185, z + N.at(x * 0.05, z * 0.05) * 22) * smoothstep(150, 50, Math.abs(x - 14));
      const grass = (1 - path * 1.3) * smoothstep(0.85, 0.5, s) * smoothstep(WATER_Y + 0.5, WATER_Y + 1.5, y) * smoothstep(58, 40, y) * (1 - forest * 0.45) * (1 - blight * 0.35);
      splat[k * 4] = clamp(path) * 255; splat[k * 4 + 1] = forest * 255; splat[k * 4 + 2] = blight * 255; splat[k * 4 + 3] = clamp(grass) * 255;
    }
  }
  private raw(i: number, j: number) { return this.h[clamp(j, 0, this.n - 1) * this.n + clamp(i, 0, this.n - 1)]; }
  /** Bilinear ground height. */
  height(x: number, z: number) { const fx = x + HALF, fz = z + HALF, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return lerp(lerp(this.raw(i, j), this.raw(i + 1, j), u), lerp(this.raw(i, j + 1), this.raw(i + 1, j + 1), u), v); }
  slope(x: number, z: number) { const e = 1; return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) / (2 * e); }
  normal(x: number, z: number): [number, number, number] { const e = 0.8, a = (this.height(x - e, z) - this.height(x + e, z)) / (2 * e), b = (this.height(x, z - e) - this.height(x, z + e)) / (2 * e), l = Math.hypot(a, 1, b); return [a / l, 1 / l, b / l]; }
  /** Stops grass growing up through a building's floor. */
  clearGrass(x: number, z: number, hw: number, hd: number, ry: number) { const R = Math.ceil(Math.hypot(hw, hd)), c = Math.cos(ry), s = Math.sin(ry); for (let j = Math.floor(z) - R; j <= z + R; j++) for (let i = Math.floor(x) - R; i <= x + R; i++) { const dx = i - x, dz = j - z; if (Math.abs(dx * c - dz * s) < hw && Math.abs(dx * s + dz * c) < hd) this.splat[((j + HALF) * this.n + i + HALF) * 4 + 3] = 0; } }
  /** Water surface at a point, or -Infinity where there is none. */
  water(x: number, z: number) {
    const g = this.height(x, z); let y = g < WATER_Y ? WATER_Y : -Infinity;
    if (z < -99 && z > -205) { const { d, p } = this.nearRiver(x, z); if (d < p.w + 1 && p.y > g) y = Math.max(y, p.y); }
    return y;
  }
  splatAt(x: number, z: number) { const k = (clamp(Math.round(z + HALF), 0, this.n - 1) * this.n + clamp(Math.round(x + HALF), 0, this.n - 1)) * 4; return { path: this.splat[k] / 255, forest: this.splat[k + 1] / 255, blight: this.splat[k + 2] / 255, grass: this.splat[k + 3] / 255 }; }
}
