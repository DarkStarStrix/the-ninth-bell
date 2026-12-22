import type { PlayerState } from '../core/GameState';
import type { WeaponId } from '../data/dragon';

export const MAX_SHARP = 10;
export const TEMPERS = [
  { id: 'keen', title: 'Keen', effect: '+4% critical chance' },
  { id: 'heavy', title: 'Hammered', effect: '+10% posture damage' },
  { id: 'still', title: 'Still', effect: '10% less mind cost' },
  { id: 'light', title: 'Feathered', effect: '+3 stamina per second' },
];
export const sockets = (lv: number) => Number(lv >= 7) + Number(lv >= MAX_SHARP);
export function legalTempers(lv: number, entries: string[]) {
  return [...new Set(entries)].filter(id => TEMPERS.some(t => t.id === id)).slice(0, sockets(lv));
}
/** The smith can lift a temper to try a different pairing. Neither operation
 * changes the level of the steel or releases the Seals it cost. */
export function temper(p: PlayerState, weapon: WeaponId, id: string) {
  const current = p.tempers[weapon];
  if (current.includes(id)) {
    p.tempers[weapon] = current.filter(t => t !== id);
    return true;
  }
  const next = legalTempers(p.blades[weapon], [...current, id]);
  if (!next.includes(id)) return false;
  p.tempers[weapon] = next;
  return true;
}
