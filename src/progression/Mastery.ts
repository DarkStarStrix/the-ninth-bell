/** What a fight teaches. Mastery comes from fighting well: varied arts, changes of blade, good answers and reactions, against foes worth the trouble. */
export type Deed = 'cut' | 'art' | 'arthit' | 'swap' | 'deflect' | 'counter' | 'reversal' | 'execute' | 'kill' | 'react' | 'weak' | 'enchant' | 'spark';
export const TEACH: Record<Deed, number> = { cut: 0.6, art: 4, arthit: 0.3, swap: 3, deflect: 2.5, counter: 3.5, reversal: 4.5, execute: 6, kill: 2, react: 5, weak: 0.5, enchant: 7, spark: 0.15 };
/** Quick at first, so that the first chapter brings something new; the further a blade has come, the more it takes. */
export const TIER_PACE = [2, 1, 0.6, 0.6];
/** What a foe teaches when it was already beaten earlier the same day, or was only called up by another. */
export const AGAIN = 0.25;
/** A foe at or above your level is worth most; one far below is worth next to nothing. */
export const worth = (foe: number, mine: number) => { const d = foe - mine; return d >= 0 ? Math.min(1.6, 1 + d * 0.12) : Math.max(0.05, 1 + d * 0.14); };
export interface Taught { def: { level: number; boss?: boolean }; again?: boolean }
/** The most that one foe can teach, so that nobody learns a trade from a single wolf. */
export const limit = (f: Taught) => ((f.def.boss ? 50 + f.def.level * 6 : 16 + f.def.level * 3)) * (f.again ? AGAIN : 1);
/** Remembers what has just been done, so that doing the same again teaches less. Holds no engine state. */
export class Practice {
  private arts: string[] = []; private cuts = 0; private given = new Map<string, WeakMap<object, number>>();
  /** A change of blade makes plain cuts worth something again. */
  changed() { this.cuts = 0; }
  /** Points for one deed. `track` keeps what a foe teaches one blade apart from what it teaches another. */
  earn(k: Deed, foe: Taught, level: number, tier: number, track: string, id = ''): number {
    let n = TEACH[k]; if (k === 'cut' && ++this.cuts > 5) n *= 0.2; if (k === 'swap' && id === 'stale') n *= 0.4; if (k === 'art') { const i = this.arts.indexOf(id); if (i === 0) n *= 0.1; else if (i > 0) n *= 0.55; this.arts = [id, ...this.arts.filter(a => a !== id)].slice(0, 3); }
    n *= worth(foe.def.level, level) * TIER_PACE[tier] * (foe.again ? AGAIN : 1); let m = this.given.get(track); if (!m) this.given.set(track, (m = new WeakMap())); const had = m.get(foe) ?? 0; n = Math.max(0, Math.min(n, limit(foe) - had)); m.set(foe, had + n); return n;
  }
}
