import type { StatusId } from './items';
/** The Dragon Arms system as data: four weapons, five elements, sixteen enchantments, twenty-four arts and their mastery. */
export type WeaponId = 'katana' | 'odachi' | 'wakizashi' | 'tanto';
export type Element = 'fire' | 'ice' | 'wind' | 'thunder' | 'golden';
export type Affinity = 'weak' | 'neutral' | 'resist' | 'null' | 'repel' | 'drain';
export type MasteryTier = 0 | 1 | 2 | 3;
export const TIERS = ['Basic', 'Intermediate', 'Advanced', 'Legendary'] as const;
export const WEAPON_IDS: WeaponId[] = ['katana', 'odachi', 'wakizashi', 'tanto'];
export const ELEMENT_IDS: Element[] = ['fire', 'ice', 'wind', 'thunder'];

/** One committed cut. Times are in seconds; startup is `from`, active frames run to `to`, the rest is recovery. */
export interface Swing { clip: string; dur: number; from: number; to: number; range: number; arc: number; mult: number; sp: number; lunge: number; posture: number; knock: number }
export interface WeaponDef { id: WeaponId; name: string; kind: string; jp: string; spec: string; desc: string; tree: string; icon: string; damage: number; mw: number; crit: number; atb: number; deflect: number; guard: number; move: number; bars: [number, number, number, number]; combo: Swing[]; heavy: Swing; draw: Swing; two?: boolean }
const s = (clip: string, dur: number, from: number, to: number, range: number, arc: number, mult: number, posture: number, lunge: number, knock = 2, sp = 0): Swing => ({ clip, dur, from, to, range, arc, mult, posture, lunge, knock, sp });
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  katana: { id: 'katana', name: 'Higashi no Kinryū', kind: 'Katana', jp: '刀', spec: '82 cm blade, 920 g', tree: 'Precision', icon: 'katana', desc: 'Balanced offence, precise deflections and the widest range of elemental applications.', damage: 13, mw: 1, crit: 5, atb: 1, deflect: 0.21, guard: 0.72, move: 1, bars: [3, 3, 3, 4],
    combo: [s('1H_Melee_Attack_Slice_Diagonal', 0.54, 0.17, 0.3, 2.5, 115, 1, 9, 2.8), s('1H_Melee_Attack_Rising', 0.54, 0.17, 0.3, 2.5, 135, 1.05, 9, 2.6), s('1H_Melee_Attack_Stab', 0.6, 0.22, 0.34, 2.9, 55, 1.25, 11, 4), s('1H_Melee_Attack_Jump_Chop', 0.86, 0.42, 0.55, 2.9, 110, 1.9, 20, 5, 5)],
    heavy: s('1H_Melee_Attack_Chop', 0.86, 0.36, 0.5, 3, 80, 2.1, 26, 7, 5, 16), draw: s('1H_Melee_Attack_Slice_Horizontal', 0.5, 0.12, 0.28, 3.1, 160, 1.6, 20, 8, 4) },
  odachi: { id: 'odachi', name: 'Eastern Ōdachi', kind: 'Ōdachi', jp: '大', spec: '128 cm blade, 2.3 kg', tree: 'Destruction', icon: 'two-handed-sword', desc: 'Heavy impact, sweeping cuts and enormous posture damage. Slow to recover, and easy to interrupt.', damage: 17, mw: 1.25, crit: 2, atb: 1.15, deflect: 0.15, guard: 0.82, move: 0.9, bars: [1, 5, 5, 2], two: true,
    combo: [s('2H_Melee_Attack_Slice', 0.98, 0.36, 0.55, 3.4, 160, 1.1, 24, 2.6, 4), s('2H_Melee_Attack_Chop', 1.06, 0.44, 0.6, 3.5, 80, 1.4, 32, 3, 5), s('2H_Melee_Attack_Spin', 1.2, 0.44, 0.78, 3.4, 360, 1.5, 34, 3, 6)],
    heavy: s('2H_Melee_Attack_Jump_Chop', 1.2, 0.58, 0.74, 3.7, 110, 2.7, 62, 5, 9, 26), draw: s('2H_Melee_Attack_Slice', 0.92, 0.3, 0.5, 3.6, 200, 1.8, 44, 6, 7) },
  wakizashi: { id: 'wakizashi', name: 'Crimson Wakizashi', kind: 'Wakizashi', jp: '脇', spec: '48 cm blade, 620 g', tree: 'Agility', icon: 'sai', desc: 'Rapid close cuts with almost no commitment. The fastest deflections, and the best counters in tight places.', damage: 10, mw: 0.86, crit: 9, atb: 0.8, deflect: 0.25, guard: 0.6, move: 1.08, bars: [5, 2, 2, 4],
    combo: [s('1H_Melee_Attack_Slice_Diagonal', 0.36, 0.11, 0.21, 1.95, 110, 0.72, 5, 2.6, 1), s('1H_Melee_Attack_Return', 0.36, 0.11, 0.21, 1.95, 120, 0.72, 5, 2.4, 1), s('1H_Melee_Attack_Stab', 0.38, 0.13, 0.22, 2.2, 60, 0.85, 6, 3.4, 1), s('1H_Melee_Attack_Rising', 0.36, 0.11, 0.21, 1.95, 120, 0.8, 5, 2.6, 1), s('2H_Melee_Attack_Spin', 0.62, 0.2, 0.42, 2.2, 360, 1.25, 12, 3, 3)],
    heavy: s('1H_Melee_Attack_Stab', 0.6, 0.24, 0.36, 2.8, 60, 1.6, 16, 9, 3, 12), draw: s('1H_Melee_Attack_Slice_Diagonal', 0.4, 0.09, 0.22, 2.5, 140, 1.3, 13, 9, 2) },
  tanto: { id: 'tanto', name: 'Blacksteel Tantō', kind: 'Tantō', jp: '短', spec: '24 cm blade, 290 g', tree: 'Execution', icon: 'plain-dagger', desc: 'Precision thrusts. Weak against a sound guard, and ruinous against an exposed joint or a broken one.', damage: 8, mw: 0.8, crit: 16, atb: 0.8, deflect: 0.18, guard: 0.45, move: 1.1, bars: [4, 1, 1, 5],
    combo: [s('1H_Melee_Attack_Stab', 0.36, 0.13, 0.22, 1.75, 60, 0.75, 4, 3, 1), s('1H_Melee_Attack_Slice_Diagonal', 0.34, 0.1, 0.2, 1.65, 100, 0.68, 4, 2.4, 1), s('1H_Melee_Attack_Stab', 0.36, 0.13, 0.22, 1.75, 60, 0.95, 5, 3.4, 1)],
    heavy: s('2H_Melee_Attack_Stab', 0.7, 0.3, 0.42, 2.4, 45, 2.2, 10, 8, 2, 12), draw: s('1H_Melee_Attack_Stab', 0.38, 0.09, 0.2, 2.2, 70, 1.5, 9, 10, 2) },
};

