import type { ArtDef, ArtEffect, Element, WeaponId } from '../data/dragon';
import { artsOf } from '../data/dragon';

/** ATB is a clock: it runs through every fight, and tempo decides how fast. Stamina buys movement, ATB buys commands. */
export const ATB = { max: 3, /** Charges a second with no tempo: nine seconds each. */ rate: 0.11, /** Extra speed at full tempo. */ surge: 1.5, /** Speed while hiding behind a guard. */ guarded: 0.35, rest: 1.6, fade: 0.16, link: 1.1, links: 2, bonus: 0.18 } as const;
export interface AtbTick { fight: boolean; /** From gear and agility. */ speed: number; guarding: boolean; /** Committed or helpless: the clock waits. */ held: boolean }
/** Charges, tempo and the link window. Holds no engine state, so it can be tested directly. */
export class AtbGauge {
  charge = 0; /** 0 to 1. Raised by acting, lost by hesitating or being hit. */ tempo = 0; /** Arts linked before this one. */ link = 0; /** Time left to link another art. */ window = 0; private rest = 0; private fighting = false; private last = '';
  constructor(readonly max: number = ATB.max) {}
  /** Advances the clock. Returns true when a charge fills. */
  tick(dt: number, o: AtbTick): boolean {
    if (o.fight && !this.fighting) this.charge = Math.max(this.charge, 1); this.fighting = o.fight;
    if (!o.held && this.window > 0 && (this.window -= dt) <= 0) { this.window = 0; this.link = 0; this.last = ''; }
    if ((this.rest -= dt) <= 0) this.tempo = Math.max(0, this.tempo - ATB.fade * dt);
    if (!o.fight) { this.tempo = 0; return false; } if (o.held) return false;
    return this.add(ATB.rate * (1 + ATB.surge * this.tempo) * o.speed * (o.guarding ? ATB.guarded : 1) * dt);
  }
  add(n: number): boolean { const full = Math.floor(this.charge + 1e-6); this.charge = Math.min(this.max, this.charge + n); return Math.floor(this.charge + 1e-6) > full; }
  quicken(n: number) { this.tempo = Math.min(1, this.tempo + n); this.rest = ATB.rest; }
  /** Being struck costs the rhythm, not the charges already earned. */
  falter() { this.tempo *= 0.4; }
  can(n: number) { return this.charge + 1e-6 >= n; }
  spend(n: number) { if (!this.can(n)) return false; this.charge = Math.max(0, this.charge - n); return true; }
  /** Starts an art. A different art inside the window links to the one before; repeating yourself does not. */
  begin(id: string, links: number = ATB.links) { this.link = this.window > 0 && this.last && this.last !== id ? Math.min(links, this.link + 1) : 0; this.last = id; this.window = ATB.link; return this.link; }
  /** Opens a link where there was no art before, as an answer to a blow. */
  prime() { if (this.window <= 0 || !this.last) { this.link = 0; this.last = 'answer'; } this.window = ATB.link; }
  /** The art is over: the window opens in full. */
  finish() { if (this.last) this.window = ATB.link; }
  reset() { this.charge = this.tempo = this.link = this.window = this.rest = 0; this.last = ''; this.fighting = false; }
}
/** An art as performed at a given link: each link adds damage and posture. */
export function linked(a: ArtDef, link: number): ArtDef { if (!link) return a; const k = 1 + link * ATB.bonus; return { ...a, fx: a.fx.map(f => ('m' in f ? { ...f, m: f.m * k, e: f.e * k, p: f.p * k } : f) as ArtEffect) }; }
/** The four arts under guard + 1 to 4: two plain arts, the one the blade's element allows, and the finisher. */
export function quickArts(w: WeaponId, el: Element | null): (ArtDef | null)[] {
  const L = artsOf(w), plain = L.filter(a => a.tier === 0), mid = L.filter(a => a.tier === 1); return [plain[0] ?? null, plain[1] ?? null, (el && mid.find(a => a.el && (el === 'golden' || a.el === el))) || mid.find(a => !a.el) || null, L.find(a => a.tier === 2) ?? null];
}
