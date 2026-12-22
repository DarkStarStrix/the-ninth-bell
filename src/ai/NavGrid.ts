/** Uniform walkability grid with A*. Pure data, shared by enemies and villagers. */
export class NavGrid {
  readonly block: Uint8Array; private g: Float32Array; private from: Int32Array; private stamp: Uint32Array; private closed: Uint32Array; private tick = 0;
  constructor(readonly ox: number, readonly oz: number, readonly w: number, readonly h: number, readonly cell: number, private solid: (x: number, z: number) => boolean, later = false) {
    const n = w * h; this.block = new Uint8Array(n); this.g = new Float32Array(n); this.from = new Int32Array(n); this.stamp = new Uint32Array(n); this.closed = new Uint32Array(n);
    if (!later) for (const _ of this.fill()) void _;
  }
  /** Tests every cell, a row at a time. */
  *fill(): Generator<void, void> {
    const { w, h, ox, oz, cell, solid } = this; for (let j = 0; j < h; j++) { for (let i = 0; i < w; i++) this.block[j * w + i] = solid(ox + (i + 0.5) * cell, oz + (j + 0.5) * cell) ? 1 : 0; yield; }
  }
  /** Tests the cells around a point again. */
  resample(x: number, z: number, r: number) { for (let j = Math.floor((z - r - this.oz) / this.cell); j <= (z + r - this.oz) / this.cell; j++) for (let i = Math.floor((x - r - this.ox) / this.cell); i <= (x + r - this.ox) / this.cell; i++) if (i >= 0 && j >= 0 && i < this.w && j < this.h) this.block[j * this.w + i] = this.solid(this.ox + (i + 0.5) * this.cell, this.oz + (j + 0.5) * this.cell) ? 1 : 0; }
  idx(x: number, z: number) { const i = Math.floor((x - this.ox) / this.cell), j = Math.floor((z - this.oz) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  blocked(x: number, z: number) { const i = this.idx(x, z); return i < 0 || !!this.block[i]; }
  center(i: number): [number, number] { return [this.ox + ((i % this.w) + 0.5) * this.cell, this.oz + (Math.floor(i / this.w) + 0.5) * this.cell]; }
  /** Straight walkable line? */
  clear(ax: number, az: number, bx: number, bz: number) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.4)); for (let i = 0; i <= n; i++) if (this.blocked(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false; return true; }
  private nearest(i: number) { if (i < 0 || !this.block[i]) return i; const x = i % this.w, y = Math.floor(i / this.w); for (let r = 1; r < 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < this.w && Y < this.h && !this.block[Y * this.w + X]) return Y * this.w + X; } return -1; }
  path(ax: number, az: number, bx: number, bz: number, limit = 3500): [number, number][] | null {
    const s = this.nearest(this.idx(ax, az)), e = this.nearest(this.idx(bx, bz)); if (s < 0 || e < 0) return null; if (s === e) return [[bx, bz]];
    const T = ++this.tick, W = this.w, ex = e % W, ey = Math.floor(e / W), heap: [number, number][] = [], H = (i: number) => { const dx = Math.abs((i % W) - ex), dy = Math.abs(Math.floor(i / W) - ey); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } }, pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t; };
    this.g[s] = 0; this.stamp[s] = T; this.from[s] = -1; push(H(s), s); let n = 0, best = s, bh = H(s);
    while (heap.length && n++ < limit) { const [, i] = pop(); if (this.closed[i] === T) continue; this.closed[i] = T; if (i === e) { best = e; break; } const h = H(i); if (h < bh) { bh = h; best = i; } const x = i % W, y = Math.floor(i / W);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= this.h) continue; const k = Y * W + X; if (this.block[k] || this.closed[k] === T || (dx && dy && (this.block[y * W + X] || this.block[Y * W + x]))) continue; const c = this.g[i] + (dx && dy ? 1.414 : 1); if (this.stamp[k] !== T || c < this.g[k]) { this.stamp[k] = T; this.g[k] = c; this.from[k] = i; push(c + H(k), k); } } }
    const out: [number, number][] = []; for (let i = best; i >= 0 && i !== s; i = this.from[i]) out.push(this.center(i)); out.reverse(); if (best === e && out.length) out[out.length - 1] = [bx, bz];
    // String-pull: skip waypoints that can be reached directly.
    const slim: [number, number][] = []; let cx = ax, cz = az; for (let i = 0; i < out.length; i++) if (i === out.length - 1 || !this.clear(cx, cz, out[i + 1][0], out[i + 1][1])) { slim.push(out[i]); [cx, cz] = out[i]; } return slim.length ? slim : null;
  }
}
