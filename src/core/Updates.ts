/** Watches for a newer build on the server this page came from. The page's own script name carries the build's hash, so nothing else has to be kept in step. */
export const scriptOf = (html: string) => /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1].split('/').pop() ?? null;
const DONE = 'nb.updated';
export class Updates {
  /** What the new build brings, once there is one. */
  ready: string | null = null; private t = 8; private busy = false; private left = 6; private told = false; private readonly mine = scriptOf(document.documentElement.outerHTML);
  constructor(private say: (text: string) => void, private apply: () => void) {}
  /** After an update: what changed, once. */
  static news() { const n = sessionStorage.getItem(DONE); sessionStorage.removeItem(DONE); return n; }
  private async look() {
    this.busy = true; try { const html = await (await fetch('./index.html', { cache: 'no-store' })).text(), now = scriptOf(html); if (now && this.mine && now !== this.mine) { const n = await fetch('./update.json', { cache: 'no-store' }).then(r => r.json()).catch(() => null) as { note?: unknown } | null; this.ready = typeof n?.note === 'string' ? n.note.slice(0, 160) : 'Improvements'; } } catch { /* the server is restarting or out of reach: ask again later */ } this.busy = false;
  }
  /** Called every frame. `calm` means nothing would be lost by loading now. */
  tick(dt: number, calm: boolean) {
    if (!import.meta.env.PROD) return; if (this.ready === null) { if ((this.t -= dt) <= 0 && !this.busy) { this.t = 15; void this.look(); } return; }
    if (!this.told) { this.told = true; this.say(`Update ready: ${this.ready}. It loads by itself at the next quiet moment, and you carry on from here.`); }
    if (!calm) { this.left = Math.max(this.left, 3); return; } if ((this.left -= dt) <= 0) { this.left = 1e9; sessionStorage.setItem(DONE, this.ready); this.apply(); }
  }
}
