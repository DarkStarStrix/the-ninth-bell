/** Deterministic random + noise + small numeric helpers. No engine dependencies. */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent smoothing toward a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const angleDelta = (from: number, to: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAngle = (a: number, b: number, rate: number, dt: number) => a + angleDelta(a, b) * (1 - Math.exp(-rate * dt));
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = mulberry32(seed), a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }
  private g(h: number, x: number, y: number) {
    switch (h & 7) { case 0: return x + y; case 1: return x - y; case 2: return -x + y; case 3: return -x - y; case 4: return 1.4 * x; case 5: return -1.4 * x; case 6: return 1.4 * y; default: return -1.4 * y; }
  }
  /** Gradient noise, roughly -1..1 */
  at(x: number, y: number) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255, p = this.p;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = p[X] + Y, b = p[X + 1] + Y;
    return lerp(lerp(this.g(p[a], xf, yf), this.g(p[b], xf - 1, yf), u), lerp(this.g(p[a + 1], xf, yf - 1), this.g(p[b + 1], xf - 1, yf - 1), u), v);
  }
  fbm(x: number, y: number, oct = 4, gain = 0.5) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { s += this.at(x, y) * a; n += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / n; }
  ridged(x: number, y: number, oct = 4) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(this.at(x, y)); s += v * v * a; n += a; a *= 0.5; x = x * 2.07 + 5.3; y = y * 2.07 + 11.9; } return s / n; }
}
