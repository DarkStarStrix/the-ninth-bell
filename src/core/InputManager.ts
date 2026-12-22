import type { Action, SettingsData } from './Settings';
/** Keyboard, mouse and pointer-lock state. Edge-triggered queries are valid for one fixed step. */
export class InputManager {
  private keys = new Set<string>(); private hits = new Set<string>(); private btn = new Set<number>(); private bhits = new Set<number>(); dx = 0; dy = 0; wheel = 0; enabled = false; locked = false; private drag = false; /** Ctrl is held: closing the tab with Ctrl+W should ask first. */ ctrl = false; /** Refused pointer-lock requests in a row. After a few, dragging looks around instead. */ fails = 0; onUnlock: () => void = () => {}; onKey: (code: string, e: KeyboardEvent) => boolean = () => false; capture: ((code: string) => void) | null = null;
  constructor(private el: HTMLElement, private s: () => SettingsData) {
    addEventListener('keydown', e => { this.ctrl = e.ctrlKey; if (e.code === this.s().binds.save) e.preventDefault(); if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; } if (e.target instanceof HTMLInputElement && e.code !== 'Escape' && e.code !== 'Enter') return; if (!e.repeat && this.onKey(e.code, e)) { e.preventDefault(); return; } if (this.enabled) { if (!e.metaKey || e.code.startsWith('Control')) e.preventDefault(); if (!e.repeat) this.hits.add(e.code); this.keys.add(e.code); } });
    addEventListener('keyup', e => { this.ctrl = e.ctrlKey; this.keys.delete(e.code); }); document.addEventListener('pointerlockerror', () => this.fails++); addEventListener('blur', () => this.reset());
    addEventListener('mousedown', e => { if (!this.enabled || e.target !== this.el) return; if (!this.locked) { this.lock(); if (this.fails < 4) return; this.drag = true; } this.btn.add(e.button); this.bhits.add(e.button); }); addEventListener('mouseup', e => { this.btn.delete(e.button); this.drag = false; }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (!this.enabled || (!this.locked && !this.drag)) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.dx += e.movementX; this.dy += e.movementY; }); addEventListener('wheel', e => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === this.el; if (this.locked && !l && this.enabled) this.onUnlock(); this.locked = l; if (l) { this.fails = 0; if (!this.enabled) this.release(); } });
  }
  lock() { try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* pointer lock unavailable: drag to look still works */ } }
  release() { if (document.pointerLockElement) document.exitPointerLock(); }
  reset() { this.keys.clear(); this.hits.clear(); this.btn.clear(); this.bhits.clear(); this.dx = this.dy = 0; }
  private code(a: Action) { return this.s().binds[a]; }
  down(a: Action) { const c = this.code(a); return this.keys.has(c) || (c === 'ShiftLeft' && this.keys.has('ShiftRight')) || (c === 'ControlLeft' && this.keys.has('ControlRight')); }
  hit(a: Action) { return this.hits.has(this.code(a)) || (a === 'dodge' && this.hits.has('KeyC') && !Object.values(this.s().binds).includes('KeyC')); }
  hitCode(c: string) { return this.hits.has(c); }
  mouse(b: number) { return this.btn.has(b); } mouseHit(b: number) { return this.bhits.has(b); }
  endStep() { this.hits.clear(); this.bhits.clear(); }
  look() { const r = { x: this.dx, y: this.dy, w: this.wheel }; this.dx = this.dy = this.wheel = 0; return r; }
}
