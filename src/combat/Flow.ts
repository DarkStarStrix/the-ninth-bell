import type { ArtDef, WeaponId } from '../data/dragon';
import { quickArts } from './Atb';
import type { Element } from '../data/dragon';

/** The loop every fight runs on: cut, change blade to keep the chain, break the stance, finish. */
export const FLOW = { hold: 2.6, perHit: 0.01, cap: 0.3, perBlade: 0.05, /** ATB for a change of blade, fresh or a repeat of the last two. */ fresh: 0.25, stale: 0.1 } as const;
/** An unbroken run of hits across any number of blades. */
export class Chain {
  hits = 0; left = 0; blades: WeaponId[] = [];
  land(w: WeaponId) { this.hits++; this.left = FLOW.hold; if (this.blades.at(-1) !== w) this.blades.push(w); }
  /** A good defence, a draw or an art keeps the chain alive without adding to it. */
  keep() { if (this.hits) this.left = FLOW.hold; }
  tick(dt: number) { if (this.hits && (this.left -= dt) <= 0) this.drop(); }
  /** Shaken, but not broken off. */
  halve() { this.hits = Math.floor(this.hits / 2); if (!this.hits) this.drop(); }
  drop() { this.hits = this.left = 0; this.blades = []; }
  /** ATB earned by changing to a blade now. Going back and forth between two pays less than using them all. */
  swap(w: WeaponId) { return !this.hits ? 0 : this.blades.slice(-2).includes(w) ? FLOW.stale : FLOW.fresh; }
  get power() { return 1 + Math.min(FLOW.cap, this.hits * FLOW.perHit + Math.max(0, new Set(this.blades).size - 1) * FLOW.perBlade); }
}
export interface Moment { weapon: WeaponId; element: Element | null; /** Is the stance broken or a weak point open? */ open: boolean; /** Share of the stance already worn down. */ worn: number; hits: number; since: number; foe: boolean }
/** Each blade has one job: katana to open, wakizashi to build, ōdachi to break, tantō to punish. */
export function nextBlade(m: Moment): WeaponId {
  if (m.element === 'golden') return 'katana'; const want: WeaponId = m.open ? 'tanto' : m.worn >= 0.5 ? 'odachi' : m.weapon === 'katana' ? 'wakizashi' : 'katana';
  return want === m.weapon ? (want === 'katana' ? 'wakizashi' : 'katana') : want;
}
const reach = (a: ArtDef) => a.fx.reduce((r, f) => Math.max(r, f.k === 'dash' ? f.speed * f.time + 1.5 : f.k === 'cut' ? f.range : f.k === 'burst' ? f.r + (f.fwd ?? 0) : f.k === 'wave' ? Math.min(12, f.speed * f.life) : f.k === 'line' ? f.n * f.gap : 0), 0);
const force = (a: ArtDef, elem: number) => a.fx.reduce((s, f) => s + ('m' in f ? f.m + f.e * elem : 0), 0);
/** The art worth using now, from the four quick ones. `elem` is how well the blade's element suits the foe. */
export function bestArt(o: { weapon: WeaponId; element: Element | null; ready: (id: string) => boolean; last: string | null; linking: boolean; dist: number; open: boolean; elem: number }): ArtDef | null {
  let best: ArtDef | null = null, top = 0; for (const a of quickArts(o.weapon, o.element)) { if (!a || !o.ready(a.id)) continue; let v = force(a, o.element ? o.elem : 0); if (!o.open) v /= a.atb; if (reach(a) < o.dist) v *= 0.2; if (o.linking && a.id === o.last) v *= 0.4; if (v > top) { top = v; best = a; } } return best;
}
export type Cue = { act: 'interact' | 'art' | 'swap'; text: string } | null;
const DRAW: Record<WeaponId, [string, string]> = { katana: ['Katana', 'keep it going'], wakizashi: ['Wakizashi', 'keep it going'], odachi: ['Ōdachi', 'break the stance'], tanto: ['Tantō', 'strike the opening'] };
/** The single most useful thing to do next, or nothing. */
export function cueFor(m: Moment, o: { execute: boolean; art: ArtDef | null }): Cue {
  if (!m.foe) return null; if (o.execute) return { act: 'interact', text: 'Finish' }; const art: Cue = o.art && { act: 'art', text: o.art.name }; if (m.open && art) return art;
  if (m.hits >= 3 && m.since >= 3 && m.element !== 'golden') { const w = nextBlade(m); return { act: 'swap', text: `${DRAW[w][0]}: ${DRAW[w][1]}` }; } if (m.hits >= 4) return art; return null;
}
