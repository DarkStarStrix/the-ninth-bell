/** Small synthesis tools that write into plain sample arrays. Nothing here touches the browser, so it runs in a worker and in tests. */
export type Buf = Float32Array<ArrayBuffer>;
export type Wave = 'sine' | 'tri' | 'saw' | 'square';
export type Curve = number | ((k: number) => number);
const at = (c: Curve, k: number) => (typeof c === 'number' ? c : c(k));
/** An exponential glide from one frequency to another. */
export const glide = (a: number, b: number) => (k: number) => a * Math.pow(b / a, k);
/** Straight lines through points: [when 0..1, value]. */
export const line = (...p: [number, number][]) => (k: number) => { for (let i = 1; i < p.length; i++) if (k <= p[i][0]) { const [a, x] = p[i - 1], [b, y] = p[i]; return x + ((y - x) * (k - a)) / Math.max(1e-6, b - a); } return p[p.length - 1][1]; };
/** A filter whose frequency may move while it runs. */
export class Svf {
  private a = 0; private b = 0; private g = 0; private k = 0; private d = 0;
  constructor(private sr: number, public type: 'lp' | 'bp' | 'hp', f = 1000, q = 0.7) { this.set(f, q); }
  set(f: number, q: number) { this.g = Math.tan(Math.PI * Math.min(0.46, Math.max(10, f) / this.sr)); this.k = 1 / q; this.d = 1 / (1 + this.g * (this.g + this.k)); }
  run(x: number) { const v3 = x - this.b, v1 = this.d * (this.a + this.g * v3), v2 = this.b + this.g * v1; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; return this.type === 'lp' ? v2 : this.type === 'bp' ? v1 * this.k : x - this.k * v1 - v2; }
}
interface Env { at?: number; t: number; v?: number; /** Attack, in seconds. */ a?: number; /** Keeps its level until a short release instead of dying away. */ hold?: boolean; shape?: Curve }
export interface Tone extends Env { f: Curve; type?: Wave; /** Vibrato: hertz, then depth as a share of the pitch. */ vib?: [number, number]; /** Tremble: hertz, then depth. */ am?: [number, number] }
export interface Hiss extends Env { f: Curve; q?: number; type?: 'lp' | 'bp' | 'hp'; am?: [number, number] }
/** Polynomial step: takes the harsh edge off a saw wave. */
const blep = (q: number, d: number) => (q < d ? (q / d) * 2 - (q / d) ** 2 - 1 : q > 1 - d ? ((q - 1) / d) ** 2 + ((q - 1) / d) * 2 + 1 : 0);
export class Kit {
  private s: number;
  constructor(readonly sr: number, seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); this.s = h >>> 0; }
  r = () => { this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  between(a: number, b: number) { return a + this.r() * (b - a); }
  buf(t: number): Buf { return new Float32Array(Math.ceil(t * this.sr)); }
  private env(e: Env, i: number, n: number) { const t = i / this.sr, a = e.a ?? 0.003, v = (e.v ?? 1) * (t < a ? t / a : 1); if (e.shape !== undefined) return (e.v ?? 1) * at(e.shape, i / n); return e.hold ? v * Math.min(1, (n - i) / this.sr / 0.04) : v * Math.exp((-6.9 * Math.max(0, t - a)) / Math.max(0.001, e.t - a)); }
  tone(o: Buf, e: Tone) {
    const sr = this.sr, i0 = Math.round((e.at ?? 0) * sr), n = Math.min(o.length - i0, Math.round(e.t * sr)), type = e.type ?? 'sine'; let p = type === 'sine' ? 0 : this.r(), f = at(e.f, 0);
    for (let i = 0; i < n; i++) {
      if ((i & 15) === 0) f = at(e.f, i / n); const g = e.vib ? f * (1 + e.vib[1] * Math.sin((6.2832 * e.vib[0] * i) / sr)) : f, d = g / sr; p += d; if (p >= 1) p -= Math.floor(p); let y: number;
      if (type === 'sine') y = Math.sin(6.283185 * p); else if (type === 'tri') y = 1 - 4 * Math.abs(p - 0.5); else { y = 2 * p - 1 - blep(p, d); if (type === 'square') { const p2 = (p + 0.5) % 1; y -= 2 * p2 - 1 - blep(p2, d); } }
      o[i0 + i] += y * this.env(e, i, n) * (e.am ? 1 - e.am[1] * (0.5 + 0.5 * Math.sin((6.2832 * e.am[0] * i) / sr)) : 1);
    } return o;
  }
  hiss(o: Buf, e: Hiss) {
    const sr = this.sr, i0 = Math.round((e.at ?? 0) * sr), n = Math.min(o.length - i0, Math.round(e.t * sr)), F = new Svf(sr, e.type ?? 'bp', at(e.f, 0), e.q ?? 1);
    for (let i = 0; i < n; i++) { if ((i & 15) === 0) F.set(at(e.f, i / n), e.q ?? 1); o[i0 + i] += F.run(this.r() * 2 - 1) * this.env(e, i, n) * (e.am ? 1 - e.am[1] * (0.5 + 0.5 * Math.sin((6.2832 * e.am[0] * i) / sr)) : 1); } return o;
  }
  /** Something struck: a set of dying sines, each [ratio to the note, loudness, seconds to silence]. */
  ring(o: Buf, f: number, parts: [number, number, number][], k: { at?: number; v?: number; /** Seconds the blow takes: longer is softer. */ soft?: number; loose?: number } = {}) {
    const sr = this.sr, i0 = Math.round((k.at ?? 0) * sr), soft = Math.max(1, Math.round((k.soft ?? 0.0008) * sr));
    for (const [r, a, d] of parts) { const w = (6.283185 * f * r * (1 + (this.r() - 0.5) * (k.loose ?? 0.0006))) / sr; if (w > 2.9) continue; const g = Math.exp(-6.9 / (d * sr)), c = 2 * g * Math.cos(w), g2 = g * g, n = Math.min(o.length - i0, Math.round(d * 1.5 * sr)); let y1 = a * (k.v ?? 1) * Math.sin(w) * g, y2 = 0; for (let i = 1; i < n; i++) { o[i0 + i] += i < soft ? (y1 * i) / soft : y1; const y = c * y1 - g2 * y2; y2 = y1; y1 = y; } }
    return o;
  }
  /** A plucked string. */
  pluck(o: Buf, f: number, k: { at?: number; v?: number; /** Seconds to silence. */ t: number; /** 0 dark to 1 bright. */ bright?: number; pick?: number }) {
    const sr = this.sr, i0 = Math.round((k.at ?? 0) * sr), b = k.bright ?? 0.5, s = 0.5 - b * 0.42, w = (6.283185 * f) / sr, lag = Math.atan2(s * Math.sin(w), 1 - s + s * Math.cos(w)) / w, P = sr / f - lag, N = Math.floor(P - 0.2), frac = P - N, ap = (1 - frac) / (1 + frac), L = new Float32Array(N), lp = new Svf(sr, 'lp', 700 + b * 6500, 0.6);
    let m = 0; for (let i = 0; i < N; i++) { L[i] = lp.run(this.r() * 2 - 1); m += L[i]; } m /= N; const cut = Math.max(1, Math.round(N * (k.pick ?? 0.18))), E = L.map((x, i) => x - L[(i + N - cut) % N]); let peak = 1e-9; for (const x of E) peak = Math.max(peak, Math.abs(x)); for (let i = 0; i < N; i++) L[i] = E[i] / peak;
    const g = Math.exp(-6.9 / (k.t * f)); let j = 0, prev = 0, ax = 0, ay = 0; for (let i = i0; i < o.length; i++) { const x = L[j]; o[i] += x * (k.v ?? 1); const y = ((1 - s) * x + s * prev) * g; prev = x; const z = ap * y + ax - ap * ay; ax = y; ay = z; L[j] = z; if (++j === N) j = 0; } return o;
  }
  /** Passes the whole array through a filter. */
  filter(o: Buf, type: 'lp' | 'bp' | 'hp', f: Curve, q = 0.7) { const F = new Svf(this.sr, type, at(f, 0), q), n = o.length; for (let i = 0; i < n; i++) { if ((i & 15) === 0 && typeof f !== 'number') F.set(f(i / n), q); o[i] = F.run(o[i]); } return o; }
  /** A mouth: several narrow bands of the same sound, added together. Each is [hertz, loudness, sharpness]. */
  mouth(o: Buf, bands: [Curve, number, number][], dry = 0) { const x = o.slice(); for (let i = 0; i < o.length; i++) o[i] *= dry; for (const [f, v, q] of bands) this.mix(o, this.filter(x.slice(), 'bp', f, q), v); return o; }
  mix(o: Buf, x: Buf, v = 1, t = 0) { const i0 = Math.round(t * this.sr), n = Math.min(x.length, o.length - i0); for (let i = 0; i < n; i++) o[i0 + i] += x[i] * v; return o; }
  drive(o: Buf, k: number) { const m = 1 / Math.tanh(k); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * k) * m; return o; }
  shape(o: Buf, f: (k: number) => number) { for (let i = 0; i < o.length; i++) o[i] *= f(i / o.length); return o; }
  /** Folds the last `x` seconds over the first, so that the end runs into the beginning. */
  loop(o: Buf, x: number): Buf { const m = Math.round(x * this.sr), n = o.length - m, out = o.slice(0, n) as Buf; for (let i = 0; i < m; i++) { const k = i / m; out[i] = o[i] * Math.sin(k * 1.5708) + o[n + i] * Math.cos(k * 1.5708); } return out; }
}
/** Loudness close to how it is heard: bass counts for less, the voice range for more. Loudest tenth of a second, or the mean of a loop. */
export function loudness(o: Float32Array, sr: number, mean = false) {
  const hp = new Svf(sr, 'hp', 90, 0.6), sh = new Svf(sr, 'hp', 1700, 0.6), hop = Math.max(1, Math.round(sr * 0.025)), e = new Float64Array(Math.ceil(o.length / hop) + 4); let all = 0;
  for (let i = 0; i < o.length; i++) { const x = o[i], y = hp.run(x) + 0.55 * sh.run(x); e[(i / hop) | 0] += y * y; all += y * y; } if (mean) return Math.sqrt(all / o.length); let top = 0; for (let i = 0; i < e.length - 3; i++) top = Math.max(top, e[i] + e[i + 1] + e[i + 2] + e[i + 3]); return Math.sqrt(top / (hop * 4));
}
/** Every sound leaves here equally loud; how loud it is played is decided in one place, in decibels. */
export function level(o: Buf, sr: number, loop = false) {
  let dc = 0; for (const x of o) dc += x; dc /= o.length; let peak = 1e-9; for (let i = 0; i < o.length; i++) { o[i] -= dc; peak = Math.max(peak, Math.abs(o[i])); }
  const g = Math.min(0.1 / Math.max(1e-9, loudness(o, sr, loop)), 0.95 / peak), fade = loop ? 0 : Math.min(o.length >> 2, Math.round(sr * 0.012)); for (let i = 0; i < o.length; i++) o[i] *= g; if (fade) { for (let i = 0; i < fade; i++) o[o.length - 1 - i] *= i / fade; o[0] = 0; } return o;
}
