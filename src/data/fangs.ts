import type { Move } from './kinryu';
import type { SaveData } from '../core/GameState';
import { VOICES, holds } from './voices';

export type Lair = 'gale' | 'storm' | 'choir' | 'foundry';
export interface Fang {
  zone: Lair; id: string; name: string; label: string; bar: number; ox: number;
  hp: number; level: number; color: number; hint: string; trial: Move[];
  keeper: string; tactic: string;
}
export const FANGS: Fang[] = [
  { zone: 'gale', id: 'zephyr', name: 'Sedgewing', label: 'Wind', bar: 0, ox: 3000, keeper: 'warden', tactic: 'Twin wind rings. Jump both waves.', hp: 2630, level: 4, color: 0x74edb6,
    hint: 'Jump the wind ring. Answer the landing with fire.', trial: ['gale', 'charge', 'claws'] },
  { zone: 'storm', id: 'fulgur', name: 'Ironclap', label: 'Thunder', bar: 1, ox: 3400, keeper: 'guardian', tactic: 'Forked lightning. Exit the line of strikes.', hp: 3700, level: 5, color: 0xb490ff,
    hint: 'Cross the lightning line, then cut with wind.', trial: ['bolts', 'slam', 'roar'] },
  { zone: 'choir', id: 'rime', name: 'Stillwater', label: 'Ice', bar: 2, ox: 2200, keeper: 'precentor', tactic: 'An ice crown falls. Step into the gap.', hp: 4370, level: 6, color: 0x61d5ff,
    hint: 'Step between the shards. Thunder splits the ice.', trial: ['frost', 'coil', 'icicles'] },
  { zone: 'foundry', id: 'ember', name: 'Cinderwake', label: 'Fire', bar: 3, ox: 2600, keeper: 'founder', tactic: 'Two curtains of fire. Find the safe lane.', hp: 5090, level: 8, color: 0xff7239,
    hint: 'Move between the falling embers. Cool the throat with ice.', trial: ['meteors', 'charge', 'fire'] },
];
export const fangOf = (id: string) => FANGS.find(x => x.id === id);
export const lair = (zone: string) => FANGS.find(x => x.zone === zone);
export const fangItem = (f: Fang) => VOICES[f.bar];
export const missingFangs = (s: SaveData) => FANGS.filter(f => !holds(s.player, fangItem(f)));
export const canSummon = (s: SaveData) => s.world.defeated.includes('regent') && !!s.world.flags.idony_asked && !missingFangs(s).length;
