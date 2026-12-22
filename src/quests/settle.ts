import type { SaveData } from '../core/GameState';
import { BUILT, VOICES, holds } from '../data/voices';
import { QUEST, chapters, nextChapter } from '../data/quests';
import * as Inv from '../inventory/Inventory';
/**
 * Brings a save into line with the chapters this build has. Runs on every load, because a chapter can arrive in an update
 * between two sittings. It never takes away progress: whoever is past a chapter counts as having done it.
 * Returns the quests to start.
 */
export function settle(s: SaveData): string[] {
  const q = s.quests, f = s.world.flags, w = s.world, done = (id: string, stage: number) => { if (!q[id]?.done) q[id] = { stage, progress: [], done: true }; };
  const start: string[] = [], over = !!f.ending, inside = !!f.inner_gate || w.defeated.includes('regent') || !!q.m3?.done || (q.m3?.stage ?? 0) >= 2;
  // An ending closes every chapter before it, even for someone who ran past a few.
  if (over) { for (const id of chapters()) if (id !== 'm_dragon') done(id, QUEST[id].stages.length - 1); if (q.m_dragon && !q.m_dragon.done) delete q.m_dragon; }
  else if (q.m2?.done || f.gate_open && !q.m2) {
    if (!q.m2) done('m2', 1);
    if (!BUILT.has('foundry')) { delete q.m_flame; if (!q.m3) start.push('m3'); }
    else if (inside) { done('m_flame', 2); if (!q.m3) start.push('m3'); }
    // A prior release could put the player at the inner gate before the
    // Foundry existed. Keep the stage and key while the inserted chapter runs.
    else if (!q.m_flame) start.push('m_flame');
    else if (q.m_flame.done && !q.m3) start.push('m3');
    if (q.m3?.done) { if (BUILT.has('belfry')) { if (!q.m_dragon) start.push('m_dragon'); } else { delete q.m_dragon; q.m3 = { stage: 3, progress: [0] }; } }
  }
  // Marl's glass is only half of the voice once the Choir exists. Without the Choir it is the whole of it.
  if (holds(s.player, 'dry_tongue') && !holds(s.player, 'voice_water') && !BUILT.has('choir')) { Inv.remove(s.player, 'dry_tongue', 1); Inv.add(s.player, 'voice_water', 1); }
  // A voice always counts: a tongue that was taken but lost from the bag comes back.
  for (const [v, p] of [['voice_root', 'p_root'], ['voice_stone', 'p_stone'], ['voice_flame', 'p_flame']] as const) if (w.opened.includes(p) && !holds(s.player, v)) Inv.add(s.player, v, 1);
  if (BUILT.has('foundry') && (inside || over) && !holds(s.player, 'voice_flame')) Inv.add(s.player, 'voice_flame', 1);
  if (BUILT.has('choir') && w.opened.includes('p_water') && !holds(s.player, 'voice_water')) Inv.add(s.player, 'voice_water', 1);
  if ((!w.tracked || w.tracked === 'm3' || !q[w.tracked] || q[w.tracked].done) && q.m_flame && !q.m_flame.done) w.tracked = 'm_flame';
  if (!w.tracked || !q[w.tracked] || q[w.tracked].done) w.tracked = Object.keys(q).find(id => id.startsWith('m') && !q[id].done) ?? Object.keys(q).find(id => !q[id].done) ?? null;
  return start;
}
/** The door under the Keep stays shut until the bell's fourth voice is found. Whoever has been through it before may still pass. */
export const wantsFlame = (s: SaveData) => BUILT.has('foundry') && !s.quests.m_flame?.done && !s.world.flags.inner_gate && !s.world.flags.ending;
export const undercroftShut = (s: SaveData) => wantsFlame(s) && !s.world.bells.includes('b_undercroft') && !holds(s.player, 'undercroft_key');
export const heard = (s: SaveData) => VOICES.filter(v => s.world.flags['heard_' + v.slice(6)]).length;
export { nextChapter };