export interface ElementDef { id: Element; name: string; jp: string; color: string; icon: string; status: StatusId; mind: number; chant: string[]; desc: string }
export const ELEMENTS: Record<Element, ElementDef> = {
  fire: { id: 'fire', name: 'Fire', jp: '火', color: '#ff7a34', icon: 'flame', status: 'burn', mind: 26, desc: 'Burns, softens armour and spoils what it touches.', chant: ['Crimson hunger under the mountain,', 'climb my arm and call it home.', 'Dragon Arms: Fire!'] },
  ice: { id: 'ice', name: 'Ice', jp: '氷', color: '#8fdcff', icon: 'frozen-ring', status: 'chill', mind: 26, desc: 'Slows, stiffens and makes hard things brittle.', chant: ['Breath of the lake that never thaws,', 'lie down along this edge and wait.', 'Dragon Arms: Ice!'] },
  wind: { id: 'wind', name: 'Wind', jp: '風', color: '#9ff0b4', icon: 'tornado', status: 'gale', mind: 22, desc: 'Lengthens the blade, throws light foes and carries other elements.', chant: ['You who have never once been held,', 'be held this once, and cut.', 'Dragon Arms: Wind!'] },
  thunder: { id: 'thunder', name: 'Thunder', jp: '雷', color: '#d3b6ff', icon: 'lightning-arc', status: 'shock', mind: 28, desc: 'Interrupts, and batters posture faster than steel can.', chant: ['White nerve between the cloud and stone,', 'find the short way through my hand.', 'Dragon Arms: Thunder!'] },
  golden: { id: 'golden', name: 'Golden', jp: '金', color: '#ffd34d', icon: 'dragon-head', status: 'sear', mind: 110, desc: 'Four powers returned to one. It answers to its own laws.', chant: ['Four sovereign powers, return unto one.', 'Flame, frost, thunder and tempest, surrender your discord.', 'Let heaven and earth bear witness.', 'Awaken, sovereign of the four horizons. Higashi no Kinryū!'] },
};
/** What each element does through each weapon. `elem` scales elemental damage, `posture` its bite on stance, `build` how fast the ailment sets in. */
export interface Config { name: string; fn: string; elem: number; posture: number; build: number }
export const CONFIGS: Record<WeaponId, Record<Exclude<Element, 'golden'>, Config>> = {
  katana: { fire: { name: 'Crimson Fang', fn: 'Flaming cuts: sustained burning', elem: 1, posture: 1, build: 1.1 }, ice: { name: 'White Fang', fn: 'Rime along the edge: steady slowing', elem: 0.95, posture: 1, build: 1.1 }, wind: { name: 'Gale Fang', fn: 'Longer cuts and quicker recovery', elem: 0.85, posture: 1, build: 1 }, thunder: { name: 'Storm Fang', fn: 'Cuts that jolt posture loose', elem: 1, posture: 1.3, build: 0.9 } },
  odachi: { fire: { name: 'Furnace Heart', fn: 'Bursts of flame around each blow', elem: 1.1, posture: 1.05, build: 1.2 }, ice: { name: 'Glacier', fn: 'Shatters what has been chilled', elem: 1, posture: 1.25, build: 1.3 }, wind: { name: 'Tempest Wing', fn: 'Sweeps that throw crowds back', elem: 0.95, posture: 1.1, build: 1.2 }, thunder: { name: 'Heavenfall', fn: 'The heaviest posture damage of all', elem: 1.05, posture: 1.5, build: 1 } },
  wakizashi: { fire: { name: 'Ember Tongue', fn: 'Quick cuts that stack burning fast', elem: 0.85, posture: 0.9, build: 1.5 }, ice: { name: 'Hoar Tongue', fn: 'Hobbles a foe within a few cuts', elem: 0.8, posture: 0.9, build: 1.6 }, wind: { name: 'Swallow Tongue', fn: 'Lighter feet and cheaper dodges', elem: 0.8, posture: 0.9, build: 1.3 }, thunder: { name: 'Spark Tongue', fn: 'Rapid shocks that feed momentum', elem: 0.85, posture: 1.15, build: 1.5 } },
  tanto: { fire: { name: 'Cinder Needle', fn: 'Burns placed inside the armour', elem: 1.25, posture: 0.9, build: 1 }, ice: { name: 'Icicle', fn: 'Freezes one joint at a time', elem: 1.2, posture: 0.9, build: 1.1 }, wind: { name: 'Whisper', fn: 'Pierces guard and mitigation', elem: 1.15, posture: 0.9, build: 1 }, thunder: { name: 'Nerve', fn: 'Stops an attack at the wrist', elem: 1.2, posture: 1.3, build: 1.1 } },
};

