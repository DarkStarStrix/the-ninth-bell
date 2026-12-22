/** Floor plans made of overlapping shapes instead of tiles. Pure numbers: no engine, so maps can be tested. Angles are in degrees, 0 to the south and 90 to the east. */
interface Common { /** Floor height. */ y: number; /** Room above the floor at its highest. */ h: number; /** Lowest part of the roof, as a share of `h`: 1 is flat, less is a vault. */ spring?: number }
export type Shape = Common & (
  | { k: 'disc'; x: number; z: number; r: number }
  | { k: 'box'; x: number; z: number; w: number; d: number; ry?: number }
  /** A passage through points of x, z and floor height. */
  | { k: 'path'; p: [number, number, number][]; w: number }
  /** Part of a ring. The floor runs from `y` at the first angle to `y1` at the last. */
  | { k: 'arc'; x: number; z: number; r: number; w: number; a0: number; a1: number; y1?: number });
export interface Plan { /** Places to stand. */ floors: Shape[]; /** Drops. A floor over a pit is a ledge or a bridge. */ pits?: Shape[]; /** Rock left standing inside a room. */ solids?: Shape[]; /** How softly rooms run into each other, in metres; 0 keeps every corner. */ round?: number; /** Heights are blended over this distance where shapes overlap; 0 gives the last shape listed the floor to itself. */ blend?: number }
export interface Seg { ax: number; az: number; bx: number; bz: number; /** Unit vector into the rock. */ nx: number; nz: number }
const RAD = Math.PI / 180, clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Signed distance to a shape (negative inside) and its floor height at the nearest point. */
function probe(s: Shape, x: number, z: number, out: { d: number; y: number }) {
  out.y = s.y;
  if (s.k === 'disc') out.d = Math.hypot(x - s.x, z - s.z) - s.r;
  else if (s.k === 'box') { let dx = x - s.x, dz = z - s.z; if (s.ry) { const c = Math.cos(s.ry * RAD), n = Math.sin(s.ry * RAD); [dx, dz] = [dx * c - dz * n, dx * n + dz * c]; } const a = Math.abs(dx) - s.w / 2, b = Math.abs(dz) - s.d / 2; out.d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)); }
  else if (s.k === 'path') { let best = 1e9; for (let i = 0; i < s.p.length - 1; i++) { const [ax, az, ay] = s.p[i], [bx, bz, by] = s.p[i + 1], ux = bx - ax, uz = bz - az, t = clamp01(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)), d = Math.hypot(x - ax - ux * t, z - az - uz * t); if (d < best) { best = d; out.y = ay + (by - ay) * t; } } out.d = best - s.w / 2; }
  else { const mid = (s.a0 + s.a1) / 2, half = (s.a1 - s.a0) / 2, dx = x - s.x, dz = z - s.z, q = Math.hypot(dx, dz); let a = Math.atan2(dx, dz) / RAD - mid; a -= Math.round(a / 360) * 360; const t = Math.max(-half, Math.min(half, a)), e = (t + mid) * RAD; out.d = Math.abs(a) <= half ? Math.abs(q - s.r) - s.w / 2 : Math.hypot(dx - Math.sin(e) * s.r, dz - Math.cos(e) * s.r) - s.w / 2; out.y = s.y + ((s.y1 ?? s.y) - s.y) * ((t + half) / (2 * half)); }
}
const P = { d: 0, y: 0 };
export class Field {
  readonly box: [number, number, number, number]; private pits: Shape[]; private solids: Shape[]; private R: number; private B: number;
  constructor(readonly plan: Plan) {
    this.pits = plan.pits ?? []; this.solids = plan.solids ?? []; this.R = plan.round ?? 0; this.B = plan.blend ?? 0; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const add = (x: number, z: number, r: number) => { a = Math.min(a, x - r); b = Math.min(b, z - r); c = Math.max(c, x + r); d = Math.max(d, z + r); };
    for (const s of [...plan.floors, ...this.pits]) if (s.k === 'disc') add(s.x, s.z, s.r); else if (s.k === 'box') add(s.x, s.z, Math.hypot(s.w, s.d) / 2); else if (s.k === 'path') s.p.forEach(q => add(q[0], q[1], s.w / 2)); else add(s.x, s.z, s.r + s.w / 2); this.box = [Math.floor(a) - 3, Math.floor(b) - 3, Math.ceil(c) + 3, Math.ceil(d) + 3];
  }
  private of(L: Shape[], x: number, z: number) { let m = 1e9; const k = this.R; for (const s of L) { probe(s, x, z, P); if (!k) m = Math.min(m, P.d); else { const h = Math.max(0, k - Math.abs(m - P.d)) / k; m = Math.min(m, P.d) - h * h * k * 0.25; } } return m; }
  /** Distance to the edge of standing ground: negative on it. */
  edge(x: number, z: number) { let d = this.of(this.plan.floors, x, z); for (const s of this.solids) { probe(s, x, z, P); d = Math.max(d, -P.d); } return d; }
  pit(x: number, z: number) { return this.pits.length ? this.of(this.pits, x, z) : 1e9; }
  /** Distance to rock: negative anywhere air is, over a drop as well. */
  rock(x: number, z: number) { let d = Math.min(this.of(this.plan.floors, x, z), this.pit(x, z)); for (const s of this.solids) { probe(s, x, z, P); d = Math.max(d, -P.d); } return d; }
  /** Height of the standing ground, whether or not (x, z) is over it. */
  level(x: number, z: number) {
    const B = this.B; let sum = 0, w = 0, near = 1e9, ny = 0; for (const s of this.plan.floors) { probe(s, x, z, P); if (!B) { if (P.d <= 0.001) { near = -1e9; ny = P.y; } } else if (P.d < B) { const q = (B - P.d) ** 3; sum += q * P.y; w += q; } if (P.d < near) { near = P.d; ny = P.y; } } return w ? sum / w : ny;
  }
  floor(x: number, z: number) { if (this.pits.length && this.of(this.plan.floors, x, z) > 0) for (const s of this.pits) { probe(s, x, z, P); if (P.d < 0) return P.y; } return this.level(x, z); }
  roof(x: number, z: number) {
    let sum = 0, w = 0, near = 1e9, ny = 0; const B = 1.6, each = (s: Shape, k: number) => { probe(s, x, z, P); const v = s.spring ?? 0.55, R = s.k === 'disc' ? s.r : s.k === 'box' ? Math.min(s.w, s.d) / 2 : s.w / 2, t = clamp01(-P.d / R), top = P.y + s.h * (v + (1 - v) * Math.sqrt(1 - (1 - t) ** 2)); if (P.d < B) { const q = (B - P.d) ** 2 * k * (s.h * s.h); sum += q * top; w += q; } if (P.d < near) { near = P.d; ny = top; } };
    for (const s of this.plan.floors) each(s, 1); for (const s of this.pits) each(s, 4); return w ? sum / w : ny;
  }
  /** Too steep, too near the rock, or over a drop. */
  blocked(x: number, z: number, margin = 0.5) { if (this.edge(x, z) > -margin) return true; const y = this.level(x, z); for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (Math.abs(this.level(x + a, z + b) - y) > 0.62) return true; return false; }
  /** Cuts the plane along f = 0 on a one metre grid. Returns the outline as chains of segments, and what lies inside as polygons. */
  static *cut(f: (x: number, z: number) => number, [x0, z0, x1, z1]: [number, number, number, number], step = 1): Generator<void, { chains: Seg[][]; polys: [number, number][][] }> {
    const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step), v = new Float32Array((nx + 1) * (nz + 1)), polys: [number, number][][] = [], next = new Map<string, { b: string; ax: number; az: number; bx: number; bz: number }>(), id = (i: number, j: number) => j * (nx + 1) + i;
    for (let j = 0; j <= nz; j++) { for (let i = 0; i <= nx; i++) { const q = f(x0 + i * step, z0 + j * step); v[id(i, j)] = Math.abs(q) < 1e-4 ? 1e-4 : q; } yield; }
    for (let j = 0; j < nz; j++) { if (j % 8 === 7) yield; for (let i = 0; i < nx; i++) {
      const C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], V = C.map(([a, b]) => v[id(a, b)]), poly: { x: number; z: number; key: string | null; out?: boolean }[] = []; if (V.every(q => q > 0)) continue;
      for (let k = 0; k < 4; k++) { const n = (k + 1) % 4, [a, b] = C[k], [c, d] = C[n]; if (V[k] < 0) poly.push({ x: x0 + a * step, z: z0 + b * step, key: null }); if (V[k] < 0 !== V[n] < 0) { const t = V[k] / (V[k] - V[n]); poly.push({ x: x0 + (a + (c - a) * t) * step, z: z0 + (b + (d - b) * t) * step, key: [id(a, b), id(c, d)].sort((p, q) => p - q).join(), out: V[k] < 0 }); } }
      polys.push(poly.map(p => [p.x, p.z])); for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; if (p.out) next.set(p.key!, { b: q.key!, ax: p.x, az: p.z, bx: q.x, bz: q.z }); }
    } }
    yield; const chains: Seg[][] = [], seen = new Set<string>(), into = new Set([...next.values()].map(s => s.b)); for (const start of [...[...next.keys()].filter(k => !into.has(k)), ...next.keys()]) { const c: Seg[] = []; let k = start; while (next.has(k) && !seen.has(k)) { seen.add(k); const s = next.get(k)!, l = Math.hypot(s.bx - s.ax, s.bz - s.az); if (l > 1e-5) c.push({ ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, nx: (s.bz - s.az) / l, nz: -(s.bx - s.ax) / l }); k = s.b; } if (c.length) chains.push(c); }
    return { chains, polys };
  }
  /** Joins runs of nearly straight segments, for colliders. */
  static straighten(c: Seg[], slack = 0.12, most = 9): Seg[] {
    const out: Seg[] = []; let i = 0; while (i < c.length) { let j = i; const fits = (e: number) => { const a = c[i], b = c[e], ux = b.bx - a.ax, uz = b.bz - a.az, l = Math.hypot(ux, uz); if (l < 1e-3 || l > most) return false; for (let k = i; k < e; k++) if (Math.abs((c[k].bx - a.ax) * uz - (c[k].bz - a.az) * ux) / l > slack) return false; return true; }; while (j + 1 < c.length && fits(j + 1)) j++; const a = c[i], b = c[j], l = Math.hypot(b.bx - a.ax, b.bz - a.az) || 1; out.push({ ax: a.ax, az: a.az, bx: b.bx, bz: b.bz, nx: (b.bz - a.az) / l, nz: -(b.bx - a.ax) / l }); i = j + 1; } return out;
  }
}
