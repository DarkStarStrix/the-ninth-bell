import { CHANT, ELEMENTS, GOLDEN_CHANT, GOLDEN_HOLD, GOLDEN_TIER, type Element, type MasteryTier, type WeaponId } from '../data/dragon';

export interface ChantState { el: Element; t: number; dur: number }
export type ChantAct = 'still' | 'move' | 'dodge' | 'guard' | 'attack';
export type ArmsEvent = { k: 'begin' | 'enchanted' | 'released' | 'faded' | 'broken' | 'fatuus'; el: Element };
/**
 * One weapon, one element. Channels an element into the wielded blade through a chant, keeps it there while its energy and
 * time last, and loses it when the blade or the element changes. Holds no engine state, so it can be tested directly.
 */
export class DragonArms {
  element: Element | null = null; energy = 0; left = 0; max = 1; chant: ChantState | null = null;
  constructor(private emit: (e: ArmsEvent) => void = () => {}) {}
  /** Reason a chant cannot begin, or null. */
  blocked(el: Element, o: { weapon: WeaponId; tier: MasteryTier; mind: number; cost: number }): string | null {
    if (this.chant) return 'Already chanting'; if (el === 'golden') { if (o.weapon !== 'katana') return 'Only Higashi no Kinryū can hold the Golden element'; if (o.tier < GOLDEN_TIER) return 'Golden needs Intermediate Dragon Arms mastery'; }
    return o.mind < o.cost ? 'Not enough Mind' : null;
  }
  /** `quick` shortens the chant: a held voice of the bell lends its element its own. */
  begin(el: Element, tier: MasteryTier, quick = 1) { this.release(); this.chant = { el, t: 0, dur: (el === 'golden' ? GOLDEN_CHANT : CHANT[tier].time) * quick }; this.emit({ k: 'begin', el }); }
  /** Movement speed allowed while chanting. */
  pace(tier: MasteryTier) { return !this.chant ? 1 : this.chant.el === 'golden' ? 0 : CHANT[tier].move; }
  allows(act: ChantAct, tier: MasteryTier) {
    if (!this.chant) return true; if (act === 'still') return true; if (this.chant.el === 'golden') return false; const c = CHANT[tier]; return act === 'move' || (act === 'dodge' ? c.dodge : act === 'guard' ? c.guard : c.attack);
  }
  /** Advances chant and enchantment by dt. */
  tick(dt: number, tier: MasteryTier) {
    const c = this.chant; if (c) { c.t += dt; if (c.t >= c.dur) { this.chant = null; this.element = c.el; this.energy = 100; this.max = this.left = c.el === 'golden' ? GOLDEN_HOLD : CHANT[tier].hold; this.emit({ k: 'enchanted', el: c.el }); } return; }
    if (this.element && (this.left -= dt) <= 0) this.end('faded');
  }
  /** A blow or an incompatible action ends the chant. Being struck late, when most of the power has gathered, makes it backfire. */
  interrupt(struck = true): 'none' | 'broken' | 'fatuus' { const c = this.chant; if (!c) return 'none'; this.chant = null; const k = struck && c.t / c.dur > 0.6 ? 'fatuus' : 'broken'; this.emit({ k, el: c.el }); return k; }
  /** A glancing hit only sets the chant back. */
  jolt(dt: number) { if (this.chant) this.chant.t = Math.max(0, this.chant.t - dt); }
  /** Uses enchantment energy; returns how much was actually released. */
  spend(n: number) { if (!this.element) return 0; const u = Math.min(this.energy, n); this.energy -= u; if (this.energy <= 0.01) this.end('released'); return u; }
  /** Passes the element to another blade, for part of its energy. The golden element stays with its own blade. */
  carry(cost = 20) { if (this.element === 'golden') this.release(); else this.spend(cost); }
  /** Fills what is already in the blade. */
  refill() { if (this.element) { this.energy = 100; this.left = this.max; } }
  /** Puts an element in the blade without a chant. */
  grant(el: Element, tier: MasteryTier, energy = 60) { this.chant = null; this.element = el; this.energy = energy; this.max = this.left = CHANT[tier].hold; }
  release() { if (this.element) this.end('released'); }
  private end(k: 'released' | 'faded') { const el = this.element!; this.element = null; this.energy = this.left = 0; this.emit({ k, el }); }
  reset() { this.element = null; this.energy = this.left = 0; this.chant = null; }
  get lines() { return this.chant ? ELEMENTS[this.chant.el].chant : []; }
}
