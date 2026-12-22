import { buildLair } from './elemental';
import { FANGS } from '../../data/fangs';
import { buildInterior } from '../Interiors';
import { buildRootvault } from './rootvault';
import { buildBelfry } from './belfry';
import { ARENA } from '../../data/kinryu';
import type { DungeonDef, DungeonId, Zone } from './types';
export type { Built, DungeonDef, DungeonId, Flags, Interior, Logic, Parts, Spawn, Zone } from './types';

const L: DungeonDef[] = [
  { id: 'undercroft', name: 'The Undercroft', sub: 'Every bell he ever silenced', enter: 'Go down into the Undercroft', ox: 1000, air: { fog: 0x17122c, density: 0.015, amb: 0x8f87bc, ambI: 1.75 }, blight: 1, mood: 'hush', step: 'stone', bell: 'b_undercroft', build: buildInterior },
  { id: 'mine', name: 'Deepdelve', sub: 'The last shift never came up', enter: 'Enter Deepdelve Mine', ox: 1400, air: { fog: 0x0f1322, density: 0.02, amb: 0x9298b4, ambI: 1.7 }, blight: 0.1, mood: 'hush', step: 'dirt', bulge: true, build: buildInterior },
  { id: 'rootvault', name: 'The Rootvault', sub: 'It is all ears', enter: 'Climb down among the roots', ox: 1800, air: { fog: 0x182824, density: 0.0125, amb: 0x9ab8aa, ambI: 1.75 }, blight: 0.1, mood: 'hush', step: 'dirt', bell: 'b_rootvault', build: buildRootvault },
  ...FANGS.map(({ zone: id, ox, bar }): DungeonDef => ({
    id, ox, from: bar === 0 ? 'rootvault' : bar === 1 ? 'mine' : 'vale', build: buildLair,
    name: ['The High Boughs', 'The Fulminary', 'The Drowned Choir', 'The Bell Foundry'][bar],
    sub: ['A nest above the roots', 'The mountain draws breath', 'Two voices under the lake', 'Blood and bronze'][bar],
    enter: ['Climb to the Wind Dragon', 'Follow the thunder below', 'Descend into the Drowned Choir', 'Ride the lift to the Bell Foundry'][bar],
    air: { fog: [0x254740, 0x262038, 0x122f42, 0x431d19][bar], density: 0.015,
      amb: [0xbce6cc, 0xb2a7df, 0x92c3dc, 0xe7a282][bar], ambI: 1.9 },
    blight: 0.12, mood: bar === 0 ? 'explore' : 'hush', step: bar === 0 ? 'wood' : 'stone', bell: 'b_' + id,
  })),
  { id: 'belfry', name: 'The Belfry', sub: 'Under the open sky', enter: 'Climb to the Belfry', ox: ARENA.x, air: null, vista: true, blight: 0.15, mood: 'night', step: 'stone', bell: 'b_belfry', from: 'undercroft', build: buildBelfry },
];
/** Every dungeon that can be entered. Origins: undercroft 1000, mine 1400, rootvault 1800, choir 2200, foundry 2600, gale 3000, storm 3400, belfry above the Keep. */
export const DUNGEONS = Object.fromEntries(L.map(d => [d.id, d])) as Partial<Record<DungeonId, DungeonDef>>;
export const dungeon = (z: string): DungeonDef | undefined => DUNGEONS[z as DungeonId];
export const isZone = (z: string): z is Zone => z === 'vale' || !!dungeon(z);
/** Which dungeon owns this stretch of the world. */
export const dungeonAt = (x: number) => (x < 700 ? undefined : L.find(d => Math.abs(x - d.ox) < 200));
export const dungeonOfBell = (bell: string) => L.find(d => d.bell === bell);
