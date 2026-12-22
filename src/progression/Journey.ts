import { newGame, type SaveData } from '../core/GameState';
import { ITEMS } from '../data/items';

/** Keep the character, begin a fresh Vale. The original can still be loaded. */
export function nextJourney(completed: SaveData): SaveData | null {
  if (![1, 2].includes(completed.world.flags.ending)) return null;
  const s = newGame(completed.player.difficulty), p = structuredClone(completed.player);
  p.inv = p.inv.filter(stack => ITEMS[stack.id].kind !== 'quest');
  delete p.bond; delete p.news;
  p.hp = s.player.hp; p.mp = s.player.mp; p.sp = s.player.sp;
  s.player = p;
  s.world.journey = (completed.world.journey ?? 0) + 1;
  return s;
}
