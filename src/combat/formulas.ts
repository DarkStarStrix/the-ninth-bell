import type { StatusId } from '../data/items';
import type { Affinity } from '../data/dragon';
/** Combat maths, kept free of engine state so it can be tested directly. */
export const mitigate = (dmg: number, defense: number) => dmg * (60 / (60 + Math.max(0, defense)));
export const AFFINITY: Record<Affinity, { name: string; mult: number; build: number }> = {
  weak: { name: 'Weak', mult: 1.6, build: 1.8 }, neutral: { name: 'Neutral', mult: 1, build: 1 }, resist: { name: 'Resist', mult: 0.5, build: 0.45 },
  null: { name: 'Null', mult: 0, build: 0 }, repel: { name: 'Repel', mult: 0, build: 0 }, drain: { name: 'Drain', mult: -0.5, build: 0 },
};
const LADDER: Affinity[] = ['drain', 'repel', 'null', 'resist', 'neutral', 'weak'];
/** A created weakness lifts an affinity: immunities open to resistance at most, anything else becomes weak. */
export const exposed = (a: Affinity): Affinity => (LADDER.indexOf(a) < 3 ? 'resist' : 'weak');
/**
 * D = Dphys + Delem, each its own chain of attack x weapon or enchantment x technique x mitigation x stagger.
 * Posture never enters here, so a weapon that breaks stances is not simply a weapon that deals more damage.
 */
export interface StrikeInput { ap: number; ae: number; mw: number; me: number; tp: number; te: number; defense: number; phys: number; affinity: Affinity; stagger: number; roll: number; crit: number; critDmg: number; forceCrit?: boolean; variance: number }
export interface StrikeResult { phys: number; elem: number; total: number; crit: boolean; reflected: number }
export function resolveStrike(h: StrikeInput): StrikeResult {
  const crit = !!h.forceCrit || h.roll * 100 < h.crit, v = (0.93 + h.variance * 0.14) * (crit ? h.critDmg : 1) * h.stagger, a = AFFINITY[h.affinity];
  const phys = h.tp > 0 ? Math.max(1, Math.round(h.ap * h.mw * h.tp * h.phys * (60 / (60 + Math.max(0, h.defense))) * v)) : 0, raw = h.ae * h.me * h.te * v, elem = Math.round(raw * a.mult);
  return { phys, elem, crit, reflected: h.affinity === 'repel' ? Math.round(raw * 0.35) : 0, total: phys + elem };
}
/** Posture damage has its own inputs: weapon weight, technique, pressure and enchantment. */
export const postureDamage = (o: { base: number; weapon: number; element: number; pressured: boolean; guarded: boolean }) => o.base * o.weapon * o.element * (o.pressured ? 1.6 : 1) * (o.guarded ? 0.7 : 1);
/** Stance recovers slowly, and slower still in a wounded enemy. */
export const postureRecovery = (max: number, hpFraction: number) => max * (0.03 + 0.09 * hpFraction);

/** What sort of blow is coming. No single defence answers all of them. */
export type Blow = 'strike' | 'thrust' | 'sweep' | 'heavy' | 'grab' | 'magic';
export const BLOW: Record<Blow, { mark: string; name: string; answer: string }> = {
  strike: { mark: '', name: 'Strike', answer: 'Guard or deflect' }, thrust: { mark: '突', name: 'Thrust', answer: 'Deflect, or dodge into it to counter' }, sweep: { mark: '払', name: 'Sweep', answer: 'Jump over it' },
  heavy: { mark: '重', name: 'Heavy blow', answer: 'Dodge clear' }, grab: { mark: '掴', name: 'Grab', answer: 'Dodge away' }, magic: { mark: '術', name: 'Magic', answer: 'Dodge, or deflect a projectile' },
};
export type Defence = { kind: 'deflect' } | { kind: 'step' } | { kind: 'leap' } | { kind: 'evade' } | { kind: 'guard'; damage: number; posture: number } | { kind: 'hit' };
export interface DefenceInput { blow: Blow; guarding: boolean; heldFor: number; window: number; facing: number; dodging: boolean; safe: boolean; into: boolean; airborne: boolean; damage: number; guard: number; projectile?: boolean }
export function resolveDefence(o: DefenceInput): Defence {
  if (o.blow === 'sweep' && o.airborne) return { kind: 'leap' };
  if (o.blow === 'thrust' && o.dodging && o.into && o.facing > 0) return { kind: 'step' };
  if (o.safe) return { kind: 'evade' };
  if (o.guarding && o.facing > 0.1) {
    const deflectable = o.blow === 'strike' || o.blow === 'thrust' || (o.blow === 'magic' && !!o.projectile);
    if (deflectable && o.heldFor <= o.window) return { kind: 'deflect' };
    if (o.blow === 'strike' || (o.blow === 'magic' && o.projectile)) return { kind: 'guard', damage: o.damage * (1 - o.guard), posture: 9 + o.damage * 0.95 };
  }
  return { kind: 'hit' };
}
/** True when a target (with body radius r) lies inside an attack sector. */
export function inArc(ox: number, oz: number, yaw: number, range: number, arcDeg: number, tx: number, tz: number, r: number) {
  const dx = tx - ox, dz = tz - oz, d = Math.hypot(dx, dz);
  if (d > range + r) return false; if (d < r + 0.35) return true;
  const dot = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
  return Math.acos(Math.min(1, Math.max(-1, dot))) <= (arcDeg * Math.PI) / 360 + Math.asin(Math.min(1, r / d));
}
export const STATUS: Record<StatusId, { name: string; time: number; dps: number; slow: number; color: string; icon: string }> = {
  burn: { name: 'Burning', time: 13, dps: 0.09, slow: 0, color: '#ff8a3c', icon: 'small-fire' },
  chill: { name: 'Chilled', time: 13, dps: 0, slow: 0.35, color: '#9fe0ff', icon: 'snowflake-1' },
  shock: { name: 'Shocked', time: 11, dps: 0.04, slow: 0.15, color: '#c9b4ff', icon: 'lightning-arc' },
  gale: { name: 'Windswept', time: 13, dps: 0, slow: 0.1, color: '#9ff0b4', icon: 'tornado' },
  sear: { name: 'Gilded', time: 9, dps: 0.14, slow: 0.2, color: '#ffd34d', icon: 'dragon-head' },
  poison: { name: 'Poisoned', time: 7, dps: 0.12, slow: 0, color: '#a5d24a', icon: 'poison-bottle' },
  bleed: { name: 'Bleeding', time: 5, dps: 0.16, slow: 0, color: '#d8504a', icon: 'bleeding-wound' },
};
export interface StatusInst { id: StatusId; left: number; dps: number }
export function applyStatus(list: StatusInst[], id: StatusId, hitDamage: number, durMult = 1) {
  const d = STATUS[id], ex = list.find(s => s.id === id), dps = Math.max(d.dps ? 1 : 0, hitDamage * d.dps);
  if (ex) { ex.left = d.time * durMult; ex.dps = Math.max(ex.dps, dps); } else list.push({ id, left: d.time * durMult, dps });
}
export function tickStatus(list: StatusInst[], dt: number): { damage: number; slow: number } {
  let damage = 0, slow = 0;
  for (let i = list.length - 1; i >= 0; i--) { const s = list[i], t = Math.min(dt, s.left); damage += s.dps * t; slow = Math.max(slow, STATUS[s.id].slow); s.left -= dt; if (s.left <= 0) list.splice(i, 1); }
  return { damage, slow };
}
