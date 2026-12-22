import { Noise, clamp, lerp, mulberry32, smoothstep, type Rng } from '../core/math';
import { HALF, LOCATIONS, LOC } from '../data/locations';
import type { FogPaper, PreparedVale } from '../world/PreparedVale';
import type { WorldGen } from '../world/WorldGen';

/** The inked parchment map and its fog. Canvas pixels are about 2 per metre, +x right, +z down. */
const N = HALF * 2 + 1, W = N * 2, S = W / (HALF * 2), CELL = 32, COLS = 20;
const INK = '#33231a', PAPER = [232, 212, 168] as const;
const px = (v: number) => (v + HALF) * S;
type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

function canvas(size: number, h = size): [HTMLCanvasElement, Ctx] { const c = document.createElement('canvas'); c.width = size; c.height = h; return [c, c.getContext('2d')!]; }

// ---------------------------------------------------------------- fields (one value per metre)
/** Evaluate a smooth function every 4 m and interpolate the rest. */
function coarse(f: (x: number, z: number) => number): Float32Array {
  const m = (N - 1) / 4 + 1, g = new Float32Array(m * m), out = new Float32Array(N * N);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) g[j * m + i] = f(i * 4 - HALF, j * 4 - HALF);
  for (let j = 0; j < N; j++) {
    const b = Math.min(m - 2, j >> 2), v = j / 4 - b;
    for (let i = 0; i < N; i++) { const a = Math.min(m - 2, i >> 2), u = i / 4 - a, k = b * m + a, t = g[k] + (g[k + 1] - g[k]) * u, w = g[k + m] + (g[k + m + 1] - g[k + m]) * u; out[j * N + i] = t + (w - t) * v; }
  }
  return out;
}
/** Repeated box blur with clamped edges. */
function blur(src: Float32Array, r: number, passes: number): Float32Array {
  let a = src, b: Float32Array = new Float32Array(N * N); const q = 1 / (r * 2 + 1), acc = new Float32Array(N), c = (i: number) => (i < 0 ? 0 : i >= N ? N - 1 : i);
  for (let p = 0; p < passes; p++) {
    const t = new Float32Array(N * N);
    for (let j = 0; j < N; j++) { const o = j * N; let s = 0; for (let i = -r; i <= r; i++) s += a[o + c(i)]; for (let i = 0; i < N; i++) { t[o + i] = s * q; s += a[o + c(i + r + 1)] - a[o + c(i - r)]; } }
    acc.fill(0); for (let j = -r; j <= r; j++) { const o = c(j) * N; for (let i = 0; i < N; i++) acc[i] += t[o + i]; }
    for (let j = 0; j < N; j++) { const o = j * N, add = c(j + r + 1) * N, sub = c(j - r) * N; for (let i = 0; i < N; i++) { b[o + i] = acc[i] * q; acc[i] += t[add + i] - t[sub + i]; } }
    if (a === src) { a = b; b = new Float32Array(N * N); } else [a, b] = [b, a];
  }
  return a;
}
function gradient(h: Float32Array): Float32Array {
  const g = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, l = i ? k - 1 : k, r = i < N - 1 ? k + 1 : k, u = j ? k - N : k, d = j < N - 1 ? k + N : k; const a = h[r] - h[l], b = h[d] - h[u]; g[k] = Math.sqrt(a * a + b * b) / 2; }
  return g;
}
/** Signed distance to the shore in metres: positive on land, negative in water. */
function shore(gen: WorldGen): Float32Array {
  const wet = new Uint8Array(N * N), d = new Float32Array(N * N).fill(400), D = Math.SQRT2;
  for (let k = 0; k < N * N; k++) wet[k] = gen.h[k] < 0 ? 1 : 0;
  // Same rule as WorldGen.water, stamped along the river instead of searched per cell.
  for (const p of gen.river) { const r = p.w + 1; for (let z = Math.max(-204, Math.ceil(p.z - r)); z <= Math.min(-100, p.z + r); z++) for (let x = Math.ceil(p.x - r); x <= p.x + r; x++) { const k = (z + HALF) * N + x + HALF; if (Math.abs(x) <= HALF && (x - p.x) ** 2 + (z - p.z) ** 2 < r * r && p.y > gen.h[k]) wet[k] = 1; } }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i, w = wet[k]; if (wet[k - 1] !== w || wet[k + 1] !== w || wet[k - N] !== w || wet[k + N] !== w) d[k] = 0.5; }
  for (let j = 1; j < N; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; d[k] = Math.min(d[k], d[k - 1] + 1, d[k - N] + 1, d[k - N - 1] + D, d[k - N + 1] + D); }
  for (let j = N - 2; j >= 0; j--) for (let i = N - 2; i > 0; i--) { const k = j * N + i; d[k] = Math.min(d[k], d[k + 1] + 1, d[k + N] + 1, d[k + N + 1] + D, d[k + N - 1] + D); }
  for (let j = 0; j < N; j++) { d[j * N] = d[j * N + 1]; d[j * N + N - 1] = d[j * N + N - 2]; }
  for (let k = 0; k < N * N; k++) if (wet[k]) d[k] = -d[k];
  return blur(d, 1, 2);
}

