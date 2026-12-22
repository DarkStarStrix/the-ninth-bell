import type { SaveData } from '../core/GameState';
import { ENEMIES, type EnemyAttack, type EnemyDef } from '../data/enemies';
/**
 * Ordinary foes keep up with the story. The tide rises with the chapter, and each area lets in a fixed share of it, whatever the player's own level is:
 * growth can still be felt, and the first wolves may become easy. Great and named foes are left as they are written.
 */
type Told = Pick<SaveData, 'quests' | 'world' | 'player'>;
export const TIDE_MAX = 6;
/** 0 in the first chapter, one more for every voice of the first three, 5 with the fourth, 6 once Edric has fallen. */
export function tideOf(s: Told): number {
  if (!s.quests.m1?.done) return 0; const f = s.world.flags, has = (v: string) => s.player.inv.some(i => i.id === v); if (f.ending || s.world.defeated.includes('regent')) return 6; if (has('voice_flame')) return 5;
  return f.gate_open ? 4 : 1 + ['voice_root', 'voice_stone', 'voice_water'].filter(has).length;
}
/** The most levels each place can gain: outdoor groups by id, dungeons by zone. */
export const BANDS: Record<string, number> = {
  fold: 1, graves: 2, wolves_e: 2, south: 3, wolves_n: 4, wolves_w: 5, cairn: 5, glade: 4, road_n: 4, road_w: 5, ore: 4, elder1: 3, elder2: 3, chapel: 4, minegate: 4, tower: 5, stock1: 4, stock2: 4, cause: 4, yard1: 4, yard2: 4,
  mine: 1, rootvault: 2, choir: 2, foundry: 2, undercroft: 3, belfry: 0,
};
export const liftOf = (place: string, tide: number) => Math.round(((BANDS[place] ?? 0) * Math.min(tide, TIDE_MAX)) / TIDE_MAX);
/** Too close to the village for anything clever. */
const TAME = new Set(['fold', 'graves', 'wolves_e', 'belfry']);
const at = (l: number, k: number) => 1 + k * (l - 1);
/** The same foe at another level: more health, harder blows, more to learn from it. Its size and id stay, so its cuts still fit. */
export function atLevel(d: EnemyDef, level: number): EnemyDef {
  if (level === d.level) return d; const hp = at(level, 0.13) / at(d.level, 0.13), dmg = at(level, 0.06) / at(d.level, 0.06), xp = at(level, 0.3) / at(d.level, 0.3);
  return { ...d, level, hp: Math.round(d.hp * hp), posture: Math.round(d.posture * Math.sqrt(hp)), defense: d.defense + (level - d.level), xp: Math.round(d.xp * xp), attacks: d.attacks.map(a => ({ ...a, dmg: Math.round(a.dmg * dmg) })) };
}
interface Veteran { name: string; /** What marks it out from across a field. */ look?: Partial<Pick<EnemyDef, 'body' | 'l' | 'r'>>; note: string; reads?: boolean; defense?: number; edit?: (a: EnemyAttack[]) => EnemyAttack[] }
/** Adds one more blow to the end of `from`, made out of `model`. */
const follow = (from: string, to: string, change: Partial<EnemyAttack>, model = from) => (L: EnemyAttack[]) => [...L.map(a => (a.id === from ? { ...a, combo: to } : a)), { ...L.find(a => a.id === model)!, combo: undefined, weight: 0, ...change, id: to }];
/** One foe in a group has been at this longer. Each knows one thing the rest do not, and the answer is always something the player already has. */
export const VETERANS: Record<string, Veteran> = {
  wolf: { name: 'Scarred Wolf', note: 'Bites twice. The second bite comes later than you think.', edit: follow('bite', 'bite2', { dur: 1.2, hitAt: 0.66, hitEnd: 0.86 }) },
  bandit: { name: "Marl's Old Hand", look: { body: { body: 'barbarian', hat: 'barbarian', cape: 'barbarian', hue: 0.96, val: 0.55 }, l: 'axe_1handed' }, note: 'Two quick cuts, then the leaping chop. Deflect the cuts and dodge the chop.', edit: follow('cut2', 'chop2', { min: 0, dur: 1.3, hitAt: 0.7 }, 'chop') },
  archer: { name: 'Stockade Marksman', look: { body: { body: 'rogue', head: 'hooded', hat: null, cape: 'rogue', hue: 0.33, sat: 0.6, val: 0.5 } }, note: 'The second bolt is already on the string.', edit: follow('shot', 'shot2', { dur: 0.95, hitAt: 0.45 }) },
  drowned: { name: 'Restless Sexton', look: { body: { body: 'sk_minion', hat: 'mage', cape: 'mage', hue: 0.6, sat: 0.3, val: 0.35, emissive: 0xffa860 } }, note: 'Strikes, and strikes again before you have breathed out.', edit: follow('chop', 'chop2', { dur: 1, hitAt: 0.5 }) },
  skeleton: { name: 'Watchful Gravewarden', look: { body: { body: 'sk_warrior', cape: 'knight', hue: 0.02, sat: 0.7, val: 0.5, emissive: 0xffa860 } }, note: 'Learns a blade after three cuts and turns it aside. Change blade.', reads: true },
  singer: { name: 'Second Voice', look: { body: { body: 'sk_mage', cape: 'mage', emissive: 0xff6a5a, hue: 0.98, sat: 0.8, val: 0.45, dye: true } }, note: 'Sings its line twice. Deflect the first and be ready.', edit: follow('bolt', 'bolt2', { dur: 0.95, hitAt: 0.42 }) },
  hollow: { name: 'Sealed Hollowguard', look: { body: { body: 'knight', hat: 'knight', cape: 'knight', hue: 0.08, sat: 0.15, val: 0.4, emissive: 0xffa860 } }, note: 'Someone has poured lead into the joints. Two elements meeting will crack it.', defense: 85 },
};
export function veteran(d: EnemyDef): EnemyDef {
  const v = VETERANS[d.id]; if (!v) return d; const u = atLevel(d, d.level + 1);
  return { ...u, ...v.look, vet: true, name: v.name, note: v.note, reads: v.reads, defense: v.defense ?? u.defense, hp: Math.round(u.hp * 1.15), xp: Math.round(u.xp * 1.5), attacks: v.edit ? v.edit(u.attacks) : u.attacks };
}
// Encounters on a later journey have a floor independent of character level.
// The opening returns veterans to the road. Their blade paths remain valid.
export const journeyPower = (n: number) => n > 0 ? 1.17 + 0.07 * Math.min(n, 5) : 1;
export function onJourney(d: EnemyDef, n: number, index: number) {
  if (!n) return d;
  const tier = Math.min(n, 5);
  const foe = !d.boss && !d.vet && index === 0 ? veteran(d) : d;
  const raised = atLevel(foe, Math.max(foe.level + (foe.boss ? 3 : 5), 10) + tier * 2);
  return { ...raised, hp: Math.round(raised.hp * (foe.boss ? 1.15 : 1.3)),
    xp: Math.round(raised.xp * 1.2), reads: true };
}
/** Outdoors the last of a group may be the one to look out for, once per group and only in these; below ground it is one in four. */
const OLD_HANDS: Record<string, number> = { wolves_n: 0, wolves_w: 0, road_w: 1, stock2: 1, tower: 0, elder1: 0, chapel: 2, ore: 2, south: 0, cause: 0, yard1: 1, yard2: 1, stock1: 1 };
/** What an ordinary foe is made from: `place` is its group outdoors or its zone below ground, `i` its number there. */
export function foeFor(s: Told, type: string, place: string, i: number, outdoors = true): EnemyDef {
  const d = ENEMIES[type]; if (d.boss) return d; const tide = tideOf(s), u = atLevel(d, d.level + liftOf(place, tide));
  return tide >= 1 && !TAME.has(place) && (outdoors ? OLD_HANDS[place] === i : i % 4 === 1) ? veteran(u) : u;
}
