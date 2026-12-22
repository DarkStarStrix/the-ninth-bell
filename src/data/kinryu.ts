import type { Affinity, Element } from './dragon';
import type { EnemyAttack } from './enemies';

/** Everything about the last fight that may want changing: who it is, what is said, how much each bar takes and gives, and the timing of every blow. The fight itself reads this and knows none of it. */
export const KINRYU = {
  id: 'kinryu', name: 'Kinryū', title: 'The Golden Dragon', level: 12, xp: 1200, scale: 1,
  note: 'Four voices, one throat. It tires after every string: that is your turn.',
  /** Set once it has grown calm, and how long after the last blow. */ calmFlag: 'dragon_calm', calmAfter: 7,
};
/** Where it is fought: the middle of the floor, its height and how far out the stone goes. */
export const ARENA = { x: 14, y: 118, z: -250, r: 18 };
/** Which of `DRAGON_LINES` is heard when. A line that is missing is silence. */
export const SAID = { wake: 0, bars: [1, 2, 3], great: 4 };
/** Short help shown when something first needs it. */
export const TIP = { coil: 'Cut your way out' };

export type Move = 'claws' | 'bite' | 'rake' | 'gale' | 'charge' | 'bolts' | 'slam' | 'roar' | 'frost' | 'icicles' | 'coil' | 'fire' | 'meteors' | 'chorus' | 'great';
export interface Bar {
  voice: Element; /** What the bar is called on screen. */ name: string; /** Light in the seams. */ color: number; /** The note it leaves ringing, in hertz. */ note: number; /** Colour of its signs on the ground: it has to stand out from the weather. */ sign: number;
  /** Health and stance of this bar alone, and a multiplier on every blow while it lasts. */ hp: number; posture: number; power: number;
  aff: Partial<Record<Element, Affinity>>;
  /** Seconds it lies open after a string, and how much of a string's pauses is left once it is hurt. */ rest: number; haste: number;
  /** The first of each new move comes alone, in this order, slowed by `SLOW`. */ teach: Move[];
  /** Afterwards it draws from these strings in turn. */ strings: Move[][];
  /** Hour of the sky and the weather over the arena. */ hours: number; weather: 'cloudy' | 'rain' | 'snow'; gust: number;
}
/** How much longer the wind-up is when a move is shown for the first time. */
export const SLOW = 1.45;
export const BARS: Bar[] = [
  { voice: 'wind', note: 294, name: 'The Voice of Root', color: 0x7dffa0, sign: 0x4dff7a, hp: 3900, posture: 950, power: 1.05, aff: { fire: 'weak', wind: 'resist' }, rest: 4.2, haste: 0.92, teach: ['claws', 'gale', 'bite', 'charge'], strings: [['claws', 'bite'], ['gale'], ['bite', 'claws'], ['charge']], hours: 18.6, weather: 'cloudy', gust: 1 },
  { voice: 'thunder', note: 440, name: 'The Voice of Stone', color: 0xb9a0ff, sign: 0xb48cff, hp: 4200, posture: 1040, power: 1.15, aff: { wind: 'weak', thunder: 'resist' }, rest: 4.0, haste: 0.9, teach: ['slam', 'rake', 'bolts', 'roar'], strings: [['claws', 'slam'], ['bolts', 'bite'], ['rake', 'claws'], ['charge'], ['roar', 'claws']], hours: 21.2, weather: 'rain', gust: 0.7 },
  { voice: 'ice', note: 349, name: 'The Voice of Water', color: 0x8fdcff, sign: 0x2f7dff, hp: 4200, posture: 1040, power: 1.25, aff: { thunder: 'weak', ice: 'resist' }, rest: 4.0, haste: 0.88, teach: ['frost', 'icicles', 'coil'], strings: [['claws', 'bite'], ['frost', 'claws'], ['icicles', 'rake'], ['coil'], ['bite', 'slam']], hours: 0.5, weather: 'snow', gust: 0.2 },
  { voice: 'fire', note: 523, name: 'The Voice of Flame', color: 0xff7a30, sign: 0xff5a20, hp: 5000, posture: 1150, power: 1.35, aff: { ice: 'weak', fire: 'resist' }, rest: 4.0, haste: 0.88, teach: ['fire', 'meteors'], strings: [['claws', 'bite'], ['fire', 'rake'], ['meteors', 'claws'], ['charge'], ['slam', 'bite']], hours: 19.6, weather: 'cloudy', gust: 0.5 },
];
/** The last half of the last bar: all four voices, then the great attack. */
export const GOLD = { name: 'All four voices', at: 0.5, color: 0xffc93a, /** Its health waits here until the great attack is answered. */ floor: 0.15, /** Unanswered this many times, it tires by itself, so nobody is held here for ever. */ tries: 2, strings: [['chorus'], ['claws', 'bite'], ['great']] as Move[][] };
/** Share of a bar at which an execution ends it. */
export const LAST = 0.35;

const m = (id: string, blow: EnemyAttack['blow'], hitAt: number, dmg: number, o: Partial<EnemyAttack> = {}): EnemyAttack => ({ id, kind: 'slam', clip: '', dur: hitAt + 0.5, hitAt, range: 14, radius: 3, dmg, cd: 0, blow, unblockable: blow !== 'strike' && blow !== 'thrust', ...o });
/** Each blow: what answers it, seconds from the first sign to the hit, damage before armour. */
export const BLOWS: Record<string, EnemyAttack> = Object.fromEntries([
  m('claw', 'strike', 0.95, 26, { kind: 'melee', range: 5, knock: 5 }), m('claw2', 'strike', 0.62, 26, { kind: 'melee', range: 5, knock: 5 }), m('bite', 'thrust', 1.05, 34, { kind: 'lunge', range: 10, knock: 8 }), m('rake', 'sweep', 1.05, 30, { kind: 'melee', range: 6, knock: 7 }),
  m('gale', 'magic', 1.3, 18, { kind: 'volley', speed: 11, status: 'gale' }), m('charge', 'heavy', 1.9, 38, { knock: 12, radius: 2.2 }),
  m('bolt', 'heavy', 1.15, 30, { radius: 2.5, knock: 5, status: 'shock' }), m('slam', 'sweep', 1.35, 30, { kind: 'ring', radius: 30, speed: 11 }), m('roar', 'heavy', 1.25, 26, { radius: 7.5, knock: 13 }),
  m('frost', 'magic', 1.3, 26, { status: 'chill', radius: 1.7 }), m('icicle', 'heavy', 1.35, 28, { radius: 2.2, status: 'chill' }), m('coil', 'grab', 7, 48, { knock: 10, radius: 7 }),
  m('fire', 'heavy', 1.35, 34, { status: 'burn', radius: 1.8 }), m('meteor', 'heavy', 1.45, 34, { radius: 2.7, status: 'burn', knock: 7 }), m('great', 'thrust', 1.7, 62, { kind: 'lunge', knock: 14, radius: 2.4 }),
].map(a => [a.id, a]));
/** Share of the bar that has to be cut away to get out of the coil. */
export const COIL_CUT = 0.055;