// ---------------------------------------------------------------- shared parchment
interface Sheet extends FogPaper { rgb: Float32Array; edge: HTMLCanvasElement; grain: Float32Array }
let sheet: Sheet | null = null;
/** Blank paper used by both the map and the fog, so the two join without a seam. */
function parchment(): Sheet {
  if (sheet) return sheet;
  const n = new Noise(4099), r = mulberry32(71), rgb = new Float32Array(N * N * 3), blank = new Uint32Array(N * N), ink = new Uint32Array(N * N), grain = new Float32Array(65536);
  const [edge, ec] = canvas(N), id = ec.createImageData(N, N), e = id.data;
  for (let i = 0; i < 65536; i++) grain[i] = (r() + r() - 1) * 7;
  const mott = coarse((x, z) => n.fbm(x * 0.011, z * 0.011, 4) * 20 + n.at(x * 0.09, z * 0.09) * 3.5), foxed = coarse((x, z) => smoothstep(0.42, 0.75, n.at(x * 0.021 + 40, z * 0.021)) * 0.2), rag = coarse((x, z) => n.at(x * 0.06, z * 0.06) * 3.4 + n.at(x * 0.17, z * 0.17) * 2.2), broad = coarse((x, z) => n.at(x * 0.11 + 7, z * 0.11) * 1.6 + n.at(x * 0.034, z * 0.034 + 9) * 6);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, m = mott[k], f = foxed[k], R = lerp(PAPER[0] + m, 178, f), G = lerp(PAPER[1] + m * 1.05, 134, f), B = lerp(PAPER[2] + m * 1.15, 82, f);
    rgb[k * 3] = R; rgb[k * 3 + 1] = G; rgb[k * 3 + 2] = B;
    const d = Math.min(i, j, N - 1 - i, N - 1 - j) + rag[k] * 0.55, burnt = smoothstep(3.6, 1.2, d), a = Math.max(burnt * 0.92, 0.5 * Math.exp(-Math.max(0, d) / 13)), er = lerp(112, 52, burnt), eg = lerp(70, 35, burnt), eb = lerp(32, 22, burnt);
    e[k * 4] = er; e[k * 4 + 1] = eg; e[k * 4 + 2] = eb; e[k * 4 + 3] = a * 255;
    const g = grain[((j & 255) << 8) | (i & 255)] * 0.8, pr = clamp(lerp(R + g, er, a), 0, 255), pg = clamp(lerp(G + g, eg, a), 0, 255), pb = clamp(lerp(B + g, eb, a), 0, 255);
    blank[k] = 0xff000000 | (pb << 16) | (pg << 8) | pr; ink[k] = ((pb * 0.3) << 16) | ((pg * 0.33) << 8) | (pr * 0.4);
    rag[k] = rag[k] * 0.7 + broad[k] + g * 0.16;
  }
  ec.putImageData(id, 0, 0);
  return (sheet = { rgb, edge, blank, ink, rag, grain });
}

