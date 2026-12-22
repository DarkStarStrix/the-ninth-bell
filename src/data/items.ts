export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type ItemKind = 'fitting' | 'seal' | 'tsuba' | 'head' | 'body' | 'charm' | 'consumable' | 'material' | 'quest';
/** The four blades are always carried. Fittings and seals change how they behave; a tsuba is what guards the hand. */
export type Slot = 'fitting' | 'seal' | 'tsuba' | 'head' | 'body' | 'charm';
export const SLOTS: Slot[] = ['fitting', 'seal', 'tsuba', 'head', 'body', 'charm'];
export type StatusId = 'burn' | 'chill' | 'shock' | 'gale' | 'sear' | 'poison' | 'bleed';

export interface StatBlock { phys?: number; elem?: number; defense?: number; hp?: number; mp?: number; sp?: number; crit?: number; speed?: number; mpRegen?: number; spRegen?: number; guard?: number; deflect?: number; posture?: number; atb?: number; str?: number; dex?: number; mag?: number }
export interface ItemDef {
  id: string; name: string; kind: ItemKind; rarity: Rarity; icon: string; desc: string; value: number; stack?: number;
  stats?: StatBlock;
  /** body-part source for armour */
  look?: { src: 'knight' | 'barbarian' | 'mage' | 'rogue'; hue?: number; sat?: number; val?: number; cape?: boolean };
  use?: { hp?: number; mp?: number; sp?: number; cure?: boolean; buff?: { id: string; time: number } };
}
export const RARITY_COLOR: Record<Rarity, string> = { common: '#cfc6b4', uncommon: '#8fc46a', rare: '#6aa9e0', epic: '#c08ae8', legendary: '#f0a63c' };
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

