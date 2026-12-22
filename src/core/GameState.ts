import type { WeaponId } from '../data/dragon';
import type { Slot } from '../data/items';
import { ITEMS } from '../data/items';

export interface Stack { id: string; qty: number; up?: number }
export type AttrId = 'str' | 'end' | 'dex' | 'agi' | 'mag';
/** The Dragon's Blessing: five abilities that grow only by being used. */
export const ATTRS: { id: AttrId; name: string; desc: string }[] = [
  { id: 'str', name: 'Strength', desc: 'Physical damage. Grows by landing blows.' },
  { id: 'end', name: 'Endurance', desc: 'Health, stamina and posture. Grows by being struck and by guarding.' },
  { id: 'dex', name: 'Dexterity', desc: 'Critical hits and handling. Grows by deflecting and by arts.' },
  { id: 'agi', name: 'Agility', desc: 'Speed and lighter dodges. Grows by evading.' },
  { id: 'mag', name: 'Magic', desc: 'Mind and elemental damage. Grows by chanting.' },
];
export type Difficulty = 'story' | 'adventurer' | 'legend';
export const DIFFICULTY: Record<Difficulty, { name: string; desc: string; dmg: number; window: number; hp: number }> = {
  story: { name: 'Tale', desc: 'For the story. Blows are softer and deflections more forgiving.', dmg: 0.55, window: 0.08, hp: 0.8 },
  adventurer: { name: 'Adventurer', desc: 'As intended. Learn what each enemy does and answer it.', dmg: 1, window: 0.02, hp: 1 },
  legend: { name: 'Legend', desc: 'Little room for error. Mastery matters more than numbers.', dmg: 1.45, window: -0.03, hp: 1.15 },
};
export interface Known { seen: number; kills: number; el: string[] }
export interface Appearance { head: 'knight' | 'barbarian' | 'mage' | 'rogue'; cloth: number; skin: number }
export interface PlayerState {
  /** One teacher from the current campaign. */
  bond?: import('../progression/Bonds').BondId;
  name: string; look: Appearance; difficulty: Difficulty;
  level: number; xp: number; attrs: Record<AttrId, number>;
  hp: number; mp: number; sp: number; gold: number;
  inv: Stack[]; equip: Partial<Record<Slot, Stack>>;
  active: WeaponId; /** Sharpening level of each blade. */ blades: Record<WeaponId, number>; /** Mastery experience. */ wm: Record<WeaponId, number>; dm: number; bestiary: Record<string, Known>;
  /** Lessons learned from the Dragon Scroll. */ scroll: string[]; /** Seals held, by where each came from. */ seals: string[]; /** The Seal pressed into each open page. */ pages: Partial<Record<WeaponId | 'elements', string>>;
  /** What the smith worked into each blade at +7 and +10. */ tempers: Record<WeaponId, string[]>; /** Bell Trials: highest rank won and best time at each, by foe. */ trials: Record<string, { rank: number; best: number[] }>; /** An older save has not been told yet what is new. */ news?: number;
}
export interface QuestState { stage: number; /** The stage's own name, when it has one. */ at?: string; progress: number[]; done?: boolean }
export interface WorldState {
  journey?: number; seed: number; hours: number; day: number; pos: [number, number, number]; yaw: number; zone: string;
  flags: Record<string, number>; discovered: string[]; bells: string[]; opened: string[]; harvested: Record<string, number>;
  defeated: string[]; seen: number[]; lastBell: string; playSeconds: number; deaths: number; kills: number; tracked: string | null;
}
export interface SaveData { version: number; savedAt: number; player: PlayerState; quests: Record<string, QuestState>; world: WorldState }
export const SAVE_VERSION = 6;
export const WORLD_SEED = 90210;

export const ALARIC: Appearance = { head: 'rogue', cloth: 0.62, skin: 0 };
export function newGame(difficulty: Difficulty = 'adventurer'): SaveData {
  return {
    version: SAVE_VERSION, savedAt: 0,
    player: { name: 'Alaric Veyne', look: { ...ALARIC }, difficulty, level: 1, xp: 0, attrs: { str: 10, end: 10, dex: 10, agi: 10, mag: 10 }, hp: 9999, mp: 9999, sp: 9999, gold: 25, inv: [{ id: 'potion_hp', qty: 3 }, { id: 'potion_mp', qty: 1 }], equip: { tsuba: { id: 'oak_tsuba', qty: 1 }, body: { id: 'ringer_garb', qty: 1 } }, active: 'katana', blades: { katana: 0, odachi: 0, wakizashi: 0, tanto: 0 }, wm: { katana: 0, odachi: 0, wakizashi: 0, tanto: 0 }, dm: 0, bestiary: {}, scroll: [], seals: [], pages: {}, tempers: { katana: [], odachi: [], wakizashi: [], tanto: [] }, trials: {} },
    quests: {},
    world: { seed: WORLD_SEED, hours: 6.6, day: 1, pos: [NaN, NaN, NaN], yaw: 0, zone: 'vale', flags: {}, discovered: [], bells: [], opened: [], harvested: {}, defeated: [], seen: [], lastBell: '', playSeconds: 0, deaths: 0, kills: 0, tracked: null },
  };
}
export const itemOf = (s?: Stack) => (s ? ITEMS[s.id] : undefined);