// ---------------------------------------------------------------- pen
/** Wobbly ink strokes and little drawings, all in canvas pixels. */
class Pen {
  constructor(readonly c: Ctx, readonly r: Rng) { c.lineCap = c.lineJoin = 'round'; }
  j(a: number) { return (this.r() - 0.5) * 2 * a; }
  /** Add one slightly bowed segment to the current path. */
  seg(x0: number, y0: number, x1: number, y1: number, w = 0.7) { this.c.moveTo(x0, y0); this.c.quadraticCurveTo((x0 + x1) / 2 + this.j(w), (y0 + y1) / 2 + this.j(w), x1 + this.j(w * 0.4), y1 + this.j(w * 0.4)); }
  lines(l: number[][], width = 1.2, col = INK, w = 0.7) { const c = this.c; c.beginPath(); for (const s of l) this.seg(s[0], s[1], s[2], s[3], w); c.lineWidth = width; c.strokeStyle = col; c.stroke(); }
  poly(p: Pt[], fill: string | null, width = 1.4, col = INK, w = 0.7) {
    const c = this.c; c.beginPath(); p.forEach(([x, y], i) => { if (!i) { c.moveTo(x, y); return; } const [a, b] = p[i - 1]; c.quadraticCurveTo((a + x) / 2 + this.j(w), (b + y) / 2 + this.j(w), x, y); }); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); } if (width) { c.lineWidth = width; c.strokeStyle = col; c.stroke(); }
  }
  dot(x: number, y: number, rx: number, ry: number, fill: string, width = 1.2) { const c = this.c; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = fill; c.fill(); if (width) { c.lineWidth = width; c.strokeStyle = INK; c.stroke(); } }
  /** Soft pale patch that lifts a drawing off the terrain. */
  clear(x: number, y: number, rx: number, ry: number, a = 0.75) { const c = this.c, g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(238,221,180,${a})`); g.addColorStop(0.6, `rgba(238,221,180,${a * 0.75})`); g.addColorStop(1, 'rgba(238,221,180,0)'); c.save(); c.translate(x, y); c.scale(rx, ry); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); }
  house(x: number, y: number, s: number, roof: string, flip = false) {
    const c = this.c; c.save(); c.translate(x, y); c.scale(flip ? -s : s, s); const a = 9, b = 13, h = 8, r = 8;
    this.poly([[a, 0], [a + b, -1], [a + b, -h - 1], [a, -h]], '#cdb487'); this.poly([[0, 0], [0, -h], [a / 2, -h - r], [a, -h], [a, 0]], '#efdfb6');
    this.poly([[a / 2 - 0.5, -h - r - 1], [a / 2 + b - 1, -h - r - 1.5], [a + b + 1.5, -h], [a + 1, -h + 0.8]], roof, 1.5); this.lines([[a / 2, -h - r - 1, -1.4, -h + 0.8]], 1.6);
    this.lines([[9, -13, 12, -8.5], [13, -14, 16, -9], [16.5, -14.5, 19.5, -9.5]], 0.7, '#33231a99'); this.poly([[3, 0], [3, -5], [6, -5], [6, 0]], '#4a3324', 0.8); this.poly([[14, -3.5], [14, -6], [17, -6], [17, -3.7]], '#4a3324', 0); this.poly([[14, -h - r - 0.5], [14, -h - r - 5], [17, -h - r - 5], [17, -h - r - 0.8]], '#bfa67d', 1.1); c.restore();
  }
  /** Round or square tower with battlements, a pointed roof or a broken top. */
  tower(x: number, y: number, w: number, h: number, top: 'cren' | 'cone' | 'broken', fill = '#e3d2ab', roof = '#5f6277') {
    const l = x - w / 2, r = x + w / 2, t = y - h; let p: Pt[];
    if (top === 'broken') p = [[l, y], [l, t + w * 0.2], [l + w * 0.25, t - w * 0.1], [l + w * 0.4, t + w * 0.35], [l + w * 0.65, t + w * 0.15], [l + w * 0.75, t + w * 0.75], [r, t + w * 0.65], [r, y]]; else p = [[l, y], [l, t], [r, t], [r, y]];
    this.poly(p, fill); this.c.fillStyle = 'rgba(70,46,40,.26)'; this.c.fillRect(x + w * 0.12, t + w * (top === 'broken' ? 0.7 : 0.1), w * 0.36, h - w * (top === 'broken' ? 0.7 : 0.1));
    if (top === 'cren') { const n = Math.max(2, Math.round(w / 5)), q = (w + 3) / (n * 2 - 1), o = l - 1.5, m: Pt[] = [[o, t + 3]]; for (let i = 0; i < n; i++) m.push([o + i * 2 * q, t - 3], [o + (i * 2 + 1) * q, t - 3], ...(i < n - 1 ? ([[o + (i * 2 + 1) * q, t], [o + (i * 2 + 2) * q, t]] as Pt[]) : [])); m.push([r + 1.5, t + 3]); this.poly(m, fill, 1.2, INK, 0.2); }
    if (top === 'cone') { this.poly([[l - 2, t + 1], [x, t - w * 1.35], [r + 2, t + 1]], roof); this.lines([[x + w * 0.1, t - w * 0.9, x + w * 0.25, t - 1]], 0.8); }
    if (h > w) this.lines([[x - w * 0.12, t + h * 0.35, x - w * 0.12, t + h * 0.35 + 4]], 1.8, INK, 0.1);
  }
  column(x: number, y: number, w: number, h: number, whole = false) { this.poly([[x - w / 2, y], [x - w / 2, y - h + (whole ? 0 : 2)], [x, y - h - (whole ? 0 : 1)], [x + w / 2, y - h + (whole ? 0 : 4)], [x + w / 2, y]], '#ecdfbd', 1.3, INK, 0.3); this.lines([[x + w * 0.18, y - 1, x + w * 0.18, y - h + 5]], 0.8, '#33231a99', 0.2); this.poly([[x - w * 0.8, y + 2], [x - w * 0.8, y - 1], [x + w * 0.8, y - 1], [x + w * 0.8, y + 2]], '#d9c79c', 1.1, INK, 0.2); if (whole) this.poly([[x - w * 0.8, y - h], [x - w * 0.8, y - h - 3], [x + w * 0.8, y - h - 3], [x + w * 0.8, y - h]], '#ecdfbd', 1.1, INK, 0.2); }
  stone(x: number, y: number, w: number, h: number, fill = '#cbbd9a') { this.poly([[x - w / 2, y], [x - w * 0.42, y - h * 0.7], [x - w * 0.1, y - h], [x + w * 0.35, y - h * 0.82], [x + w / 2, y]], fill, 1.3, INK, 0.5); this.lines([[x + w * 0.12, y - h * 0.75, x + w * 0.2, y - 1], [x + w * 0.3, y - h * 0.6, x + w * 0.34, y - 1]], 0.8); }
  tent(x: number, y: number, s: number, fill: string) { this.poly([[x - 9 * s, y], [x, y - 13 * s], [x + 3 * s, y]], '#efdfb6'); this.poly([[x, y - 13 * s], [x + 11 * s, y - 3 * s], [x + 3 * s, y]], fill); this.lines([[x - 3 * s, y, x - 0.6 * s, y - 8 * s], [x, y - 13 * s, x - 1.5 * s, y - 16 * s]], 1.1); }
  /** `fill` and `clear` are the local ground colour, solid and transparent, so the foot melts into the land. */
  mountain(x: number, y: number, w: number, h: number, [fill, clear]: string[]) {
    const top = x + this.j(w * 0.1), l = x - w / 2, r = x + w / 2, ly = y + this.j(1.5), ry = y + this.j(1.5), k = this.j(w * 0.06), sx = top + w * 0.05 + k, sy = y - h * 0.5, fx = x + w * 0.06 + k, c = this.c;
    const L: Pt[] = [[l, ly], [lerp(l, top, 0.38), y - h * 0.33 + this.j(1.5)], [lerp(l, top, 0.66), y - h * 0.7 + this.j(1.5)], [top, y - h]], R: Pt[] = [[lerp(top, r, 0.3), y - h * 0.72 + this.j(1.5)], [lerp(top, r, 0.62), y - h * 0.36 + this.j(1.5)], [r, ry]];
    const fade = (a: string, b: string) => { const g = c.createLinearGradient(0, y - h, 0, y + 1); g.addColorStop(0.6, a); g.addColorStop(1, b); c.fillStyle = g; c.fill(); };
    this.poly([...L, ...R], null, 0); fade(fill, clear); this.poly([[top, y - h], ...R, [fx, y], [sx - w * 0.07, y - h * 0.26], [sx, sy]], null, 0); fade('rgba(78,52,42,.28)', 'rgba(78,52,42,0)');
    c.beginPath(); for (const p of [[...L, ...R], [[top, y - h], [sx, sy], [sx - w * 0.07, y - h * 0.26], [fx, y - 2]] as Pt[]]) p.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
    const n = Math.max(3, Math.round(h / 6)), q: number[][] = []; for (let i = 1; i <= n; i++) { const t = i / (n + 1), ax = lerp(top, r, t * 0.92), ay = y - h * (1 - t * 0.94); q.push([ax - w * 0.02, ay + 2, ax - w * (0.05 + 0.05 * t), Math.min(y - 1, ay + h * (0.2 + this.r() * 0.16))]); } q.push([lerp(l, top, 0.5), y - h * 0.42, lerp(l, top, 0.52) + 1, y - h * 0.24]); this.lines(q, 0.9, '#33231acc');
  }
}

/** Pre-inked tree stamps: broadleaf, conifer and dead. */
function stamps(r: Rng) {
  const make = (n: number, f: (p: Pen, i: number) => void) => Array.from({ length: n }, (_, i) => { const [c, x] = canvas(30, 34); x.translate(15, 31); f(new Pen(x, r), i); return c; });
  const greens = ['#a5a866', '#97a062', '#b0ab6a', '#8f9a63'], firs = ['#7f8f65', '#8a9468', '#748563'];
  return {
    leaf: make(8, (p, i) => { const c = p.c, s = 0.88 + p.r() * 0.3; p.lines([[0, 0, 0, -6]], 2); const L = [[-4.6, -8, 4.6], [4.6, -8, 4.4], [0.4 + p.j(1), -12.5, 5.4]]; c.beginPath(); for (const [x, y, q] of L) { c.moveTo(x * s + q * s, y * s); c.arc(x * s, y * s, q * s, 0, 7); } c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke(); c.fillStyle = greens[i % 4]; c.fill(); c.fillStyle = 'rgba(52,48,30,.28)'; c.beginPath(); c.arc(4.8 * s, -7.4 * s, 3.9 * s, 0, 7); c.fill(); p.lines([[1, -8 * s, 4, -6.4 * s], [3, -10.5 * s, 6, -9 * s], [-5, -7 * s, -3, -5.6 * s]], 0.9); }),
    fir: make(6, (p, i) => { const s = 0.85 + p.r() * 0.35, w = 6.4 * s, h = 21 * s; p.lines([[0, 0, 0, -4]], 2); p.poly([[-w, -3], [-w * 0.45, -h * 0.42], [-w * 0.72, -h * 0.42], [-w * 0.22, -h * 0.72], [0, -h], [w * 0.22, -h * 0.72], [w * 0.72, -h * 0.42], [w * 0.45, -h * 0.42], [w, -3]], firs[i % 3], 1.3, INK, 0.4); p.lines([[1, -h * 0.75, 2.4, -h * 0.5], [1, -h * 0.45, 3.6, -5], [3, -h * 0.35, 5, -4.6]], 1); }),
    dead: make(5, p => { const h = 15 + p.r() * 5; p.lines([[0, 0, p.j(1.5), -h]], 1.7); p.lines([[0, -h * 0.4, -5.5, -h * 0.72], [0, -h * 0.55, 5.5, -h * 0.85], [-3, -h * 0.58, -3.4, -h * 0.86], [3, -h * 0.72, 6.4, -h * 0.66], [0, -h * 0.75, -2.6, -h * 1.05]], 1.1); }),
  };
}

// ---------------------------------------------------------------- places
const CLAY = '#b5694a', SLATE = '#77798a', THATCH = '#c39a52';
const PLACES: Record<string, (p: Pen) => void> = {
  // Each drawing is centred on its location. Offsets are pixels, half a metre each.
  overlook(p) { p.lines([[-15, 6, -13, -19], [15, 6, 13, -19]], 2.6); p.poly([[-19, -17], [0, -29], [19, -17]], SLATE); p.poly([[-8, 0], [-5, -11], [0, -14], [5, -11], [8, 0]], '#c98a3a', 1.5); p.lines([[0, -14, 0, -19], [0, 0, 0, 3]], 1.8); },
  village(p) {
    const H: [number, number, number, string, boolean][] = [[-10, 77, 0.95, THATCH, false], [-21, 91, 1.4, CLAY, false], [27, 94, 1, CLAY, true], [21, 117, 1.12, THATCH, true], [-29, 118, 1, THATCH, false], [-15, 127, 1.15, SLATE, false], [11, 134, 1.02, CLAY, true]];
    p.dot(0, -4, 15, 9, 'rgba(160,163,98,.55)', 0); p.poly([[-6, -1], [-5, -7], [5, -7], [6, -1]], '#cbbd9a', 1.2);
    for (const [x, z, s, roof, f] of H) p.house(x * 2 + (f ? 11 : -11) * s, (z - 108) * 2 + 8 * s, s, roof, f);

  },
  fold(p) { const q: number[][] = [], R: Pt[] = [[-18, -16], [20, -16], [26, 4], [12, 22], [-16, 18], [-22, 6]]; R.forEach(([x, y], i) => { const [a, b] = R[(i + 1) % 6]; q.push([x, y - 3, a, b - 3], [x, y, a, b]); for (let t = 0; t < 1; t += 0.34) q.push([lerp(x, a, t), lerp(y, b, t) - 6, lerp(x, a, t), lerp(y, b, t) + 2]); }); p.lines(q, 1.1); for (const [x, y] of [[-8, -3], [6, 3], [1, -9], [-4, 9]]) { p.lines([[x - 2, y, x - 2, y + 4], [x + 2, y, x + 2, y + 4]], 1); p.dot(x, y, 4, 2.8, '#f6ecd2', 1.1); p.dot(x + 4.4, y - 1, 1.5, 1.5, INK, 0); } p.house(18, 40, 0.95, THATCH); },
  graveyard(p) { const q: number[][] = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, b = ((i + 1) / 26) * 6.283, x = Math.sin(a) * 35, y = Math.cos(a) * 32; q.push([x, y + 2, x, y - 6]); if (i !== 14) q.push([x, y - 3, Math.sin(b) * 35, Math.cos(b) * 32 - 3]); } p.lines(q, 1.1); for (const [x, y] of [[-20, -12], [-10, -15], [6, -16], [17, -11], [-23, 2], [-12, -1], [7, -2], [-18, 16], [-7, 14]]) p.poly([[x - 3, y], [x - 3, y - 6], [x, y - 8.5], [x + 3, y - 6], [x + 3, y]], '#d8cba8', 1.2, INK, 0.3); p.house(6, 25, 0.95, SLATE); },
  camp(p) { p.tent(-9, 1, 1.05, THATCH); p.tent(12, 6, 0.85, '#8b9a74'); p.lines([[-4, 15, 4, 11], [-4, 11, 4, 15]], 1.6); p.poly([[-3, 11], [0, 4], [3, 11]], '#cf6a2e', 1); },
  den(p) { for (const [x, y, w, h] of [[-20, -6, 11, 18], [0, -14, 12, 22], [20, -5, 11, 17], [-26, 12, 10, 13], [25, 13, 10, 14]]) p.stone(x, y, w, h); p.poly([[-10, 12], [-7, 1], [0, -3], [7, 1], [10, 12]], '#33231a', 1.4); },
  elderwood(p) { p.lines([[-36, 20, 38, 20], [-32, 25, 33, 25]], 1.2); p.poly([[-14, 18], [-14, -10], [14, -10], [14, 18]], '#d9c79c'); p.poly([[-5, 18], [-5, 2], [0, -3], [5, 2], [5, 18]], '#33231a', 1.2); p.poly([[-18, -10], [0, -22], [18, -10]], '#ecdfbd'); for (const [x, y, h, w] of [[-28, 17, 28, 0], [-40, 13, 14, 0], [28, 17, 31, 1], [41, 14, 18, 0], [-24, 38, 11, 0], [26, 38, 15, 0]]) p.column(x, y, 6, h, !!w); p.lines([[20, 2, 24, -6], [14, -4, 19, -12], [-14, 4, -20, -4]], 1.1, '#5d6b3b'); },
  tower(p) { for (const [x, y] of [[-15, 6], [14, 7], [19, 3]]) p.stone(x, y, 8, 6); p.tower(0, 7, 17, 38, 'broken'); },
  stones(p) { for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 9) * 6.283 + 0.35; p.stone(Math.sin(a) * 22, Math.cos(a) * 16 + 4, 6.4, 13 + (i % 3) * 2.4, i === 5 ? '#8f8494' : '#cbbd9a'); } },
  mine(p) { p.poly([[-31, 9], [-23, -11], [-9, -25], [6, -27], [20, -14], [31, 9]], '#c9ae84'); p.lines([[-20, -4, -15, 5], [19, -8, 24, 4], [13, -17, 17, -9], [-14, -15, -17, -9]], 1); p.poly([[-9, 9], [-9, -7], [9, -7], [9, 9]], '#2a1c16', 1); p.lines([[-10, 9, -10, -8], [10, 9, 10, -8], [-13, -8, 13, -8]], 2.6, '#6b4526'); p.lines([[-4, 9, -9, 25], [4, 9, 3, 26], [-6, 13, 5, 13], [-8, 18, 5, 18], [-9, 23, 4, 23]], 1.2); p.poly([[11, 16], [13, 24], [22, 24], [24, 16]], '#a58a64'); p.dot(15, 26, 2, 2, '#e3d2ab'); p.dot(20.5, 26, 2, 2, '#e3d2ab'); },
  orefield(p) { p.stone(-13, 2, 14, 13, '#b5694a'); p.stone(10, -3, 17, 17, '#a85a42'); p.stone(2, 12, 12, 10, '#c07d58'); p.lines([[-23, 14, -13, 2], [-25, 5, -17, 0]], 1.3); },
  ferry(p) { p.house(9, -9, 0.95, THATCH); p.lines([[-24, 11, 6, 6], [-24, 16, 6, 11]], 1.6); p.lines([[-22, 11, -22, 21], [-15, 10, -15, 19], [-8, 8, -8, 17], [0, 7, 0, 16]], 1.6); p.poly([[-42, 14], [-38, 21], [-26, 21], [-22, 14]], '#a8794a'); p.lines([[-32, 14, -32, -4]], 1.4); p.poly([[-31, -4], [-31, 10], [-22, 9]], '#f0e3c1', 1.1); },
  chapel(p) { p.poly([[-2, 9], [24, 7], [24, -7], [-2, -6]], '#cdc3a6'); p.poly([[-2, -6], [5, -19], [12, -18], [9, -12], [16, -15], [27, -7]], '#77798a'); p.tower(-9, 10, 13, 25, 'cone'); p.lines([[-9, -35, -9, -42], [-12, -39, -6, -39]], 1.3); p.lines([[4, 2, 4, -3], [11, 2, 11, -3], [18, 1, 18, -3]], 1.9); p.lines([[-26, 12, -12, 13], [-6, 14, 12, 12], [15, 13, 32, 11], [-18, 18, 2, 18], [8, 18, 24, 17]], 1.4, '#2f4a56', 1.6); },
  marl(p) { const ring = (f: (y: number) => boolean) => { const l: [number, number][] = []; for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283, y = Math.cos(a) * 36; if (f(y) && Math.abs(Math.sin(a) * 42) + (y > 0 ? 0 : 99) > 7) l.push([Math.sin(a) * 42, y]); } for (const [x, y] of l) p.poly([[x - 2.7, y + 4], [x - 2.7, y - 7], [x, y - 11], [x + 2.7, y - 7], [x + 2.7, y + 4]], '#b98d57', 1.1, INK, 0.2); }; ring(y => y <= 0); p.house(-22, -4, 1.2, THATCH); p.tent(-21, 18, 0.9, CLAY); p.tent(20, 6, 0.95, CLAY); p.lines([[17, -20, 17, -42]], 1.5); p.poly([[17, -42], [30, -38], [17, -33]], '#a5402f'); ring(y => y > 0); p.lines([[-8, 41, -8, 22], [8, 41, 8, 22]], 2.6); },
  gate(p) { for (const q of [-1, 1]) p.tower(q * 14, 5, 9, 21, 'cren'); },
  castle(p) {
    const n = 10, rx = 74, ry = 56, base = 6, A = Array.from({ length: n }, (_, i): Pt => { const a = ((i + 0.5) / n) * 6.283; return [Math.sin(a) * rx, Math.cos(a) * ry + base]; });
    const wall = (i: number) => { const [x0, y0] = A[i], [x1, y1] = A[(i + 1) % n], h = 15, m = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 7)), t: Pt[] = []; for (let k = 0; k < m; k++) { const f = (q: number): Pt => [lerp(x0, x1, q / m), lerp(y0, y1, q / m)]; const [a, b] = f(k), [c, d] = f(k + 0.5), [e, g] = f(k + 1); t.push([a, b - h - 3], [c, d - h - 3], [c, d - h], [e, g - h]); } p.poly([[x0, y0], ...t, [x1, y1]], y0 + y1 < base * 2 ? '#cfbd97' : '#e3d2ab', 1.3, INK, 0.2); };
    p.dot(0, 10, 66, 48, 'rgba(214,196,158,.85)', 0); for (let i = 2; i < 7; i++) wall(i); for (let i = 3; i < 7; i++) p.tower(A[i][0], A[i][1] + 2, 13, 25, 'cren', '#d6c49c');
    // The keep, its flanking towers and the ninth bell's belfry.
    p.tower(0, 4, 24, 82, 'cren', '#dccba4'); p.poly([[-7, -52], [-7, -65], [0, -71], [7, -65], [7, -52]], '#33231a', 1.2); p.poly([[-4.5, -53], [-3, -60], [0, -62], [3, -60], [4.5, -53]], '#d08d3a', 1); p.poly([[-14, -80], [0, -100], [14, -80]], '#5f5a78');
    p.poly([[-25, 16], [-25, -18], [25, -18], [25, 16]], '#e9d9b3'); p.poly([[-28, -17], [-19, -33], [19, -33], [28, -17]], '#686582'); p.lines([[-14, -31, -18, -19], [-4, -31, -5, -19], [7, -31, 9, -19], [16, -31, 21, -19]], 0.8, '#33231aaa'); for (const q of [-1, 1]) p.tower(q * 27, 20, 13, 44, 'cone', '#e3d2ab', '#5f5a78'); p.poly([[-6, 16], [-6, 4], [0, -2], [6, 4], [6, 16]], '#33231a', 1.2); p.lines([[-14, 0, -14, -7], [14, 0, 14, -7]], 2.2);
    wall(1); wall(7); wall(0); wall(8); for (const i of [2, 7, 1, 8]) p.tower(A[i][0], A[i][1] + 2, 14, 28, 'cren'); wall(9);
    for (const q of [-1, 1]) p.tower(q * 13, 68, 13, 34, 'cren'); p.poly([[-7, 68], [-7, 46], [7, 46], [7, 68]], '#d6c49c'); p.poly([[-5, 68], [-5, 56], [0, 51], [5, 56], [5, 68]], '#33231a', 1);
  },
};
/** Pixel radius around a drawing kept free of trees, hills and tufts. */
const ROOM: Record<string, number> = { village: 84, castle: 100, marl: 52, elderwood: 54, graveyard: 44, mine: 42, den: 38, fold: 40, chapel: 36, tower: 30, stones: 32, overlook: 30, camp: 30, ferry: 32, orefield: 30, gate: 26, crossing: 30, falls: 34 };

// ---------------------------------------------------------------- the map
export function paperForFog(): FogPaper { return parchment(); }

export function cachedMap(cache: PreparedVale) {
  const [cv, c] = canvas(W);
  c.putImageData(new ImageData(cache.pixels, W, W), 0, 0);
  return cv;
}

export function drawMap(gen: WorldGen): HTMLCanvasElement {
  const { rgb: paper, edge, grain } = parchment(), noise = new Noise(gen.seed ^ 0x51f), r = mulberry32(gen.seed ^ 0x9be11), [cv, c] = canvas(W);
  const h1 = blur(gen.h, 1, 2), h3 = blur(gen.h, 3, 2), h8 = blur(h3, 8, 1), g3 = gradient(h3), g8 = gradient(h8), sd = shore(gen), wob = coarse((x, z) => noise.at(x * 0.07, z * 0.07)), at = (f: Float32Array, x: number, z: number) => f[clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)];

  // Washes and hillshade, one sample per metre.
  const land = new Float32Array(N * N * 3), splat = gen.splat; let R = 0, G = 0, B = 0; const mix = (a: number, b: number, d: number, t: number) => { R += (a - R) * t; G += (b - G) * t; B += (d - B) * t; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, d = sd[k]; R = paper[k * 3]; G = paper[k * 3 + 1]; B = paper[k * 3 + 2];
    if (d < 0) { const t = Math.exp(d / 5); mix(lerp(136, 92, t), lerp(162, 124, t), lerp(166, 138, t), 0.86); }
    else {
      const f = splat[k * 4 + 1] / 255, b = splat[k * 4 + 2] / 255; mix(147, 152, 92, f * 0.4); mix(176, 144, 110, smoothstep(30, 72, h3[k]) * 0.45); mix(112, 94, 138, b * 0.56);
      const l = i ? k - 1 : k, e = i < N - 1 ? k + 1 : k, u = j ? k - N : k, w = j < N - 1 ? k + N : k, gx = (h1[e] - h1[l]) * 0.5, gz = (h1[w] - h1[u]) * 0.5, s = ((gx + gz) * 0.55 + 0.63) / Math.sqrt(1 + gx * gx + gz * gz) / 0.63 - 1;
      if (s < 0) mix(88, 58, 46, Math.min(0.46, -s * 0.52)); else mix(250, 238, 206, Math.min(0.5, s * 0.5));
      if (d < 5) mix(140, 106, 68, (1 - d / 5) * 0.34);
    }
    land[k * 3] = R; land[k * 3 + 1] = G; land[k * 3 + 2] = B;
  }

  // Full resolution: contours, shoreline, ripples and paper grain.
  const id = c.createImageData(W, W), out = new Uint32Array(id.data.buffer), I = new Int32Array(W), U = new Float32Array(W); for (let i = 0; i < W; i++) { const f = Math.min(N - 1.001, (i + 0.5) / S); I[i] = f | 0; U[i] = f - I[i]; }
  for (let y = 0; y < W; y++) {
    const o = I[y] * N, v = U[y], gr = (y & 255) << 8;
    for (let x = 0; x < W; x++) {
      const u = U[x], k = o + I[x], a = (1 - u) * (1 - v), b = u * (1 - v), e = (1 - u) * v, f = u * v, p = k * 3, q = p + N * 3;
      let cr = land[p] * a + land[p + 3] * b + land[q] * e + land[q + 3] * f, cg = land[p + 1] * a + land[p + 4] * b + land[q + 1] * e + land[q + 4] * f, cb = land[p + 2] * a + land[p + 5] * b + land[q + 2] * e + land[q + 5] * f;
      const w = wob[k], d = sd[k] * a + sd[k + 1] * b + sd[k + N] * e + sd[k + N + 1] * f + w * 0.5; let t = 0;
      if (d > 0) { const s = g3[k]; if (s > 0.05 && s < 1.5) { const l = (h3[k] * a + h3[k + 1] * b + h3[k + N] * e + h3[k + N + 1] * f) / 4, n = Math.round(l), m = (Math.abs(l - n) * 4) / s; if (m < 0.75) t = (m < 0.3 ? 1 : (0.75 - m) / 0.45) * (n % 4 ? 0.3 : 0.5) * (s > 1 ? (1.5 - s) * 2 : 1); } }
      else if (d > -14) { for (let n = 0; n < 3; n++) { const m = Math.abs(d + 3.1 + n * 3.6 + n * w); if (m < 0.8) t = Math.max(t, (m < 0.3 ? 1 : (0.8 - m) * 2) * (0.62 - n * 0.17) * (w + 0.55 - n * 0.22 > 0 ? 1 : 0.12)); } }
      if (t) { const n = d > 0; cr += ((n ? 92 : 38) - cr) * t; cg += ((n ? 60 : 62) - cg) * t; cb += ((n ? 38 : 78) - cb) * t; }
      const m = Math.abs(d) - 0.35 - w * 0.3; if (m < 0.7) { t = m < 0 ? 0.9 : (0.7 - m) * 1.28; cr += (40 - cr) * t; cg += (34 - cg) * t; cb += (36 - cb) * t; }
      const n = grain[gr | (x & 255)]; cr += n; cg += n; cb += n;
      out[y * W + x] = 0xff000000 | ((cb < 0 ? 0 : cb > 255 ? 255 : cb) << 16) | ((cg < 0 ? 0 : cg > 255 ? 255 : cg) << 8) | (cr < 0 ? 0 : cr > 255 ? 255 : cr);
    }
  }
  c.putImageData(id, 0, 0);

  const pen = new Pen(c, r), rooms = LOCATIONS.filter(l => ROOM[l.id]).map(l => [l.x, l.z, ROOM[l.id] / S]), free = (x: number, z: number, m = 0) => rooms.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + m) ** 2), causeway = (x: number, z: number, m: number) => Math.abs(x - 14) < m && z < -120 && z > -200;
  const tint = (x: number, z: number, lift: number) => { const k = (clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)) * 3; const q = [0, 1, 2].map(i => Math.round(lerp(land[k + i], [240, 224, 188][i], lift))).join(); return [`rgb(${q})`, `rgba(${q},0)`]; };

  // Everything that stands up is sorted by its foot, so nearer drawings overlap farther ones.
  const stand: { y: number; f: () => void }[] = [], rocky = new Uint8Array(81 * 81), rock = (x: number, z: number) => clamp(Math.round((z + HALF) / 8), 0, 80) * 81 + clamp(Math.round((x + HALF) / 8), 0, 80), T = stamps(r);
  for (let z = -HALF + 14; z < HALF + 6; z += 15) for (let x = -HALF - 2; x < HALF + 8; x += 21) {
    const X = x + (Math.round((z + HALF) / 15) & 1) * 10 + pen.j(5), Z = z + pen.j(4), q = r(), rim = Math.max(Math.abs(X), Math.abs(Z)) > 246, h = at(h8, X, Z - 5), s = at(g8, X, Z - 5); if (h < (rim ? 19 : 41) || (s < 0.3 && h < 60) || at(sd, X, Z) < 9 || at(sd, X, Z - 9) < 7 || gen.roadDistance(X, Z) < 13 || !free(X, Z, 9) || causeway(X, Z, 18)) continue;
    const H = clamp(16 + (h - 38) * 0.45 + q * q * 24, 16 + q * 7, 60), w = H * (1.15 + r() * 0.35); stand.push({ y: Z, f: () => pen.mountain(px(X), px(Z), w, H, tint(X, Z, 0.42)) });
    for (let b = 0; b < H / S; b += 5) for (let a = -1; a <= 1; a++) rocky[rock(X + (a * w) / S / 3, Z - b)] = 1;
  }
  stand.push({ y: -187, f: () => pen.mountain(px(265), px(-187), 62, 44, tint(280, -187, 0.42)) }); // the river's spring
  const isRocky = (x: number, z: number) => rocky[rock(x, z)] === 1, tufts: number[][] = [];
  for (let z = -HALF + 6; z < HALF - 2; z += 7) for (let x = -HALF + 4; x < HALF - 3; x += 8) {
    const X = x + (((z + HALF) / 7) & 1) * 4 + pen.j(2.6), Z = z + pen.j(2.2), q = r(), v = (r() * 40) | 0; if (at(sd, X, Z) < 5 || at(sd, X, Z - 6) < 2 || at(g3, X, Z) > 1.15 || gen.roadDistance(X, Z) < 6.5 || gen.roadDistance(X, Z - 6) < 4 || !free(X, Z) || causeway(X, Z, 9)) continue;
    const { forest, blight } = gen.splatAt(X, Z), stony = isRocky(X, Z);
    if (forest > 0.3 + q * 0.42 && !(stony && q > 0.3)) { const set = blight > 0.3 + q * 0.25 ? T.dead : at(h3, X, Z) > 27 + v * 0.2 || Z < -70 ? T.fir : T.leaf, s = set[v % set.length]; stand.push({ y: Z, f: () => c.drawImage(s, Math.round(px(X)) - 15, Math.round(px(Z)) - 31) }); }
    else if (blight > 0.35 && q < 0.16 && !stony) { const s = T.dead[v % 5]; stand.push({ y: Z, f: () => c.drawImage(s, Math.round(px(X)) - 15, Math.round(px(Z)) - 31) }); }
    else if (q > 0.88 && !stony) { const a = px(X), b = px(Z); tufts.push([a, b, a - 3, b - 4], [a + 1, b, a + 1, b - 6], [a + 2, b, a + 5, b - 4]); }
  }

  // Hachures run downhill on steep faces the hill glyphs do not cover.
  const hach: number[][] = [];
  for (let z = -HALF + 6; z < HALF - 6; z += 3) for (let x = -HALF + 6; x < HALF - 6; x += 3) { const X = x + pen.j(1.3), Z = z + pen.j(1.3), k = Math.round(Z + HALF) * N + Math.round(X + HALF), s = g3[k]; if (s < 0.72 || sd[k] < 1.5 || isRocky(X, Z)) continue; const gx = (h3[k - 1] - h3[k + 1]) / (2 * s), gz = (h3[k - N] - h3[k + N]) / (2 * s), l = 2.6 + Math.min(s, 2) * 1.6, a = px(X), b = px(Z); hach.push([a - gx * l, b - gz * l, a + gx * l, b + gz * l]); }
  pen.lines(hach, 0.95, 'rgba(58,38,28,.6)', 0.5); pen.lines(tufts, 0.9, 'rgba(70,62,34,.7)', 0.3);

  // Current lines on the river, small waves on the lake.
  const flow: number[][] = [], rv = gen.river; for (let i = 2; i < rv.length - 5; i += 4) { const o = pen.j(rv[i].w * 0.32) * S; flow.push([px(rv[i].x), px(rv[i].z) + o, px(rv[i + 3].x), px(rv[i + 3].z) + o]); }
  for (let z = -100; z < 300; z += 11) for (let x = -230; x < -60; x += 15) { const X = x + pen.j(5), Z = z + pen.j(3.5); if (at(sd, X, Z) > -13 || Math.hypot(X + 140, Z - 6) < 21) continue; const a = px(X), b = px(Z); flow.push([a - 6, b, a, b - 2.4], [a, b - 2.4, a + 6, b]); } pen.lines(flow, 1.2, 'rgba(42,70,86,.6)', 1);

  // Roads: a pale bed so they read over any wash, then bronze-brown dashes.
  const roads: { w: number; p: Pt[] }[] = []; let last = gen.roadPts[0]; for (const q of gen.roadPts) { if (!roads.length || q.w !== last.w || Math.hypot(q.x - last.x, q.z - last.z) > 4) roads.push({ w: q.w, p: [] }); roads[roads.length - 1].p.push([px(q.x), px(q.z)]); last = q; }
  roads.push({ w: 3.4, p: [[px(14), px(-187)], [px(14), px(-197)]] });
  const trace = (p: Pt[]) => { c.beginPath(); p.forEach(([x, y], i) => { if (!i) c.moveTo(x, y); else if (i % 4 === 0 || i === p.length - 1) c.lineTo(x, y); }); };
  for (const [col, wide, dash] of [['rgba(92,58,30,.5)', 6.6, []], ['#f1dfb2', 4.6, []], ['#7d3f12', 3.1, [10, 5.5]]] as [string, number, number[]][]) for (const { w, p } of roads) { const faint = w < 1.5; if (faint && !dash.length) continue; trace(p); c.setLineDash(faint ? [2, 6] : dash); c.lineWidth = faint ? 2 : wide + (w - 2.6) * 0.9; c.strokeStyle = col; c.lineCap = dash.length && !faint ? 'butt' : 'round'; c.stroke(); } c.setLineDash([]); c.lineCap = 'round';

  // Bridges wherever a road crosses water, plus the causeway over the gorge.
  const bridge = (x0: number, z0: number, x1: number, z1: number, wide: number, fill: string) => { const L = Math.hypot(x1 - x0, z1 - z0) * S, w = wide / 2; c.save(); c.translate(px(x0), px(z0)); c.rotate(Math.atan2(z1 - z0, x1 - x0)); c.fillStyle = 'rgba(30,24,28,.35)'; c.fillRect(0, -w + 3, L, wide + 1); pen.poly([[0, -w], [L, -w], [L, w], [0, w]], fill, 0); const q: number[][] = []; for (let x = 4; x < L - 2; x += 5) q.push([x, -w, x, w]); pen.lines(q, 0.9, 'rgba(51,35,26,.6)', 0.3); pen.lines([[-5, -w - 4, 0, -w], [0, -w, L, -w], [L, -w, L + 5, -w - 4], [-5, w + 4, 0, w], [0, w, L, w], [L, w, L + 5, w + 4]], 2.4, INK, 0.5); c.restore(); };
  let run: typeof gen.roadPts = []; for (const q of gen.roadPts) { if (at(sd, q.x, q.z) < 0) { run.push(q); continue; } if (run.length > 5) { const a = run[0], b = run[run.length - 1], l = Math.hypot(b.x - a.x, b.z - a.z), ex = ((b.x - a.x) / l) * 3, ez = ((b.z - a.z) / l) * 3; if (l > 5) bridge(a.x - ex, a.z - ez, b.x + ex, b.z + ez, 11, '#c79a5c'); } run = []; }
  bridge(14, -139, 14, -188, 13, '#e3d2ab');

  // The Weeping Stair, where the river drops into the lake.
  const fx = px(-102), fy = px(-101); pen.poly([[fx - 10, fy], [fx + 10, fy], [fx + 12, fy + 24], [fx - 13, fy + 24]], '#e9ebdf', 0); pen.lines([-8, -4, 0, 4, 8].map((o, i) => [fx + o, fy + 1 + (i % 2) * 3, fx + o * 1.25, fy + 22 - (i % 2) * 4]), 1.2, '#3f6070'); pen.lines([[fx - 11, fy - 1, fx - 14, fy + 25], [fx + 11, fy - 1, fx + 13, fy + 25]], 2.2); for (const [a, b] of [[-14, 27], [-5, 30], [5, 29], [13, 26]]) pen.dot(fx + a, fy + b, 5, 3, '#eef0e4', 1);

  for (const [id2, f] of Object.entries(PLACES)) { const l = LOC[id2], q = ROOM[id2], x = px(l.x), y = px(l.z); stand.push({ y: l.z + 6, f: () => { c.save(); c.translate(x, y); if (id2 !== 'chapel' && id2 !== 'gate' && id2 !== 'village' && id2 !== 'ferry') pen.clear(0, 0, q, q * 0.85, 0.6); f(pen); c.restore(); } }); }
  stand.sort((a, b) => a.y - b.y); for (const s of stand) s.f();
  c.imageSmoothingEnabled = true; c.drawImage(edge, 0, 0, W, W);
  return cv;
}

// ---------------------------------------------------------------- the fog
/** Opaque blank parchment (641 px) with inky, ragged holes where the player has been. */
export function drawFog(seen: number[], discovered: string[], paper?: FogPaper): HTMLCanvasElement {
  const { blank, ink, rag } = paper ?? parchment(), [cv, c] = canvas(N), id = c.createImageData(N, N), out = new Uint32Array(id.data.buffer), cells = new Uint8Array(COLS * COLS), Q = 4, m = (N - 1) / Q + 1, start = new Float32Array(m * m).fill(30); let d = start;
  for (const s of seen) if (s >= 0 && s < COLS * COLS) cells[s] = 1;
  // Distance in metres outside the revealed area, sampled every 4 m.
  for (let s = 0; s < COLS * COLS; s++) if (cells[s]) {
    const x0 = (s % COLS) * CELL, z0 = ((s / COLS) | 0) * CELL, i1 = Math.min(m - 1, (x0 + CELL + 28) / Q), j1 = Math.min(m - 1, (z0 + CELL + 28) / Q);
    for (let j = Math.max(0, (z0 - 28) / Q); j <= j1; j++) for (let i = Math.max(0, (x0 - 28) / Q); i <= i1; i++) { const x = i * Q, z = j * Q, a = Math.max(x0 - x, x - x0 - CELL, 0), b = Math.max(z0 - z, z - z0 - CELL, 0), e = a || b ? Math.sqrt(a * a + b * b) : -Math.min(x - x0, x0 + CELL - x, z - z0, z0 + CELL - z) - 10, k = j * m + i; if (e < d[k]) d[k] = e; }
  }
  // Two small blurs round the corners of the grid cells; discovered circles are already round.
  for (let p = 0; p < 4; p++) { const o = new Float32Array(m * m), st = p & 1 ? m : 1; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = j * m + i, c1 = p & 1 ? j : i, a = c1 > 0 ? st : 0, b = c1 < m - 1 ? st : 0, a2 = c1 > 1 ? st * 2 : a, b2 = c1 < m - 2 ? st * 2 : b; o[k] = (d[k] + d[k - a] + d[k + b] + d[k - a2] + d[k + b2]) / 5; } d = o; }
  for (const n of discovered) { const l = LOC[n]; if (!l) continue; const R = l.r * 1.2 + 6, x0 = l.x + HALF, z0 = l.z + HALF; for (let j = Math.max(0, Math.floor((z0 - R - 28) / Q)); j <= Math.min(m - 1, (z0 + R + 28) / Q); j++) for (let i = Math.max(0, Math.floor((x0 - R - 28) / Q)); i <= Math.min(m - 1, (x0 + R + 28) / Q); i++) { const e = Math.hypot(i * Q - x0, j * Q - z0) - R, k = j * m + i; if (e < d[k]) d[k] = e; } }
  out.set(blank);
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
    const k = j * m + i, a = d[k], b = d[k + 1], e = d[k + m], f = d[k + m + 1]; if (Math.min(a, b, e, f) > 29) continue; const clear = Math.max(a, b, e, f) < -12, X = i === m - 2 ? Q + 1 : Q, Y = j === m - 2 ? Q + 1 : Q;
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
      const o = (j * Q + y) * N + i * Q + x; if (clear) { out[o] = 0; continue; }
      const u = x / Q, v = y / Q, t = a + (b - a) * u, w = e + (f - e) * u, q = t + (w - t) * v + rag[o]; if (q <= 2) { out[o] = 0; continue; } if (q >= 17) continue;
      // Alpha rises over about 5 m; the ink bleeds a little further into the blank paper.
      const al = q >= 7 ? 1 : (q - 2) / 5, s = q >= 7 ? (17 - q) / 10 : 1, z = s * s * 0.62, P = blank[o], K = ink[o], y1 = 1 - z;
      out[o] = ((al * al * (3 - 2 * al) * 255) << 24) | (((P >> 16 & 255) * y1 + (K >> 16 & 255) * z) << 16) | (((P >> 8 & 255) * y1 + (K >> 8 & 255) * z) << 8) | ((P & 255) * y1 + (K & 255) * z);
    }
  }
  c.putImageData(id, 0, 0);
  return cv;
}