/** Primitives that every art is composed from. `at` is seconds into the art; `m` physical, `e` elemental, `p` posture. */
export type ArtEffect =
  | { k: 'cut'; at: number; range: number; arc: number; m: number; e: number; p: number; knock?: number }
  | { k: 'burst'; at: number; r: number; fwd?: number; m: number; e: number; p: number; knock?: number }
  | { k: 'wave'; at: number; speed: number; life: number; width: number; m: number; e: number; p: number; /** Turns at the end and comes home. */ back?: boolean; /** Passes by whoever the cut before it already met. */ past?: boolean }
  | { k: 'line'; at: number; n: number; gap: number; r: number; step: number; m: number; e: number; p: number; look: 'pillar' | 'spear' | 'rock' }
  | { k: 'fortress'; at: number; time: number }
  | { k: 'dash'; at: number; time: number; speed: number; safe: number }
  | { k: 'stance'; at: number; time: number }
  | { k: 'dragon'; at: number; fall: number; r: number; m: number; e: number; p: number };
export interface ArtDef { id: string; name: string; weapon: WeaponId; tier: MasteryTier; el?: Element; atb: number; mind: number; clip: string; dur: number; desc: string; icon: string; fx: ArtEffect[]; /** Share of the enchantment released. */ spend: number; /** Damage gained per point of enchantment released. */ release?: number; needs?: 'weakpoint' }
export const ARTS: ArtDef[] = [
  { id: 'dragon_fang', name: 'Dragon Fang', weapon: 'katana', tier: 0, atb: 1, mind: 0, clip: '1H_Melee_Attack_Slice_Horizontal', dur: 0.62, icon: 'sword-slice', spend: 5, desc: 'A rapid drawing slash that crosses the distance before it is seen.', fx: [{ k: 'dash', at: 0.04, time: 0.2, speed: 20, safe: 0.1 }, { k: 'cut', at: 0.2, range: 3.3, arc: 150, m: 2.6, e: 2, p: 34 }] },
  { id: 'dragon_crescent', name: 'Dragon Crescent', weapon: 'katana', tier: 0, atb: 1, mind: 8, clip: '1H_Melee_Attack_Slice_Diagonal', dur: 0.7, icon: 'crescent-blade', spend: 12, desc: 'Throws the cut itself: a crescent of whatever the blade carries.', fx: [{ k: 'wave', at: 0.26, speed: 24, life: 0.75, width: 1.5, m: 1.1, e: 2.6, p: 22 }] },
  { id: 'infernal_pillars', name: 'Infernal Pillars', weapon: 'katana', tier: 1, el: 'fire', atb: 1, mind: 20, clip: '1H_Melee_Attack_Rising', dur: 1, icon: 'fire-wave', spend: 25, desc: 'Fire erupts from the ground in a marching line.', fx: [{ k: 'line', at: 0.42, n: 6, gap: 1.7, r: 1.7, step: 0.11, m: 0.3, e: 2.2, p: 20, look: 'pillar' }] },
  { id: 'glacial_spears', name: 'Glacial Spears', weapon: 'katana', tier: 1, el: 'ice', atb: 1, mind: 20, clip: '1H_Melee_Attack_Stab', dur: 0.95, icon: 'ice-spear', spend: 25, desc: 'Ice thrusts up along the line of the blade and pins what it finds.', fx: [{ k: 'line', at: 0.36, n: 7, gap: 1.4, r: 1.2, step: 0.06, m: 0.8, e: 1.8, p: 24, look: 'spear' }] },
  { id: 'dragon_reversal', name: 'Dragon Reversal', weapon: 'katana', tier: 1, atb: 1, mind: 0, clip: 'Block', dur: 1.05, icon: 'shield-reflect', spend: 10, desc: 'Wait with the blade low. An attack that lands in the first moments is turned into an elemental counter.', fx: [{ k: 'stance', at: 0.06, time: 0.75 }] },
  { id: 'dragons_judgment', name: "Dragon's Judgment", weapon: 'katana', tier: 2, atb: 2, mind: 30, clip: '2H_Melee_Attack_Judgment', dur: 1.75, icon: 'dragon-spiral', spend: 100, release: 0.05, desc: 'Cuts from every side, then the whole enchantment let go at the centre.', fx: [{ k: 'cut', at: 0.2, range: 3.2, arc: 360, m: 0.9, e: 0.7, p: 12 }, { k: 'cut', at: 0.42, range: 3.2, arc: 360, m: 0.9, e: 0.7, p: 12 }, { k: 'cut', at: 0.64, range: 3.2, arc: 360, m: 0.9, e: 0.7, p: 12 }, { k: 'cut', at: 0.86, range: 3.2, arc: 360, m: 0.9, e: 0.7, p: 12 }, { k: 'burst', at: 1.22, r: 4.6, m: 1.6, e: 3, p: 40, knock: 8 }] },

  { id: 'mountain_cleaver', name: 'Mountain Cleaver', weapon: 'odachi', tier: 0, atb: 1, mind: 0, clip: '2H_Melee_Attack_Chop', dur: 1.15, icon: 'sword-clash', spend: 8, desc: 'One descending strike with everything behind it.', fx: [{ k: 'cut', at: 0.56, range: 3.8, arc: 60, m: 3.6, e: 2.4, p: 90, knock: 8 }] },
  { id: 'dragon_sweep', name: 'Dragon Sweep', weapon: 'odachi', tier: 0, atb: 1, mind: 0, clip: '2H_Melee_Attack_Spin', dur: 1.2, icon: 'sword-spin', spend: 10, desc: 'A full turn of the great blade. Clears a circle.', fx: [{ k: 'cut', at: 0.5, range: 4.1, arc: 360, m: 2.4, e: 2, p: 55, knock: 9 }] },
  { id: 'earthshatter', name: 'Earthshatter', weapon: 'odachi', tier: 1, el: 'fire', atb: 1, mind: 24, clip: '2H_Melee_Attack_Jump_Chop', dur: 1.3, icon: 'burning-embers', spend: 30, desc: 'Drives fire into the ground, and the ground gives it back.', fx: [{ k: 'burst', at: 0.68, r: 5, fwd: 1.5, m: 1.6, e: 3, p: 65, knock: 9 }, { k: 'burst', at: 1.0, r: 6, fwd: 1.5, m: 0, e: 1.4, p: 20 }] },
  { id: 'glacial_fortress', name: 'Glacial Fortress', weapon: 'odachi', tier: 1, el: 'ice', atb: 1, mind: 26, clip: 'Spellcast_Raise', dur: 0.95, icon: 'ice-cube', spend: 30, desc: 'Raises walls of ice that take blows for you and chill whoever strikes them.', fx: [{ k: 'fortress', at: 0.45, time: 10 }, { k: 'burst', at: 0.45, r: 4, m: 0, e: 1.2, p: 25, knock: 6 }] },
  { id: 'heaven_splitter', name: 'Heaven Splitter', weapon: 'odachi', tier: 1, el: 'wind', atb: 1, mind: 22, clip: '2H_Melee_Attack_Slice', dur: 1.05, icon: 'wind-slap', spend: 25, desc: 'A blade of wind as wide as a road.', fx: [{ k: 'wave', at: 0.44, speed: 20, life: 0.9, width: 3.4, m: 1.2, e: 3, p: 45 }] },
  { id: 'mountain_splitter', name: 'Mountain Splitter', weapon: 'odachi', tier: 2, el: 'thunder', atb: 2, mind: 36, clip: '2H_Melee_Attack_Jump_Chop', dur: 1.5, icon: 'lightning-storm', spend: 70, release: 0.03, desc: 'Lightning follows the ōdachi down. Few stances survive it.', fx: [{ k: 'burst', at: 0.8, r: 3.6, fwd: 2.2, m: 4, e: 4, p: 190, knock: 10 }] },

  { id: 'serpent_fang', name: 'Serpent Fang', weapon: 'wakizashi', tier: 0, atb: 1, mind: 0, clip: '1H_Melee_Attack_Twin', dur: 0.46, icon: 'snake-bite', spend: 5, desc: 'A compact drawing slash, over before it is answered. Cuts twice.', fx: [{ k: 'cut', at: 0.1, range: 2.4, arc: 130, m: 1.7, e: 1.4, p: 16 }, { k: 'cut', at: 0.24, range: 2.4, arc: 130, m: 1.7, e: 1.4, p: 16 }] },
  { id: 'shadow_reversal', name: 'Shadow Reversal', weapon: 'wakizashi', tier: 0, atb: 1, mind: 0, clip: 'Block', dur: 0.8, icon: 'shadow-follower', spend: 6, desc: 'A short, forgiving counter that ends behind the attacker.', fx: [{ k: 'stance', at: 0.02, time: 0.6 }] },
  { id: 'lightning_step', name: 'Lightning Step', weapon: 'wakizashi', tier: 1, el: 'thunder', atb: 1, mind: 14, clip: 'Dodge_Forward', dur: 0.5, icon: 'electric-whip', spend: 15, desc: 'Crosses the field as a spark, and cuts everything on the way.', fx: [{ k: 'dash', at: 0.02, time: 0.3, speed: 30, safe: 0.42 }, { k: 'burst', at: 0.12, r: 2.2, m: 1, e: 1.6, p: 24 }, { k: 'burst', at: 0.28, r: 2.4, m: 1.2, e: 1.8, p: 28 }] },
  { id: 'frost_bind', name: 'Frost Bind', weapon: 'wakizashi', tier: 1, el: 'ice', atb: 1, mind: 16, clip: '1H_Melee_Attack_Stab', dur: 0.6, icon: 'frozen-arrow', spend: 20, desc: 'Nails a foe to the floor for several seconds.', fx: [{ k: 'cut', at: 0.2, range: 3, arc: 80, m: 1, e: 2, p: 20 }] },
  { id: 'phantom_crescent', name: 'Phantom Crescent', weapon: 'wakizashi', tier: 1, el: 'wind', atb: 1, mind: 12, clip: '1H_Melee_Attack_Triple', dur: 0.5, icon: 'wind-hole', spend: 15, desc: 'Three compact wind cuts thrown one after another.', fx: [{ k: 'wave', at: 0.12, speed: 28, life: 0.6, width: 0.9, m: 0.6, e: 1.3, p: 12 }, { k: 'wave', at: 0.22, speed: 28, life: 0.6, width: 0.9, m: 0.6, e: 1.3, p: 12 }, { k: 'wave', at: 0.32, speed: 28, life: 0.6, width: 0.9, m: 0.6, e: 1.3, p: 12 }] },
  { id: 'phantom_dragon', name: 'Phantom Dragon', weapon: 'wakizashi', tier: 2, atb: 2, mind: 20, clip: '2H_Melee_Attack_Whirl', dur: 1.5, icon: 'ghost-ally', spend: 40, desc: 'Cuts from angles you are no longer standing at. Nothing touches you until it ends.', fx: [0, 1, 2, 3, 4].flatMap((i): ArtEffect[] => [{ k: 'dash', at: 0.04 + i * 0.26, time: 0.12, speed: 22, safe: 0.3 }, { k: 'cut', at: 0.16 + i * 0.26, range: 2.9, arc: 300, m: 1.15, e: 0.9, p: 15 }]) },

  { id: 'dragon_needle', name: 'Dragon Needle', weapon: 'tanto', tier: 0, atb: 1, mind: 0, clip: '2H_Melee_Attack_Stab', dur: 0.68, icon: 'stiletto', spend: 6, desc: 'A thrust at one exact place. Doubled against an exposed weak point or a broken stance.', fx: [{ k: 'dash', at: 0.08, time: 0.16, speed: 14, safe: 0 }, { k: 'cut', at: 0.26, range: 2.6, arc: 45, m: 2.7, e: 2.4, p: 16 }] },
  { id: 'last_fang', name: 'Last Fang', weapon: 'tanto', tier: 0, atb: 1, mind: 0, clip: '1H_Melee_Attack_Slice_Horizontal', dur: 0.5, icon: 'fangs', spend: 6, desc: 'The emergency draw. The lower your health, the harder it bites.', fx: [{ k: 'dash', at: 0, time: 0.1, speed: -9, safe: 0.25 }, { k: 'cut', at: 0.16, range: 2.8, arc: 160, m: 2, e: 1.6, p: 26, knock: 7 }] },
  { id: 'ember_burst', name: 'Ember Burst', weapon: 'tanto', tier: 1, el: 'fire', atb: 1, mind: 16, clip: '1H_Melee_Attack_Stab', dur: 0.62, icon: 'dragon-breath', spend: 25, desc: 'Fire let out at arm\'s length.', fx: [{ k: 'burst', at: 0.24, r: 2.4, fwd: 1.4, m: 1, e: 3.6, p: 30, knock: 8 }] },
  { id: 'thunder_pulse', name: 'Thunder Pulse', weapon: 'tanto', tier: 1, el: 'thunder', atb: 1, mind: 16, clip: '1H_Melee_Attack_Stab', dur: 0.6, icon: 'lightning-arc', spend: 25, desc: 'A discharge on contact that stops whatever the enemy was about to do.', fx: [{ k: 'cut', at: 0.22, range: 2.5, arc: 70, m: 1.1, e: 2.8, p: 60 }] },
  { id: 'frozen_needle', name: 'Frozen Needle', weapon: 'tanto', tier: 1, el: 'ice', atb: 1, mind: 16, clip: '2H_Melee_Attack_Stab', dur: 0.7, icon: 'ice-bolt', spend: 25, desc: 'All of the cold in one point. Makes armour brittle.', fx: [{ k: 'cut', at: 0.28, range: 2.6, arc: 50, m: 1.6, e: 3, p: 24 }] },
  { id: 'final_fang', name: "Dragon's Final Fang", weapon: 'tanto', tier: 2, atb: 2, mind: 30, clip: '2H_Melee_Attack_Stab', dur: 1.05, icon: 'dripping-blade', spend: 100, release: 0.085, desc: 'The entire enchantment, emptied into one place.', fx: [{ k: 'dash', at: 0.2, time: 0.2, speed: 20, safe: 0.15 }, { k: 'cut', at: 0.46, range: 2.9, arc: 45, m: 3.4, e: 3.6, p: 50, knock: 6 }] },
];
/** The release of the Golden enchantment. Reached by chanting, never listed among the arts. */
export const SOVEREIGN: ArtDef = { id: 'sovereign_discharge', name: 'Sovereign Discharge', weapon: 'katana', tier: 1, el: 'golden', atb: 0, mind: 0, clip: '2H_Melee_Attack_Sovereign', dur: 2.2, icon: 'dragon-head', spend: 100, release: 0.06, desc: 'The golden dragon leaves the blade, circles once and comes down on whatever stands before you.', fx: [{ k: 'dash', at: 0, time: 0, speed: 0, safe: 2.6 }, { k: 'dragon', at: 0.35, fall: 1.7, r: 5.5, m: 2, e: 7, p: 170 }] };
export const ART: Record<string, ArtDef> = Object.fromEntries(ARTS.map(a => [a.id, a]));
export const artsOf = (w: WeaponId) => ARTS.filter(a => a.weapon === w);

