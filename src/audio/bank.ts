import { glide, level, line, type Buf, type Kit } from './dsp';
import { midi, NINTH } from './theme';
/** Sounds are made in this order, so that what a player hears first is ready first. */
export const SETS = ['ui', 'fight', 'score', 'vale', 'under', 'dragon'] as const;
export type SetId = (typeof SETS)[number];
export interface Sound {
  set: SetId; /** Seconds. */ t: number; /** How loud it is played, in decibels against the common level. */ lv: number;
  /** Different takes of the same sound. */ n?: number; /** Echo: 0 to 1. */ wet?: number;
  /** The note it was made on. A sound with a note is never detuned. */ note?: number;
  /** Seconds folded over to make it run for ever. */ loop?: number; /** Sample rate: low sounds need less. */ sr?: number;
  /** 2 is always heard, 1 is usual, 0 gives way when much is going on. */ pri?: 0 | 1 | 2; /** Least time between two. */ gap?: number;
  make(k: Kit, take: number, o: Buf): Buf | void;
}
export type Entry = Omit<Sound, 'set'>;
export const SOUNDS: Record<string, Sound> = {};
export const define = (set: SetId, L: Record<string, Entry>) => { for (const n in L) SOUNDS[n] = { set, ...L[n] }; };
/** Partials of a founder's bell: hum, prime, tierce, quint, nominal and what lies above. `plain` leaves out the minor third. */
export const bell = (d: number, plain = false): [number, number, number][] => [[0.5, 0.5, d], [1, 1, d * 0.8], ...(plain ? [] : [[1.2, 0.34, d * 0.6] as [number, number, number]]), [1.5, 0.16, d * 0.42], [2, 0.62, d * 0.46], [2.67, 0.18, d * 0.24], [3.01, 0.22, d * 0.26], [4.02, 0.16, d * 0.17], [5.4, 0.1, d * 0.1], [6.8, 0.06, d * 0.06]];
const STEEL: [number, number, number][] = [[1, 1, 1], [2.003, 0.45, 0.6], [3.01, 0.32, 0.4], [4.2, 0.2, 0.26], [5.43, 0.2, 0.16], [8.2, 0.12, 0.08]];
const steel = (t: number) => STEEL.map(([r, a, d]) => [r, a, d * t] as [number, number, number]);
/** Swells and falls. */
export const arch = (peak: number) => line([0, 0], [peak, 1], [1, 0]);