const L: ItemDef[] = [
  // --- fittings: worked into the hilt, felt in every cut
  { id: 'iron_menuki', name: 'Iron Menuki', kind: 'fitting', rarity: 'uncommon', icon: 'ore', value: 45, stats: { phys: 2, posture: 0.05 }, desc: 'Two small iron knots under the wrap. They sit exactly where a tired hand slips.' },
  { id: 'bone_menuki', name: 'Bone Menuki', kind: 'fitting', rarity: 'uncommon', icon: 'crossed-bones', value: 80, stats: { phys: 3, crit: 5 }, desc: 'It has opinions about where to cut.' },
  { id: 'fennick_cord', name: 'Fennick Grip-cord', kind: 'fitting', rarity: 'uncommon', icon: 'ribbon', value: 95, stats: { phys: 4, crit: 3 }, desc: 'Braided by a mining family for people who cannot afford to drop things.' },
  { id: 'marl_knot', name: "Marl's Red Knot", kind: 'fitting', rarity: 'rare', icon: 'ribbon', value: 210, stats: { phys: 6, posture: 0.15 }, desc: 'Tied by a farmer, retied by a captain.' },
  { id: 'cinder_habaki', name: 'Cinder Habaki', kind: 'fitting', rarity: 'rare', icon: 'burning-embers', value: 240, stats: { phys: 5, elem: 5 }, desc: 'Oswin quenched the collar in lamp oil. It never quite went out.' },
  { id: 'hollow_habaki', name: 'Hollowguard Habaki', kind: 'fitting', rarity: 'epic', icon: 'ring', value: 420, stats: { phys: 9, hp: 20, posture: 0.2 }, desc: 'It hums a note just below hearing.' },
  { id: 'clapper', name: 'The First Clapper', kind: 'fitting', rarity: 'legendary', icon: 'ringing-bell', value: 900, stats: { phys: 10, crit: 6, atb: 0.15 }, desc: 'A sliver of the oldest bell in the Vale, set in the pommel. Every blow tolls, and the dead remember to be afraid.' },
  // --- seals: paper, wax and intent, for the element in the blade
  { id: 'wind_seal', name: 'Traveller\'s Seal', kind: 'seal', rarity: 'common', icon: 'scroll-unfurled', value: 40, stats: { elem: 2, mp: 10 }, desc: 'Sold to anyone going north. Few come back to complain.' },
  { id: 'birch_seal', name: 'Birch Seal', kind: 'seal', rarity: 'uncommon', icon: 'wax-seal', value: 80, stats: { elem: 5, mp: 20, mpRegen: 1 }, desc: 'Ysolt pressed it on a long night watch. Chants come easier through it.' },
  { id: 'corin_seal', name: "Corin's Hunting Seal", kind: 'seal', rarity: 'rare', icon: 'wax-seal', value: 230, stats: { elem: 7, crit: 5, atb: 0.1 }, desc: 'Notched forty-one times. Corin says they are for years. The last one is for a wolf.' },
  { id: 'ossuary_seal', name: 'Ossuary Seal', kind: 'seal', rarity: 'epic', icon: 'rune-sword', value: 390, stats: { elem: 10, crit: 6 }, desc: 'The wax was never wax.' },
  { id: 'hush_seal', name: "Hush-singer's Seal", kind: 'seal', rarity: 'epic', icon: 'scroll-unfurled', value: 400, stats: { elem: 12, mp: 40, mpRegen: 2 }, desc: 'A song with the sound taken out, folded very small.' },
  // --- tsuba
  { id: 'oak_tsuba', name: 'Oak Tsuba', kind: 'tsuba', rarity: 'common', icon: 'round-shield', value: 18, stats: { defense: 1, guard: 0.03 }, desc: 'Part of a barrel, once.' },
  { id: 'watch_tsuba', name: 'Vale Watch Tsuba', kind: 'tsuba', rarity: 'uncommon', icon: 'checked-shield', value: 95, stats: { defense: 4, guard: 0.08, deflect: 0.01 }, desc: 'The Watch is long disbanded. The guard has not been told.' },
  { id: 'thorn_tsuba', name: 'Thorn Tsuba', kind: 'tsuba', rarity: 'rare', icon: 'spiked-shield', value: 220, stats: { defense: 6, guard: 0.1, posture: 0.1 }, desc: 'Discourages leaning.' },
  { id: 'regent_tsuba', name: "Regent's Tsuba", kind: 'tsuba', rarity: 'epic', icon: 'shield-echoes', value: 440, stats: { defense: 10, guard: 0.14, hp: 25, deflect: 0.02 }, desc: 'Carrow colours, faded to the grey of old breath.' },
  // --- armour
  { id: 'ringer_garb', name: "Ringer's Garb", kind: 'body', rarity: 'common', icon: 'shirt', value: 10, stats: { defense: 3 }, look: { src: 'rogue', cape: false }, desc: 'Wool and waxed leather. Warm enough for belfries.' },
  { id: 'hide_coat', name: 'Wolfhide Coat', kind: 'body', rarity: 'uncommon', icon: 'leather-armor', value: 90, stats: { defense: 9, sp: 15, dex: 1 }, look: { src: 'barbarian', cape: true }, desc: 'Sewn by Corin. Smells of smoke and patience.' },
  { id: 'vale_robe', name: 'Moonpetal Robe', kind: 'body', rarity: 'rare', icon: 'robe', value: 220, stats: { defense: 8, mp: 45, mpRegen: 2, mag: 3 }, look: { src: 'mage', cape: true }, desc: 'Dyed with flowers that only open for the dead.' },
  { id: 'watch_plate', name: 'Vale Watch Plate', kind: 'body', rarity: 'rare', icon: 'breastplate', value: 260, stats: { defense: 19, hp: 30, speed: -0.02 }, look: { src: 'knight', cape: true }, desc: 'Oswin re-riveted it in one night and refused to say for whom.' },
  { id: 'hollow_plate', name: 'Hollowguard Plate', kind: 'body', rarity: 'epic', icon: 'abdominal-armor', value: 480, stats: { defense: 27, hp: 45, str: 2 }, look: { src: 'knight', hue: 0.62, sat: 0.5, val: 0.62, cape: true }, desc: 'Empty for sixty years, and it kept standing guard.' },
  { id: 'hood', name: "Ringer's Hood", kind: 'head', rarity: 'common', icon: 'hood', value: 14, stats: { defense: 2, crit: 1 }, look: { src: 'rogue' }, desc: 'Keeps the pigeons off.' },
  { id: 'bear_hat', name: 'Bearskin Cap', kind: 'head', rarity: 'uncommon', icon: 'bear-head', value: 75, stats: { defense: 5, sp: 12 }, look: { src: 'barbarian' }, desc: 'The bear was, by all accounts, elderly and at peace with it.' },
  { id: 'star_hat', name: 'Wide-Brim of the Quiet Order', kind: 'head', rarity: 'rare', icon: 'pointy-hat', value: 180, stats: { defense: 4, mp: 30, mag: 2 }, look: { src: 'mage' }, desc: 'Worn by those who listen for a living.' },
  { id: 'watch_helm', name: 'Vale Watch Helm', kind: 'head', rarity: 'rare', icon: 'visored-helm', value: 190, stats: { defense: 11, hp: 15 }, look: { src: 'knight' }, desc: 'The visor whistles faintly at a sprint.' },
  { id: 'charm_wren', name: 'Wren Feather Charm', kind: 'charm', rarity: 'uncommon', icon: 'feather', value: 60, stats: { speed: 0.05, spRegen: 3 }, desc: 'Pell says it is lucky. Pell says that about most things.' },
  { id: 'charm_brother', name: "Miner's Pay-token", kind: 'charm', rarity: 'rare', icon: 'token', value: 150, stats: { hp: 30, defense: 5 }, desc: 'Never spent. Worn smooth by two thumbs.' },
  { id: 'charm_names', name: 'The String of Names', kind: 'charm', rarity: 'legendary', icon: 'prayer-beads', value: 700, stats: { hp: 30, mp: 30, sp: 20, crit: 8, elem: 6, phys: 4 }, desc: 'Five stones, five names, and someone at last to say them.' },
  { id: 'charm_eye', name: 'Guardian Heartstone', kind: 'charm', rarity: 'epic', icon: 'rock-golem', value: 330, stats: { defense: 10, guard: 0.05, str: 3 }, desc: 'Still warm. Still, if you listen, deciding.' },
  // --- consumables
  { id: 'potion_hp', name: 'Redroot Draught', kind: 'consumable', rarity: 'common', icon: 'health-potion', value: 14, stack: 20, use: { hp: 80 }, desc: 'Restores 80 health. Tastes like a dare.' },
  { id: 'potion_hp2', name: 'Strong Redroot Draught', kind: 'consumable', rarity: 'uncommon', icon: 'health-potion', value: 38, stack: 20, use: { hp: 200, cure: true }, desc: 'Restores 200 health and clears ailments.' },
  { id: 'potion_mp', name: 'Moonpetal Tincture', kind: 'consumable', rarity: 'common', icon: 'magic-potion', value: 16, stack: 20, use: { mp: 60 }, desc: 'Restores 60 Mind. Best served in the dark.' },
  { id: 'stew', name: "Hob's Mutton Stew", kind: 'consumable', rarity: 'common', icon: 'cauldron', value: 10, stack: 10, use: { hp: 35, sp: 100, buff: { id: 'fed', time: 180 } }, desc: 'Restores 35 health and quickens stamina recovery for three minutes.' },
  // --- materials
  { id: 'iron_ore', name: 'Hill Iron Ore', kind: 'material', rarity: 'common', icon: 'ore', value: 6, stack: 99, desc: 'Red-veined and heavy. Oswin can make something of it.' },
  { id: 'redroot', name: 'Redroot', kind: 'material', rarity: 'common', icon: 'root-tip', value: 4, stack: 99, desc: 'Grows where the ground has been disturbed.' },
  { id: 'moonpetal', name: 'Moonpetal', kind: 'material', rarity: 'uncommon', icon: 'lotus-flower', value: 9, stack: 99, desc: 'Glows faintly, as though remembering a lamp.' },
  { id: 'wolf_pelt', name: 'Wolf Pelt', kind: 'material', rarity: 'common', icon: 'animal-hide', value: 8, stack: 99, desc: 'Thick and grey.' },
  { id: 'bone_dust', name: 'Restless Bone', kind: 'material', rarity: 'common', icon: 'crossed-bones', value: 5, stack: 99, desc: 'It turns, very slightly, to point north.' },
  { id: 'hush_shard', name: 'Hush Shard', kind: 'material', rarity: 'rare', icon: 'crystal-growth', value: 30, stack: 99, desc: 'Hold it to your ear and you hear nothing at all, enormously.' },
  // --- quest
  { id: 'voice_root', name: 'Wind Fang · Voice of Root', kind: 'quest', rarity: 'legendary', icon: 'oak-leaf', value: 0, desc: 'A bell-tongue of living oak. It creaks when the wind is wrong. While you hold it, wind chants are 15% quicker.' },
  { id: 'voice_stone', name: 'Thunder Fang · Voice of Stone', kind: 'quest', rarity: 'legendary', icon: 'stone-block', value: 0, desc: 'A bell-tongue cut from the mountain. Impossibly deep. While you hold it, thunder chants are 15% quicker.' },
  { id: 'voice_water', name: 'Ice Fang · Voice of Water', kind: 'quest', rarity: 'legendary', icon: 'drop', value: 0, desc: 'A bell-tongue of green glass that is never dry. While you hold it, ice chants are 15% quicker.' },
  { id: 'voice_flame', name: 'Fire Fang · Voice of Flame', kind: 'quest', rarity: 'legendary', icon: 'burning-embers', value: 0, desc: 'A bell-tongue of bronze that never set. While you hold it, fire chants are 15% quicker. All four voices together ease the Golden chant.' },
  { id: 'dry_tongue', name: 'The Dry Tongue', kind: 'quest', rarity: 'rare', icon: 'drop', value: 0, desc: 'Green glass from the font of the Drowned Chapel. It has never rung for anyone. It ought to be wet.' },
  { id: 'undercroft_key', name: 'Undercroft Key', kind: 'quest', rarity: 'rare', icon: 'skeleton-key', value: 0, desc: 'Opens the inner gate beneath Carrow Keep.' },
  { id: 'pay_token', name: "Wilmot's Pay-token", kind: 'quest', rarity: 'uncommon', icon: 'token', value: 0, desc: "A miner's brass token, stamped W. FENNICK." },
  { id: 'toll_ledger', name: 'The Toll Ledger', kind: 'quest', rarity: 'uncommon', icon: 'notebook', value: 0, desc: "Proof of whose grain went to the Keep while the lake farms starved. Maud's signature is at the foot of every page. At the head of each, in a Keep hand: for the upkeep of the quiet." },
  { id: 'name_stone', name: 'Name-stone', kind: 'quest', rarity: 'rare', icon: 'stone-tablet', value: 0, stack: 9, desc: 'A river pebble with a name scratched into it. The dead carry these so they can be called.' },
];
export const ITEMS: Record<string, ItemDef> = Object.fromEntries(L.map(i => [i.id, i]));

