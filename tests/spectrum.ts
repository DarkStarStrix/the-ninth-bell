/** Magnitudes of the loudest stretch of a sound. Returns [power per bin, hertz per bin]. */
export function spectrum(x: Float32Array, sr: number, size = 32768): [Float64Array, number] {
  const n = size, re = new Float64Array(n), im = new Float64Array(n), len = Math.min(n, x.length); let best = 0, top = -1; const hop = Math.max(1, len >> 2);
  for (let s = 0; s + len <= x.length; s += hop) { let e = 0; for (let i = s; i < s + len; i += 4) e += x[i] * x[i]; if (e > top) { top = e; best = s; } } for (let i = 0; i < len; i++) re[i] = x[best + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / len));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let s = 2; s <= n; s <<= 1) { const a = (-2 * Math.PI) / s, wr = Math.cos(a), wi = Math.sin(a), h = s >> 1; for (let i = 0; i < n; i += s) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  const P = new Float64Array(n >> 1); for (let i = 1; i < P.length; i++) P[i] = re[i] * re[i] + im[i] * im[i]; return [P, sr / n];
}
/** The strongest pitch: hertz, and the share of all the sound that lies within a quarter tone of it. */
export function strongest(P: Float64Array, hz: number, from = 40, to = 6000) {
  let b = 0, all = 0; for (let i = 0; i < P.length; i++) { all += P[i]; const f = i * hz; if (f >= from && f <= to && P[i] > P[b]) b = i; } const l = Math.log(P[b - 1] + 1e-30), c = Math.log(P[b] + 1e-30), r = Math.log(P[b + 1] + 1e-30), f = (b + (l - r) / (2 * (l - 2 * c + r) || 1)) * hz; let near = 0; for (let i = Math.floor((f * 0.971) / hz); i <= Math.ceil((f * 1.029) / hz); i++) near += P[i] ?? 0; return { f, share: near / all };
}
export const toMidi = (f: number) => 69 + 12 * Math.log2(f / 440);