// ---------- mastery
/** Experience needed to reach each tier. */
export const WEAPON_XP = [0, 90, 260, 620], DRAGON_XP = [0, 110, 320, 760];
export const tierOf = (xp: number, table: number[]): MasteryTier => { let t = 0; while (t < 3 && xp >= table[t + 1]) t++; return t as MasteryTier; };
export const CHANT = [
  { time: 5.5, hold: 40, move: 0.35, dodge: false, guard: false, attack: false, say: 'Stand almost still while you chant.' },
  { time: 3.8, hold: 75, move: 0.8, dodge: true, guard: false, attack: false, say: 'You may walk and dodge while chanting.' },
  { time: 2, hold: 150, move: 1, dodge: true, guard: true, attack: false, say: 'You may guard and deflect while chanting.' },
  { time: 1.05, hold: 240, move: 1, dodge: true, guard: true, attack: true, say: 'Chanting is part of the swordsmanship now.' },
] as const;
/** Golden is always a full, stationary incantation. */
export const GOLDEN_CHANT = 6.4, GOLDEN_HOLD = 32, GOLDEN_TIER = 1;

/** Residual ailment meets a new element: this is how a weakness is made where there was none. */
export interface Reaction { name: string; from: StatusId; by: Element; text: string; posture: number; dmg: number; crack: number; expose: Element[]; area?: number }
export const REACTIONS: Reaction[] = [
  { name: 'Thermal Fracture', from: 'burn', by: 'ice', text: 'Hot armour cracks in the cold', posture: 0.24, dmg: 1.4, crack: 10, expose: ['thunder'] },
  { name: 'Thermal Fracture', from: 'chill', by: 'fire', text: 'Cold armour cracks in the heat', posture: 0.24, dmg: 1.4, crack: 10, expose: ['wind'] },
  { name: 'Superconduct', from: 'chill', by: 'thunder', text: 'Current runs through the ice', posture: 0.3, dmg: 1.6, crack: 4, expose: ['thunder'] },
  { name: 'Firestorm', from: 'burn', by: 'wind', text: 'Wind takes up the flame', posture: 0.14, dmg: 1.8, crack: 0, expose: ['fire'], area: 5 },
  { name: 'Tempest', from: 'shock', by: 'wind', text: 'The storm finds everyone', posture: 0.18, dmg: 1.5, crack: 0, expose: ['thunder'], area: 6 },
  { name: 'Overload', from: 'burn', by: 'thunder', text: 'Fire and lightning, together', posture: 0.26, dmg: 1.7, crack: 0, expose: ['ice'], area: 3.5 },
  { name: 'Overload', from: 'shock', by: 'fire', text: 'Lightning and fire, together', posture: 0.26, dmg: 1.7, crack: 0, expose: ['ice'], area: 3.5 },
  { name: 'Deep Freeze', from: 'gale', by: 'ice', text: 'The wind itself freezes', posture: 0.12, dmg: 1.2, crack: 6, expose: ['fire'] },
];
export const reactionFor = (status: { id: StatusId }[], by: Element | null) => (by ? REACTIONS.find(r => r.by === by && status.some(q => q.id === r.from)) ?? null : null);
