import type { Element, WeaponId } from '../data/dragon';
export type Tele = { t: number; k: 'hit'; w: WeaponId; el: Element | null; src: string; phys: number; elem: number; posture: number; aff: string; foe: string } | { t: number; k: 'atb' | 'mind' | 'stamina'; n: number; src: string } | { t: number; k: 'defence'; how: string; blow: string; foe: string } | { t: number; k: 'state'; foe: string; to: 'pressure' | 'stagger' | 'execute' | 'dead' } | { t: number; k: 'chant'; el: Element; to: string } | { t: number; k: 'swap'; w: WeaponId; how: 'draw' | 'transition' } | { t: number; k: 'react'; name: string; foe: string } | { t: number; k: 'hurt'; dmg: number; foe: string };
type Entry = Tele extends infer U ? (U extends { t: number } ? Omit<U, 't'> : never) : never;
/** Records every combat event so that tuning can start from what actually happened. Keeps the last few thousand. */
export class Telemetry {
  readonly log: Tele[] = []; constructor(private now: () => number) {} /** Told of every event as it happens. */ hear: ((e: Entry) => void) | null = null;
  add(e: Entry) { this.log.push({ t: +this.now().toFixed(2), ...e } as Tele); if (this.log.length > 6000) this.log.splice(0, 1500); this.hear?.(e); }
  clear() { this.log.length = 0; }
  since(t: number) { return this.log.filter(e => e.t >= t); }
  /** Totals by weapon, element and technique. */
  summary(from = 0) {
    const L = this.since(from), by: Record<string, { hits: number; dmg: number; elem: number; posture: number }> = {}, n = (k: string, f: (e: Tele) => boolean) => [k, L.filter(f).length] as const; let atbIn = 0, atbOut = 0, dmg = 0, hurt = 0;
    for (const e of L) { if (e.k === 'hit') { for (const key of [`weapon ${e.w}`, `element ${e.el ?? 'none'}`, `move ${e.src}`]) { const q = (by[key] ??= { hits: 0, dmg: 0, elem: 0, posture: 0 }); q.hits++; q.dmg += e.phys + e.elem; q.elem += e.elem; q.posture += e.posture; } dmg += e.phys + e.elem; } if (e.k === 'atb') { if (e.n > 0) atbIn += e.n; else atbOut -= e.n; } if (e.k === 'hurt') hurt += e.dmg; }
    const span = L.length ? L.at(-1)!.t - L[0].t : 0; return { seconds: Math.round(span), dps: span ? +(dmg / span).toFixed(1) : 0, dealt: dmg, taken: hurt, atbGained: +atbIn.toFixed(2), atbSpent: +atbOut.toFixed(2), counts: Object.fromEntries([n('deflections', e => e.k === 'defence' && e.how === 'deflect'), n('counters', e => e.k === 'defence' && (e.how === 'step' || e.how === 'leap' || e.how === 'reversal')), n('guarded', e => e.k === 'defence' && e.how === 'guard'), n('struck', e => e.k === 'defence' && e.how === 'hit'), n('chants', e => e.k === 'chant' && e.to === 'enchanted'), n('chants lost', e => e.k === 'chant' && (e.to === 'broken' || e.to === 'fatuus')), n('pressures', e => e.k === 'state' && e.to === 'pressure'), n('staggers', e => e.k === 'state' && e.to === 'stagger'), n('executions', e => e.k === 'state' && e.to === 'execute'), n('reactions', e => e.k === 'react'), n('transitions', e => e.k === 'swap' && e.how === 'transition')]), by };
  }
  json() { return JSON.stringify({ summary: this.summary(), events: this.log }); }
}
