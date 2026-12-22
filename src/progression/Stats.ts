import { bondFor, bondProgress } from './Bonds';
import { CONFIGS, DRAGON_XP, WEAPONS, WEAPON_XP, tierOf, type WeaponId } from '../data/dragon';
import { SLOTS } from '../data/items';
import { itemStats } from '../inventory/Inventory';
import { DIFFICULTY, type AttrId, type PlayerState } from '../core/GameState';

export interface Derived { maxHp: number; maxMp: number; maxSp: number; maxPosture: number; maxAtb: number; /** Attack power of the wielded blade. */ phys: number; elem: number; /** Enchantment proficiency. */ enchant: number; defense: number; crit: number; critDmg: number; speed: number; mpRegen: number; spRegen: number; guard: number; deflect: number; posture: number; atb: number; dodgeCost: number; mindCost: number }
export const MAX_LEVEL = 40, MAX_ATTR = 60;
/** Steep at first, then nearly even: a chapter brings a few levels from beginning to end. Past 20 it rises again. */
export const xpToNext = (level: number) => Math.round(level < 7 ? 70 * Math.pow(level, 1.45) : 910 + (level - 6) * 35 + Math.max(0, level - 19) * 45);
/** Levels as the body feels them: past 20 each counts for two fifths. */
export const growth = (level: number) => Math.min(level, 20) - 1 + Math.max(0, level - 20) * 0.4;
export const weaponTier = (p: PlayerState, w: WeaponId) => tierOf(p.wm[w], WEAPON_XP);
export const dragonTier = (p: PlayerState) => tierOf(p.dm, DRAGON_XP);
export { MAX_SHARP } from './Temper';
/** Past +5 there is less left to find in the steel: a third as much a step. */
export const edge = (n: number) => 1 + Math.min(n, 5) * 0.16 + Math.max(0, n - 5) * 0.05;
export const bladeDamage = (p: PlayerState, w: WeaponId) => WEAPONS[w].damage * edge(p.blades[w]);

/** `heart` is Dragon Heart: facing something far stronger lifts the body's abilities, at the price of exertion. */
export function derive(p: PlayerState, w: WeaponId = p.active, heart = false): Derived {
  const e: Record<string, number> = {}; for (const slot of SLOTS) { const s = p.equip[slot]; if (!s) continue; const st = itemStats(s) as Record<string, number>; for (const k in st) e[k] = (e[k] ?? 0) + st[k]; }
  const g = (k: string) => e[k] ?? 0, h = heart ? 1.18 : 1, a = p.attrs, str = (a.str + g('str')) * h, end = (a.end + g('end')) * h, dex = (a.dex + g('dex')) * h, agi = (a.agi + g('agi')) * h, mag = a.mag + g('mag'), lv = growth(p.level), W = WEAPONS[w], wt = weaponTier(p, w), dt = dragonTier(p);
  const stats: Derived = {
    maxHp: Math.round(110 + a.end * 4 + lv * 13 + g('hp')), maxMp: Math.round(70 + a.mag * 3.5 + lv * 4 + g('mp')), maxSp: Math.round(80 + a.end * 2 + g('sp')), maxPosture: Math.round(70 + end * 3 + lv * 3), maxAtb: 3,
    phys: bladeDamage(p, w) + g('phys') + (str - 10) * 0.5 + lv * 0.6, elem: 8 + g('elem') + (mag - 10) * 0.55 + lv * 0.7, enchant: [0.85, 1, 1.2, 1.45][dt],
    defense: g('defense') + (end - 10) * 0.35 + lv * 0.7, crit: W.crit + (dex - 10) * 0.45 + g('crit'), critDmg: 1.55 + wt * 0.05, speed: W.move * (1 + (agi - 10) * 0.004) + g('speed'),
    mpRegen: 1.3 + a.mag * 0.05 + g('mpRegen'), spRegen: 24 + end * 0.7 + g('spRegen'), guard: Math.min(0.96, W.guard + g('guard')), deflect: W.deflect + wt * 0.012 + g('deflect') + DIFFICULTY[p.difficulty].window,
    posture: 1 + g('posture') + wt * 0.05, atb: (1 + g('atb')) * (1 + (agi - 10) * 0.012), dodgeCost: Math.max(0.5, 1 - (agi - 10) * 0.01) * (heart ? 1.25 : 1), mindCost: [1, 0.92, 0.84, 0.75][dt],
  };
  const tempers = p.tempers[w];
  if (tempers.includes('keen')) stats.crit += 4;
  if (tempers.includes('heavy')) stats.posture *= 1.1;
  if (tempers.includes('still')) stats.mindCost *= 0.9;
  if (tempers.includes('light')) stats.spRegen += 3;
  const bond = bondFor(p.bond);
  if (bond) {
    stats[bond.stat] *= 1 + bond.step * bondProgress(p, bond.track).rank;
    if (bond.stat === 'maxPosture') stats.maxPosture = Math.round(stats.maxPosture);
  }
  return stats;
}
/** Adds XP and applies any level ups. Returns number of levels gained. */
export function gainXp(p: PlayerState, xp: number): number {
  let n = 0; if (p.level >= MAX_LEVEL) return 0; p.xp += Math.round(xp);
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) { p.xp -= xpToNext(p.level); p.level++; n++; }
  if (p.level >= MAX_LEVEL) p.xp = 0; return n;
}
/** An ability grows by use, more slowly the further it has come. Returns the whole points gained. */
export function train(p: PlayerState, id: AttrId, amount: number): number { const b = Math.floor(p.attrs[id]); p.attrs[id] = Math.min(MAX_ATTR, p.attrs[id] + amount * Math.pow(10 / p.attrs[id], 1.2)); return Math.floor(p.attrs[id]) - b; }
export const configName = (w: WeaponId, el: string | null) => (el === 'golden' ? 'Sovereign Enchantment' : el ? CONFIGS[w][el as 'fire'].name : WEAPONS[w].kind);