export interface Recipe { id: string; out: string; qty: number; needs: Record<string, number>; gold: number; station: 'smith' | 'herbal' | 'any'; flag?: string }
export const RECIPES: Recipe[] = [
  { id: 'r_hp', out: 'potion_hp', qty: 1, needs: { redroot: 2 }, gold: 0, station: 'any' },
  { id: 'r_mp', out: 'potion_mp', qty: 1, needs: { moonpetal: 1, redroot: 1 }, gold: 0, station: 'any' },
  { id: 'r_hp2', out: 'potion_hp2', qty: 1, needs: { redroot: 3, moonpetal: 1, bone_dust: 1 }, gold: 5, station: 'herbal' },
  { id: 'r_coat', out: 'hide_coat', qty: 1, needs: { wolf_pelt: 4 }, gold: 20, station: 'smith' },
  { id: 'r_cinder', out: 'cinder_habaki', qty: 1, needs: { iron_ore: 6, hush_shard: 1 }, gold: 60, station: 'smith' },
  { id: 'r_thorn', out: 'thorn_tsuba', qty: 1, needs: { iron_ore: 5, bone_dust: 4 }, gold: 50, station: 'smith' },
];
export const MAX_UPGRADE = 5;
export const upgradeCost = (level: number) => ({ iron_ore: 2 + level, hush_shard: level >= 3 ? 1 : 0, gold: 20 + level * 25 });

export const SHOPS: Record<string, { name: string; stock: string[]; markup: number; station: 'smith' | 'herbal' }> = {
  oswin: { name: "Pike's Forge", markup: 1.5, station: 'smith', stock: ['iron_menuki', 'fennick_cord', 'watch_tsuba', 'watch_helm', 'watch_plate', 'iron_ore'] },
  bettany: { name: "Crake's Sundries", markup: 1.4, station: 'herbal', stock: ['potion_hp', 'potion_hp2', 'potion_mp', 'redroot', 'moonpetal', 'wind_seal', 'birch_seal', 'hood', 'bear_hat', 'star_hat', 'vale_robe'] },
};
