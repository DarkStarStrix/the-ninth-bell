import type { SaveData, PlayerState } from '../core/GameState';
import { DRAGON_XP, WEAPON_XP, tierOf, type WeaponId } from '../data/dragon';

// A bond follows an existing mastery track. Changing blades never cancels the boon.
export const BONDS = [
  { quest: 's_wolf', name: 'Corin', track: 'wakizashi', stat: 'dodgeCost', step: -0.03, effect: 'dodge stamina cost' },
  { quest: 's_iron', name: 'Oswin', track: 'odachi', stat: 'maxPosture', step: 0.04, effect: 'guard capacity' },
  { quest: 's_petal', name: 'Bettany', track: 'elements', stat: 'mpRegen', step: 0.05, effect: 'mind recovery' },
  { quest: 's_token', name: 'Wilmot', track: 'tanto', stat: 'spRegen', step: 0.03, effect: 'stamina recovery' },
  { quest: 's_ledger', name: 'Ansgar', track: 'katana', stat: 'deflect', step: 0.03, effect: 'deflect window' },
  { quest: 's_names', name: 'Ysolt', track: 'elements', stat: 'mindCost', step: -0.02, effect: 'mind cost' },
] as const;
export type Bond = typeof BONDS[number];
export const teachers = BONDS.map(b => ({ ...b, id: b.quest }));
export type BondId = typeof teachers[number]['id'];
export const bondFor = (id: unknown) => teachers.find(b => b.id === id);
type History = Pick<SaveData, 'quests'>;
export function canFollow(save: History, id: unknown) {
  const b = bondFor(id);
  if (!b) return false;
  return !!save.quests[b.quest]?.done;
}

export function bondProgress(p: PlayerState, track: WeaponId | 'elements') {
  const xp = track === 'elements' ? p.dm : p.wm[track];
  const thresholds = track === 'elements' ? DRAGON_XP : WEAPON_XP;
  const rank = tierOf(xp, thresholds) + 1;
  return { rank, xp, next: thresholds[rank] };
}

export function chooseBond(save: SaveData, id: string, inCombat: boolean): boolean {
  const bond = bondFor(id);
  if (inCombat || !bond || !canFollow(save,id)) return false;
  if (save.player.bond === id) delete save.player.bond;
  else save.player.bond = bond.id;
  return true;
}