// ---------- the four blades, and what they meet
define('fight', {
  // Through the air: the katana a clean line, the wakizashi two short breaths, the ōdachi a door swinging, the tantō a tick.
  air_katana: { t: 0.3, lv: -9, n: 3, wet: 0.08, make(k, v, o) { k.hiss(o, { t: 0.26, f: glide(600, 3000 + v * 250), q: 1.7, shape: arch(0.45) }); k.hiss(o, { t: 0.2, f: glide(3200, 7200), q: 3, v: 0.25, shape: arch(0.55) }); } },
  air_wakizashi: { t: 0.24, lv: -11, n: 3, wet: 0.08, make(k, v, o) { k.hiss(o, { t: 0.12, f: glide(1300, 4300 + v * 300), q: 1.9, shape: arch(0.5) }); k.hiss(o, { at: 0.075, t: 0.13, f: glide(1800, 5200), q: 2.2, v: 0.6, shape: arch(0.5) }); } },
  air_odachi: { t: 0.56, lv: -6, n: 2, wet: 0.14, make(k, v, o) { k.hiss(o, { t: 0.52, f: line([0, 150], [0.55, 900 + v * 90], [1, 260]), q: 0.9, shape: arch(0.55) }); k.hiss(o, { t: 0.5, f: 130, q: 1.4, v: 1.4, shape: arch(0.6) }); } },
  air_tanto: { t: 0.12, lv: -12, n: 3, wet: 0.05, make(k, v, o) { k.hiss(o, { t: 0.1, f: glide(3000, 6800 + v * 400), q: 2.2, shape: arch(0.4) }); } },
  // The note of each blade.
  ring_katana: { t: 1.1, lv: -11, note: 74, wet: 0.3, make(k, _v, o) { k.ring(o, midi(74), steel(0.9), { soft: 0.0015 }); k.ring(o, midi(74) * 1.004, [[1, 0.35, 0.8]]); } },
  ring_wakizashi: { t: 0.55, lv: -13, note: 81, wet: 0.24, make(k, _v, o) { k.ring(o, midi(81), steel(0.42)); } },
  ring_odachi: { t: 1.7, lv: -7, note: 53, wet: 0.36, make(k, _v, o) { k.ring(o, midi(53), [[1, 1, 1.4], [2, 0.8, 1], [3.01, 0.4, 0.6], [4.6, 0.2, 0.3], [7.1, 0.1, 0.14]], { soft: 0.004 }); k.tone(o, { f: glide(110, midi(41)), t: 0.32, v: 0.8 }); } },
  ring_tanto: { t: 0.6, lv: -14, note: 84, wet: 0.3, make(k, _v, o) { k.ring(o, midi(84), [[1, 1, 0.5], [2.76, 0.5, 0.2], [5.4, 0.25, 0.08]]); k.hiss(o, { t: 0.02, f: 6500, v: 0.5 }); } },
  // Drawing one.
  draw_katana: { t: 0.42, lv: -13, wet: 0.15, make(k, _v, o) { k.hiss(o, { t: 0.36, f: glide(2300, 6400), q: 5, shape: arch(0.7) }); k.ring(o, midi(86), steel(0.24), { at: 0.12, v: 0.16, soft: 0.02 }); } },
  draw_wakizashi: { t: 0.26, lv: -14, wet: 0.12, make(k, _v, o) { k.hiss(o, { t: 0.2, f: glide(3000, 7200), q: 5, shape: arch(0.7) }); k.hiss(o, { t: 0.03, at: 0.17, f: 2400, q: 2 }); } },
  draw_odachi: { t: 0.6, lv: -10, wet: 0.18, make(k, _v, o) { k.hiss(o, { t: 0.5, f: glide(900, 3200), q: 3, shape: arch(0.75) }); k.tone(o, { at: 0.34, f: glide(150, 78), t: 0.2, v: 0.5 }); } },
  draw_tanto: { t: 0.2, lv: -14, wet: 0.1, make(k, _v, o) { k.hiss(o, { t: 0.06, f: 5200, q: 3 }); k.hiss(o, { at: 0.07, t: 0.08, f: glide(4200, 8000), q: 4, v: 0.8, shape: arch(0.6) }); } },
  swing: { t: 0.24, lv: -15, n: 2, wet: 0.1, pri: 0, make(k, v, o) { k.hiss(o, { t: 0.22, f: glide(420 + v * 60, 1500), q: 1.1, shape: arch(0.5) }); } },
  swing_heavy: { t: 0.42, lv: -11, n: 2, wet: 0.15, make(k, v, o) { k.hiss(o, { t: 0.4, f: glide(180 + v * 30, 900), q: 0.9, shape: arch(0.55) }); } },
  // Into flesh and leather, bone, stone.
  hit: { t: 0.24, lv: -4, n: 3, wet: 0.12, make(k, v, o) { k.tone(o, { f: glide(185 - v * 12, 48), t: 0.2, v: 0.9 }); k.hiss(o, { t: 0.09, f: glide(1500, 400), q: 0.8, v: 0.9 }); k.hiss(o, { t: 0.022, f: 4800, v: 0.35 }); k.drive(o, 1.5); } },
  hit_bone: { t: 0.24, lv: -5, n: 3, wet: 0.16, make(k, v, o) { k.ring(o, 520 + v * 70, [[1, 0.8, 0.09], [2.3, 0.6, 0.06], [3.9, 0.4, 0.04]]); k.hiss(o, { t: 0.05, f: 2500, q: 1.4, v: 1 }); k.hiss(o, { at: 0.05 + v * 0.008, t: 0.05, f: 1600 + v * 200, q: 4, v: 0.7 }); k.tone(o, { f: glide(170, 70), t: 0.12, v: 0.7 }); } },
  hit_stone: { t: 0.34, lv: -3, n: 2, wet: 0.22, make(k, v, o) { k.tone(o, { f: glide(120, 44), t: 0.26, v: 1 }); k.hiss(o, { t: 0.13, f: 900 + v * 150, q: 1.2, v: 1 }); k.ring(o, 1390 + v * 90, [[1, 0.3, 0.08], [1.7, 0.25, 0.06]]); k.drive(o, 1.4); } },
  crit: { t: 0.5, lv: -7, wet: 0.35, gap: 0.12, make(k, _v, o) { k.ring(o, midi(86), [[1, 0.6, 0.4], [1.4983, 0.4, 0.3], [2.67, 0.3, 0.16]]); k.tone(o, { f: glide(82, 36), t: 0.32, v: 1 }); k.hiss(o, { t: 0.05, f: 5200, v: 0.5 }); } },
  block: { t: 0.26, lv: -5, n: 2, wet: 0.2, gap: 0.06, make(k, v, o) { k.ring(o, 392 + v * 14, [[1, 0.7, 0.16], [2.41, 0.5, 0.11], [3.7, 0.3, 0.07]]); k.hiss(o, { t: 0.05, f: 2200, v: 0.8 }); k.tone(o, { f: glide(150, 80), t: 0.1, v: 0.5 }); } },
  /** A deflect: struck steel that rings on. Played on the next note up each time one follows another. */
  parry: { t: 1.7, lv: 0, note: 79, wet: 0.5, pri: 2, gap: 0.05, make(k, _v, o) { k.ring(o, midi(79), [[1, 1, 1.4], [2, 0.7, 0.9], [2.99, 0.5, 0.6], [4.1, 0.35, 0.35], [5.5, 0.3, 0.2], [8.1, 0.2, 0.09]]); k.ring(o, midi(79) * 1.0035, [[1, 0.5, 1.3], [2, 0.3, 0.8]]); k.hiss(o, { t: 0.05, f: 6200, v: 0.9 }); k.hiss(o, { t: 0.012, f: 2500, v: 0.8 }); } },
  /** A stance breaks: a crack, the floor going, and the pieces coming down. */
  break: { t: 1.9, lv: 3, note: 38, wet: 0.45, pri: 2, gap: 0.2, make(k, _v, o) { k.hiss(o, { t: 0.035, f: 2600, q: 0.6, v: 1.5 }); k.hiss(o, { at: 0.03, t: 0.3, f: glide(3800, 500), q: 0.7, v: 0.8 }); k.tone(o, { f: line([0, 210], [0.12, 74], [1, midi(26)]), t: 1.3, v: 1.4 }); k.ring(o, midi(38), [[1, 0.7, 1.7], [2, 0.5, 1.2], [3, 0.28, 0.7]], { soft: 0.004 }); for (let i = 0; i < 11; i++) k.ring(o, k.between(2400, 6000), [[1, 0.13, 0.16], [2.7, 0.08, 0.07]], { at: 0.05 + i * 0.045 + k.r() * 0.04, v: 1 - i * 0.07 }); k.drive(o, 1.3); } },
  /** The finishing blow, the whole weight at once. The engine lays the chord over it. */
  execute: { t: 1.5, lv: 3, note: 38, wet: 0.4, pri: 2, make(k, _v, o) { k.tone(o, { f: glide(130, midi(26)), t: 1.1, v: 1.5 }); k.hiss(o, { t: 0.22, f: glide(1700, 220), q: 0.6, v: 1.2 }); k.hiss(o, { t: 0.03, f: 4200, v: 0.9 }); k.tone(o, { at: 0.09, f: glide(95, midi(26)), t: 0.7, v: 0.7 }); k.ring(o, midi(38), [[1, 0.5, 1.3], [2, 0.3, 0.9]], { soft: 0.01 }); k.drive(o, 1.6); } },
  hurt: { t: 0.34, lv: -1, n: 2, wet: 0.14, pri: 2, gap: 0.08, make(k, v, o) { k.tone(o, { f: glide(140, 42), t: 0.28, v: 1.1 }); k.hiss(o, { t: 0.12, f: 800 + v * 100, q: 0.7, v: 0.9 }); k.tone(o, { f: glide(230, 120), type: 'saw', t: 0.16, v: 0.24, a: 0.01 }); k.drive(o, 1.7); } },
  dodge: { t: 0.3, lv: -13, n: 2, wet: 0.08, make(k, v, o) { k.hiss(o, { t: 0.28, f: line([0, 420], [0.4, 1300 + v * 120], [1, 500]), q: 0.7, shape: arch(0.3) }); } },
  // ---------- what is coming. Each ends a moment before the blow lands: that small silence is the moment to answer.
  /** An ordinary cut: a short whet of steel. */
  tell_strike: { t: 0.24, lv: -6, wet: 0.1, pri: 2, make(k, _v, o) { k.hiss(o, { t: 0.23, f: glide(1900, 4700), q: 7, shape: arch(0.85) }); k.hiss(o, { t: 0.23, f: glide(900, 1600), q: 2, v: 0.4, shape: arch(0.8) }); } },
  /** The same from a wolf: a snarl, cut short. */
  tell_snarl: { t: 0.34, lv: -4, wet: 0.1, pri: 2, make(k, _v, o) { const s = arch(0.88); for (const f of [96, 103]) k.tone(o, { t: 0.33, f: glide(f, f * 1.7), type: 'saw', v: 0.5, am: [31, 0.6], shape: s }); k.hiss(o, { t: 0.33, f: glide(900, 2400), q: 1.2, v: 0.5, am: [31, 0.6], shape: s }); k.mouth(o, [[glide(520, 900), 1.2, 3], [glide(1500, 2300), 0.8, 4]], 0.3); } },
  /** A thrust: one thin line drawn upward. */
  tell_thrust: { t: 0.8, lv: -4, wet: 0.14, pri: 2, make(k, _v, o) { k.hiss(o, { t: 0.78, f: glide(1100, 4200), q: 22, v: 2, shape: arch(0.9) }); k.tone(o, { t: 0.78, f: glide(1060, 4100), v: 0.12, shape: arch(0.9) }); } },
  /** A low sweep: something heavy swung round and round, faster. */
  tell_sweep: { t: 0.8, lv: -2, wet: 0.14, pri: 2, make(k, _v, o) { for (const [t, d] of [[0, 0.3], [0.27, 0.25], [0.5, 0.2]]) k.hiss(o, { at: t, t: d + 0.06, f: line([0, 260], [0.5, 820 + t * 500], [1, 260]), q: 1.6, v: 0.5 + t, shape: arch(0.5) }); } },
  /** Too heavy to guard: a growl from the ground, swelling. */
  tell_heavy: { t: 0.9, lv: 0, wet: 0.2, pri: 2, make(k, _v, o) { const s = arch(0.92); k.tone(o, { t: 0.88, f: glide(62, 124), type: 'saw', v: 0.6, am: [23, 0.7], shape: s }); k.tone(o, { t: 0.88, f: glide(65.5, 131), type: 'saw', v: 0.5, am: [19, 0.6], shape: s }); k.mouth(o, [[glide(300, 760), 1.4, 3], [glide(900, 1500), 0.6, 4]], 0.35); k.hiss(o, { t: 0.88, f: glide(240, 900), q: 1, v: 0.35, shape: s }); k.drive(o, 1.5); } },
  /** A grab: hands opening and closing, quicker. */
  tell_grab: { t: 0.8, lv: 0, wet: 0.14, pri: 2, make(k, _v, o) { for (let i = 0, t = 0; i < 9 && t < 0.74; i++) { k.ring(o, 210 + i * 24, [[1, 1, 0.07], [2.6, 0.6, 0.04]], { at: t, v: 0.4 + i * 0.09 }); k.hiss(o, { at: t, t: 0.03, f: 1500 + i * 120, q: 2, v: 0.5 + i * 0.07 }); t += 0.15 - i * 0.0125; } } },
  /** Magic: the Hush drawing breath. Notes that do not agree. */
  tell_magic: { t: 0.9, lv: -4, wet: 0.4, pri: 2, make(k, _v, o) { const s = arch(0.93); for (const [m, v] of [[56, 1], [62, 0.7], [68, 0.6], [80, 0.35]]) { k.tone(o, { t: 0.88, f: glide(midi(m) * 0.97, midi(m)), v, am: [9, 0.5], shape: s }); k.tone(o, { t: 0.88, f: midi(m) * 1.008, v: v * 0.6, shape: s }); } k.hiss(o, { t: 0.88, f: glide(700, 3000), q: 3, v: 0.7, shape: s }); } },
  // ---------- foes
  warn: { t: 0.4, lv: -6, wet: 0.3, pri: 2, make(k, _v, o) { k.tone(o, { f: midi(53), type: 'tri', t: 0.38, a: 0.02 }); k.tone(o, { f: midi(56), type: 'tri', t: 0.38, a: 0.02, v: 0.7 }); } },
  bite: { t: 0.3, lv: -7, n: 2, wet: 0.12, make(k, v, o) { k.tone(o, { f: glide(170 + v * 20, 85), type: 'saw', t: 0.22, v: 0.6 }); k.mouth(o, [[700, 1, 2], [1500, 0.6, 3]], 0.3); k.hiss(o, { at: 0.09, t: 0.04, f: 2700, q: 1.2, v: 0.9 }); k.drive(o, 1.6); } },
  growl: { t: 0.95, lv: -8, n: 2, wet: 0.15, gap: 0.4, make(k, v, o) { for (const f of [78 + v * 8, 83 + v * 8]) k.tone(o, { f: line([0, f], [0.5, f * 1.18], [1, f * 0.85]), type: 'saw', t: 0.9, v: 0.5, am: [26, 0.7], shape: line([0, 0], [0.25, 1], [0.7, 0.8], [1, 0]) }); k.hiss(o, { t: 0.9, f: 900, q: 1, v: 0.4, am: [26, 0.8], shape: arch(0.3) }); k.mouth(o, [[420, 1.2, 3], [980, 0.6, 4]], 0.3); } },
  howl: { t: 2.6, lv: -4, wet: 0.7, make(k, _v, o) { const f = line([0, 290], [0.22, 575], [0.55, 590], [1, 370]); k.tone(o, { f, t: 2.5, type: 'tri', vib: [5, 0.008], shape: line([0, 0], [0.12, 1], [0.7, 0.8], [1, 0]) }); k.tone(o, { f: q => f(q) * 2.01, t: 2.5, v: 0.22, shape: arch(0.2) }); k.hiss(o, { t: 2.5, f: 1100, q: 2, v: 0.12, shape: arch(0.2) }); } },
  yelp: { t: 0.42, lv: -8, n: 2, wet: 0.3, make(k, v, o) { k.tone(o, { f: line([0, 520], [0.2, 880 + v * 70], [1, 340]), type: 'tri', t: 0.36, a: 0.02 }); k.tone(o, { f: line([0, 1040], [0.2, 1770], [1, 690]), t: 0.3, v: 0.3, a: 0.02 }); } },
  shout: { t: 0.34, lv: -9, n: 3, wet: 0.2, gap: 0.25, make(k, v, o) { const f = 150 + v * 22; k.tone(o, { f: line([0, f * 1.05], [0.3, f * 1.25], [1, f * 0.85]), type: 'saw', t: 0.32, shape: line([0, 0], [0.15, 1], [0.6, 0.7], [1, 0]) }); k.mouth(o, [[[620, 700, 540][v], 1.4, 6], [[1080, 1250, 1500][v], 0.8, 8], [2500, 0.25, 8]]); } },
  death: { t: 0.9, lv: -6, n: 2, wet: 0.3, make(k, v, o) { const f = 165 - v * 25; k.tone(o, { f: line([0, f * 1.2], [1, f * 0.55]), type: 'saw', t: 0.5, shape: arch(0.1) }); k.mouth(o, [[line([0, 720], [1, 380]), 1.4, 5], [1150, 0.6, 7]]); k.tone(o, { at: 0.4, f: glide(95, 40), t: 0.32, v: 1.1 }); k.hiss(o, { at: 0.4, t: 0.14, f: 500, q: 0.7, v: 0.6 }); } },
  bones: { t: 0.95, lv: -8, n: 2, wet: 0.25, make(k, _v, o) { for (let i = 0; i < 14; i++) k.ring(o, k.between(700, 1900), [[1, 0.8, 0.07], [2.4, 0.5, 0.04], [4.1, 0.3, 0.02]], { at: 0.03 + i * 0.055 + k.r() * 0.04, v: k.between(0.4, 1) * (1 - i * 0.04) }); } },
  shoot: { t: 0.3, lv: -7, wet: 0.15, make(k, _v, o) { k.tone(o, { f: glide(330, 105), type: 'tri', t: 0.1 }); k.hiss(o, { t: 0.2, f: glide(2600, 900), q: 1.4, v: 0.6 }); k.hiss(o, { t: 0.02, f: 1800, v: 1 }); } },
  thunk: { t: 0.18, lv: -8, wet: 0.15, make(k, _v, o) { k.ring(o, 205, [[1, 1, 0.12], [2.7, 0.5, 0.06]]); k.hiss(o, { t: 0.035, f: 1900, v: 0.8 }); } },
  slam: { t: 1, lv: 0, wet: 0.35, pri: 2, gap: 0.09, make(k, _v, o) { k.tone(o, { f: glide(98, 27), t: 0.7, v: 1.2 }); k.hiss(o, { t: 0.6, f: glide(900, 110), q: 0.5, type: 'lp', v: 1.1 }); for (let i = 0; i < 6; i++) k.hiss(o, { at: 0.12 + k.r() * 0.4, t: 0.05, f: k.between(700, 2200), q: 3, v: 0.25 }); k.drive(o, 1.5); } },
  hushbolt: { t: 0.6, lv: -8, wet: 0.55, gap: 0.08, make(k, _v, o) { for (const [m, v] of [[68, 1], [62, 0.7]]) k.tone(o, { f: glide(midi(m) * 1.7, midi(m) * 0.5), t: 0.55, v, a: 0.03, am: [13, 0.4] }); k.hiss(o, { t: 0.4, f: glide(3600, 600), q: 2, v: 0.4 }); } },
  summon: { t: 2.1, lv: -5, wet: 0.7, pri: 2, make(k, _v, o) { [38, 44, 50, 56].forEach((m, i) => k.tone(o, { at: i * 0.1, f: glide(midi(m) * 0.97, midi(m) * 1.02), type: 'saw', t: 1.9 - i * 0.1, v: 0.5, shape: arch(0.5) })); k.mouth(o, [[line([0, 350], [1, 700]), 1.2, 3], [1100, 0.4, 5]], 0.2); } },
  blink: { t: 0.6, lv: -4, wet: 0.5, pri: 2, make(k, _v, o) { k.hiss(o, { t: 0.5, f: glide(4600, 240), q: 2, v: 1 }); k.tone(o, { f: glide(880, 70), t: 0.45, v: 0.5 }); } },
  toll: { t: 4.6, lv: 0, note: 38, wet: 0.6, pri: 2, gap: 0.25, sr: 24000, make(k, _v, o) { k.ring(o, midi(38), bell(4.4), { soft: 0.002 }); k.ring(o, midi(44), [[1, 0.25, 2.4]], { soft: 0.02 }); k.tone(o, { f: glide(72, 28), t: 0.6, v: 0.9 }); k.hiss(o, { t: 0.05, f: 900, v: 0.6 }); } },
  // ---------- the elements
  cast: { t: 0.7, lv: -11, note: 62, wet: 0.5, make(k, _v, o) { for (const [m, v] of [[62, 1], [69, 0.6]]) k.tone(o, { f: line([0, midi(m) * 0.94], [0.25, midi(m)], [1, midi(m)]), t: 0.65, v, shape: arch(0.5) }); k.hiss(o, { t: 0.65, f: glide(900, 2600), q: 3, v: 0.5, shape: arch(0.6) }); } },
  fire: { t: 0.85, lv: -5, n: 2, wet: 0.25, gap: 0.07, make(k, v, o) { k.hiss(o, { t: 0.8, f: line([0, 300], [0.25, 1200 + v * 200], [1, 420]), q: 0.6, a: 0.04, v: 1 }); k.tone(o, { f: glide(120, 52), t: 0.45, v: 0.6 }); for (let i = 0; i < 9; i++) k.hiss(o, { at: 0.08 + k.r() * 0.6, t: 0.014, f: k.between(2000, 5200), q: 2, v: 0.7 }); } },
  frost: { t: 1, lv: -8, note: 86, wet: 0.5, gap: 0.07, make(k, _v, o) { [86, 89, 91, 93, 96, 98].forEach((m, i) => k.ring(o, midi(m), [[1, 0.35, 0.6], [2.76, 0.16, 0.2]], { at: i * 0.032 })); k.hiss(o, { t: 0.6, f: glide(6200, 2200), q: 1.2, v: 0.5, a: 0.02 }); for (let i = 0; i < 7; i++) k.hiss(o, { at: k.r() * 0.2, t: 0.012, f: k.between(3000, 7000), q: 2, v: 0.8 }); } },
  zap: { t: 0.6, lv: -5, n: 2, wet: 0.35, gap: 0.07, make(k, _v, o) { for (let i = 0, t = 0; i < 7; i++) { k.tone(o, { at: t, f: glide(k.between(1400, 3000), 110), type: 'saw', t: 0.06, v: 0.55 }); t += k.between(0.012, 0.05); } k.hiss(o, { t: 0.32, f: glide(5200, 1400), q: 0.7, v: 0.8 }); k.tone(o, { f: glide(130, 45), t: 0.3, v: 0.7 }); } },
  gust: { t: 0.8, lv: -7, wet: 0.3, make(k, _v, o) { k.hiss(o, { t: 0.78, f: line([0, 380], [0.4, 1700], [1, 600]), q: 1.8, shape: arch(0.3) }); k.hiss(o, { t: 0.78, f: line([0, 700], [0.4, 2900], [1, 900]), q: 7, v: 0.5, shape: arch(0.4) }); } },
  burst: { t: 0.85, lv: -2, wet: 0.4, gap: 0.09, make(k, _v, o) { k.hiss(o, { t: 0.7, f: glide(1700, 140), q: 0.5, type: 'lp', v: 1.2 }); k.tone(o, { f: glide(125, 31), t: 0.5, v: 1.1 }); k.drive(o, 1.3); } },
  /** The golden chant: the bell's low D, with a trace of the sword's own note over it, and no answer. */
  gold: { t: 5, lv: -2, note: 38, wet: 0.6, pri: 2, make(k, _v, o) { k.ring(o, midi(38), bell(4.6), { soft: 0.01 }); k.ring(o, midi(57), [[1, 0.35, 3.4]], { soft: 0.05 }); k.ring(o, midi(NINTH), [[1, 0.055, 2.6]], { at: 0.35, soft: 0.5 }); k.tone(o, { f: glide(74, midi(26)), t: 0.8, v: 0.7 }); } },
  /** One more charge ready. Small, since it comes often. */
  ward: { t: 0.7, lv: -13, note: 81, wet: 0.35, gap: 0.12, make(k, _v, o) { k.ring(o, midi(81), [[1, 1, 0.6], [2, 0.3, 0.3], [3.9, 0.12, 0.1]], { soft: 0.004 }); } },
  /** Linked arts. Played as a chord that grows by one note each time. */
  link: { t: 1.3, lv: -13, note: 74, wet: 0.45, make(k, _v, o) { k.ring(o, midi(74), [[0.5, 0.4, 1.1], [1, 1, 1], [2, 0.4, 0.6], [3, 0.15, 0.3]], { soft: 0.006 }); } },
});
// ---------- feet, hands and the interface
const step = (lv: number, make: Sound['make']): Entry => ({ t: 0.26, lv, n: 4, wet: 0.08, pri: 0, gap: 0.05, make });
define('fight', {
  step_grass: step(-21, (k, v, o) => { k.hiss(o, { t: 0.13, f: glide(2100 - v * 150, 900), q: 0.6, a: 0.025 }); k.hiss(o, { at: 0.05 + v * 0.01, t: 0.1, f: 3400, q: 0.8, v: 0.4, a: 0.02 }); k.tone(o, { f: glide(92, 52), t: 0.07, v: 0.5 }); }),
  step_dirt: step(-20, (k, v, o) => { k.hiss(o, { t: 0.09, f: glide(1000 + v * 90, 480), q: 0.8 }); k.tone(o, { f: glide(118 - v * 5, 58), t: 0.07, v: 0.9 }); k.hiss(o, { at: 0.045, t: 0.05, f: 2600, q: 1.5, v: 0.25 }); }),
  step_stone: step(-20, (k, v, o) => { k.hiss(o, { t: 0.03, f: 2500 + v * 160, q: 1.4 }); k.tone(o, { f: glide(175, 88), t: 0.05, v: 0.7 }); k.hiss(o, { at: 0.055, t: 0.03, f: 1700, q: 2, v: 0.3 }); }),
  step_wood: step(-19, (k, v, o) => { k.ring(o, 150 + v * 11, [[1, 1, 0.11], [2.3, 0.4, 0.06], [4.1, 0.2, 0.03]]); k.hiss(o, { t: 0.03, f: 900, q: 1.5, v: 0.5 }); }),
  step_water: step(-18, (k, v, o) => { k.hiss(o, { t: 0.24, f: line([0, 500], [0.5, 1700 + v * 150], [1, 900]), q: 0.9, a: 0.03 }); for (let i = 0; i < 4; i++) k.tone(o, { at: 0.03 + k.r() * 0.15, f: glide(k.between(500, 900), k.between(1000, 1700)), t: 0.035, v: 0.3 }); }),
  jump: { t: 0.18, lv: -17, wet: 0.08, make(k, _v, o) { k.hiss(o, { t: 0.16, f: glide(500, 1300), q: 0.8, shape: arch(0.4) }); } },
  land: { t: 0.24, lv: -11, wet: 0.12, make(k, _v, o) { k.tone(o, { f: glide(112, 44), t: 0.16 }); k.hiss(o, { t: 0.11, f: 700, q: 0.7, v: 0.7 }); } },
  deny: { t: 0.26, lv: -13, note: 45, wet: 0.08, gap: 0.15, make(k, _v, o) { k.ring(o, midi(45), [[1, 1, 0.16], [2, 0.4, 0.1]], { soft: 0.004 }); k.ring(o, midi(45), [[1, 0.8, 0.12]], { at: 0.09, soft: 0.004 }); } },
  drink: { t: 0.55, lv: -13, wet: 0.08, make(k, _v, o) { for (let i = 0; i < 3; i++) k.tone(o, { at: i * 0.16, f: glide(290 + i * 40, 520 + i * 60), t: 0.1, a: 0.015 }); } },
  lock: { t: 0.1, lv: -18, note: 86, wet: 0.08, make(k, _v, o) { k.ring(o, midi(86), [[1, 1, 0.07], [2.7, 0.3, 0.03]]); } },
});
define('ui', {
  hover: { t: 0.06, lv: -27, note: 86, pri: 0, gap: 0.04, make(k, _v, o) { k.ring(o, midi(86), [[1, 1, 0.045]], { soft: 0.003 }); } },
  click: { t: 0.14, lv: -18, note: 74, wet: 0.1, make(k, _v, o) { k.ring(o, midi(74), [[1, 1, 0.1], [2.76, 0.3, 0.04]]); k.hiss(o, { t: 0.012, f: 2400, v: 0.7 }); } },
  page: { t: 0.3, lv: -18, n: 2, wet: 0.08, make(k, v, o) { k.hiss(o, { t: 0.24, f: glide(2100 + v * 300, 4600), q: 0.8, shape: arch(0.4) }); k.hiss(o, { at: 0.2, t: 0.04, f: 1500, q: 1, v: 0.6 }); } },
  talk: { t: 0.09, lv: -21, n: 3, wet: 0.05, pri: 0, make(k, v, o) { k.tone(o, { f: glide(205 + v * 12, 180), type: 'tri', t: 0.075, a: 0.008 }); k.mouth(o, [[500 + v * 160, 1, 3]], 0.5); } },
  coin: { t: 0.4, lv: -14, n: 2, wet: 0.2, make(k, v, o) { for (let i = 0; i < 4; i++) k.ring(o, 2350 + v * 90 + i * 410, [[1, 0.6, 0.18], [2.4, 0.4, 0.09]], { at: i * 0.045 + k.r() * 0.015 }); } },
  pickup: { t: 0.5, lv: -14, note: 81, wet: 0.3, make(k, _v, o) { k.ring(o, midi(74), [[1, 1, 0.3], [2, 0.3, 0.15]], { soft: 0.004 }); k.ring(o, midi(81), [[1, 0.6, 0.3], [2, 0.2, 0.2]], { at: 0.075, soft: 0.004 }); } },
  equip: { t: 0.24, lv: -13, wet: 0.15, make(k, _v, o) { k.hiss(o, { t: 0.09, f: 1900, q: 1.8 }); k.ring(o, 830, [[1, 0.4, 0.13], [2.7, 0.3, 0.07]], { at: 0.05 }); } },
  chest: { t: 0.9, lv: -9, wet: 0.3, make(k, _v, o) { for (let i = 0; i < 16; i++) k.ring(o, 345 + i * 9, [[1, 0.7, 0.05], [2.8, 0.5, 0.03]], { at: 0.02 + i * 0.022 + k.r() * 0.008, v: 0.4 + i * 0.03 }); k.tone(o, { at: 0.44, f: glide(140, 72), t: 0.24 }); k.hiss(o, { at: 0.44, t: 0.06, f: 700, v: 0.5 }); } },
  door: { t: 0.75, lv: -11, wet: 0.22, make(k, _v, o) { for (let i = 0; i < 12; i++) k.ring(o, 260 + Math.sin(i * 0.5) * 40, [[1, 0.6, 0.05], [2.9, 0.4, 0.03]], { at: 0.02 + i * 0.028 + k.r() * 0.01, v: 0.5 }); k.tone(o, { at: 0.42, f: glide(115, 62), t: 0.18 }); k.hiss(o, { at: 0.42, t: 0.05, f: 900, v: 0.5 }); } },
  gate: { t: 2.8, lv: -2, wet: 0.5, pri: 2, sr: 32000, make(k, _v, o) { for (let i = 0; i < 13; i++) { k.ring(o, k.between(170, 230), [[1, 1, 0.16], [2.7, 0.7, 0.1], [5.2, 0.5, 0.06]], { at: 0.05 + i * 0.17 }); k.hiss(o, { at: 0.05 + i * 0.17, t: 0.07, f: 1100, q: 1.5, v: 0.7 }); } k.hiss(o, { t: 2.3, f: 95, q: 1.6, v: 2, hold: true, a: 0.2 }); k.tone(o, { at: 2.28, f: glide(90, 32), t: 0.5, v: 1.8 }); } },
  mine: { t: 0.4, lv: -7, n: 2, wet: 0.35, make(k, v, o) { k.ring(o, 1420 + v * 80, [[1, 0.7, 0.2], [2.3, 0.4, 0.11], [3.8, 0.3, 0.06]]); k.hiss(o, { t: 0.06, f: 2600, q: 1.4 }); k.tone(o, { f: glide(170, 90), t: 0.07, v: 0.7 }); } },
  anvil: { t: 1.1, lv: -8, note: 81, wet: 0.35, make(k, _v, o) { k.ring(o, midi(81), [[1, 1, 0.7], [2.41, 0.6, 0.4], [3.9, 0.5, 0.25], [5.6, 0.3, 0.14]]); k.hiss(o, { t: 0.015, f: 3500, v: 1 }); } },
  snare: { t: 0.2, lv: -6, wet: 0.15, make(k, _v, o) { k.hiss(o, { t: 0.05, f: 3200, q: 1.6 }); k.ring(o, 610, [[1, 0.6, 0.12], [2.2, 0.4, 0.07]]); } },
  heal: { t: 1.3, lv: -12, note: 62, wet: 0.55, make(k, _v, o) { [62, 65, 69, 74].forEach((m, i) => k.tone(o, { at: i * 0.08, f: midi(m), t: 1 - i * 0.05, a: 0.04, v: 0.7 })); k.hiss(o, { t: 0.9, f: glide(1200, 3200), q: 2, v: 0.2, a: 0.2 }); } },
  // ---------- bells
  bell: { t: 6.5, lv: -3, note: 62, wet: 0.5, pri: 2, make(k, _v, o) { k.ring(o, midi(62), bell(6), { soft: 0.0015 }); k.hiss(o, { t: 0.03, f: 1900, v: 0.3 }); } },
  bell_plain: { t: 6.5, lv: -3, note: 65, wet: 0.5, pri: 2, make(k, _v, o) { k.ring(o, midi(65), bell(6, true), { soft: 0.0015 }); k.hiss(o, { t: 0.03, f: 1900, v: 0.3 }); } },
  /** The same bell with cloth round its clapper. */
  muffled: { t: 0.8, lv: -9, note: 62, wet: 0.16, make(k, _v, o) { k.ring(o, midi(62), [[0.5, 0.5, 0.5], [1, 1, 0.38], [2, 0.16, 0.16]], { soft: 0.012 }); k.hiss(o, { t: 0.09, f: 330, q: 0.8, v: 0.9, a: 0.01 }); } },
  handbell: { t: 2.8, lv: -3, note: 74, wet: 0.5, pri: 2, gap: 0.06, make(k, _v, o) { k.ring(o, midi(74), [[1, 1, 2.4], [2, 0.22, 1.2], [3.01, 0.42, 1], [4.1, 0.1, 0.4], [6.3, 0.14, 0.24]], { soft: 0.001 }); k.ring(o, midi(74) * 1.0028, [[1, 0.45, 2.2]]); k.hiss(o, { t: 0.015, f: 4200, v: 0.3 }); } },
  chime: { t: 4, lv: -4, note: 69, wet: 0.5, pri: 2, gap: 0.05, make(k, _v, o) { k.ring(o, midi(69), [[1, 1, 3.6], [2, 0.26, 1.8], [2.76, 0.12, 0.9], [5.4, 0.08, 0.35]], { soft: 0.002 }); k.ring(o, midi(69) * 1.0016, [[1, 0.5, 3.4]]); k.hiss(o, { t: 0.02, f: 2600, v: 0.3 }); } },
  /** A bell that will not come true. */
  sour: { t: 1.6, lv: -5, note: 69, wet: 0.35, make(k, _v, o) { k.ring(o, midi(69), [[1, 1, 1.2], [1.0595, 0.8, 1], [1.41, 0.5, 0.7], [2.1, 0.3, 0.4]], { soft: 0.004 }); k.hiss(o, { t: 0.05, f: 700, v: 0.5 }); } },
});
/** Makes one take of one sound, ready to play. */
export function render(name: string, take: number, kit: (sr: number, seed: string) => Kit): { data: Buf; sr: number } {
  const s = SOUNDS[name], sr = s.sr ?? 44100, k = kit(sr, name + take); let o = k.buf(s.t + (s.loop ?? 0)); o = s.make(k, take, o) ?? o; if (s.loop) o = k.loop(o, s.loop); return { data: level(o, sr, s.loop !== undefined), sr };
}
