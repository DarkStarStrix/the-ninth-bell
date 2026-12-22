import { bell, define, type Entry } from './bank';
import { glide, line } from './dsp';
import { midi } from './theme';
/** The players. Each is recorded on a few notes and moved to the ones between. */
const harp = (m: number): Entry => ({ t: m < 60 ? 3.2 : 2.6, lv: -14, note: m, wet: 0.35, make(k, _v, o) { k.pluck(o, midi(m), { t: m < 60 ? 3 : m < 70 ? 2.2 : 1.4, bright: m < 60 ? 0.2 : 0.42, pick: m < 60 ? 0.42 : 0.22 }); k.ring(o, midi(m), [[1, m < 60 ? 0.45 : 0.2, 1.6]], { soft: 0.004 }); k.pluck(o, midi(m) * 1.0012, { t: 1.8, bright: 0.3, v: 0.4 }); k.filter(o, 'lp', 500 + midi(m) * 4.5, 0.6); k.filter(o, 'hp', 60); } });
/** Root: a bamboo flute, with the breath left in. */
const flute = (m: number): Entry => ({ t: 3.6, lv: -14, note: m, wet: 0.5, make(k, _v, o) { const f = midi(m), s = line([0, 0], [0.05, 0.75], [0.16, 0.9], [0.55, 1], [0.8, 0.7], [1, 0]), p = (q: number) => f * (q < 0.05 ? 0.975 + q * 0.5 : 1) * (1 + 0.0045 * Math.max(0, Math.min(1, (q - 0.22) * 4)) * Math.sin(q * 3.6 * 6.283 * 4.8)); k.tone(o, { f: p, t: 3.55, shape: s }); k.tone(o, { f: q => p(q) * 2, t: 3.55, v: 0.2, shape: s }); k.tone(o, { f: q => p(q) * 3, t: 3.55, v: 0.09, shape: s }); k.hiss(o, { t: 3.5, f, q: 7, v: 0.55, shape: s }); k.hiss(o, { t: 0.16, f: f * 3.2, q: 2, v: 0.32, a: 0.02 }); k.hiss(o, { t: 3.5, f: 2600, q: 0.8, v: 0.045, shape: s }); } });
/** Stone: slabs struck with a soft mallet. */
const stone = (m: number): Entry => ({ t: 1.7, lv: -13, note: m, wet: 0.4, make(k, _v, o) { k.ring(o, midi(m), [[1, 1, 1.4], [3.98, 0.28, 0.35], [9.2, 0.1, 0.09]], { soft: 0.0025 }); k.ring(o, 95, [[1, 0.4, 0.1]]); k.hiss(o, { t: 0.02, f: 1500, v: 0.3 }); } });
/** Water: the rim of a glass. */
const glass = (m: number): Entry => ({ t: 4.4, lv: -17, note: m, wet: 0.65, make(k, _v, o) { const s = line([0, 0], [0.05, 0.9], [0.2, 1], [0.6, 0.45], [1, 0]); k.tone(o, { f: midi(m), t: 4.35, shape: s, am: [3.7, 0.22] }); k.tone(o, { f: midi(m) * 1.0024, t: 4.35, v: 0.6, shape: s }); k.tone(o, { f: midi(m) * 2.003, t: 4.35, v: 0.14, shape: s }); k.tone(o, { f: midi(m) * 3.01, t: 4.35, v: 0.05, shape: s }); k.ring(o, midi(m), [[2.76, 0.1, 0.4]]); } });
/** Flame: a horn, held low and warm. */
const horn = (m: number): Entry => ({ t: 4.2, lv: -13, note: m, wet: 0.45, make(k, _v, o) { const s = line([0, 0], [0.09, 0.85], [0.4, 1], [0.72, 0.8], [1, 0]); for (const d of [0.9985, 1.0015]) k.tone(o, { f: q => midi(m) * d * (q < 0.04 ? 0.985 + q * 0.375 : 1), type: 'saw', t: 4.15, shape: s, vib: [4.6, 0.0022] }); k.filter(o, 'lp', line([0, 260], [0.1, 1000], [0.45, 1350], [1, 330]), 0.8); k.filter(o, 'lp', 2400); } });
const strings = (m: number): Entry => ({ t: 6, lv: -17, note: m, wet: 0.45, make(k, _v, o) { const s = line([0, 0], [0.16, 0.8], [0.45, 1], [0.7, 0.75], [1, 0]); for (const d of [0.9955, 0.9982, 1.0004, 1.0025, 1.005]) k.tone(o, { f: midi(m) * d, type: 'saw', t: 5.95, shape: s, vib: [4.4 + d, 0.0024] }); k.filter(o, 'lp', line([0, 500], [0.45, 1500], [1, 500])); k.filter(o, 'hp', 90); } });
const short = (m: number): Entry => ({ t: 0.42, lv: -13, n: 2, note: m, wet: 0.2, make(k, _v, o) { for (const d of [0.997, 1.003]) k.tone(o, { f: midi(m) * d, type: 'saw', t: 0.36, a: 0.012 }); k.hiss(o, { t: 0.05, f: 2600, q: 1, v: 0.35 }); k.filter(o, 'lp', glide(2600, 700)); k.filter(o, 'hp', 80); } });
/** Voices without words. */
const choir = (m: number): Entry => ({ t: 6.4, lv: -17, note: m, wet: 0.7, make(k, _v, o) { const s = line([0, 0], [0.2, 0.8], [0.5, 1], [0.75, 0.7], [1, 0]); for (let i = 0; i < 6; i++) { const d = 1 + (i - 2.5) * 0.0026; k.tone(o, { f: midi(m) * d, type: 'saw', t: 6.35, shape: s, vib: [4.3 + i * 0.27, 0.0045] }); } k.mouth(o, [[midi(m), 0.9, 2], [line([0, 370], [0.5, 560], [1, 400]), 0.7, 2.5], [line([0, 850], [0.5, 1080], [1, 880]), 0.6, 6], [2500, 0.14, 6]], 0.02); k.hiss(o, { t: 6.3, f: 3000, q: 0.8, v: 0.012, shape: s }); } });
define('score', {
  harp_50: harp(50), harp_62: harp(62), harp_74: harp(74), flute_62: flute(62), flute_69: flute(69), stone_57: stone(57), stone_69: stone(69), glass_74: glass(74), horn_57: horn(57), horn_65: horn(65),
  str_41: strings(41), str_50: strings(50), str_62: strings(62), short_50: short(50), short_62: short(62), choir_57: choir(57), choir_67: choir(67),
  bass_38: { t: 2.2, lv: -12, note: 38, wet: 0.12, make(k, _v, o) { k.tone(o, { f: midi(38), type: 'saw', t: 2, a: 0.02 }); k.tone(o, { f: midi(38), t: 2, a: 0.01, v: 0.8 }); k.filter(o, 'lp', glide(700, 160)); } },
  drum_38: { t: 0.8, lv: -8, n: 2, note: 38, wet: 0.25, make(k, _v, o) { k.tone(o, { f: line([0, 118], [0.09, 70], [1, 58]), t: 0.6 }); k.hiss(o, { t: 0.05, f: 700, q: 0.7, v: 0.5 }); } },
  drum_50: { t: 0.5, lv: -11, n: 2, note: 50, wet: 0.22, make(k, _v, o) { k.tone(o, { f: line([0, 190], [0.12, 128], [1, 112]), t: 0.34 }); k.hiss(o, { t: 0.045, f: 1200, q: 0.8, v: 0.5 }); } },
  tap_62: { t: 0.14, lv: -19, n: 3, note: 62, wet: 0.15, make(k, v, o) { k.hiss(o, { t: 0.035, f: 2900 + v * 400, q: 1.3 }); k.tone(o, { f: 330, t: 0.03, v: 0.4 }); } },
  low_38: { t: 6.5, lv: -8, note: 38, wet: 0.5, sr: 24000, make(k, _v, o) { k.ring(o, midi(38), bell(6), { soft: 0.004 }); } },
});
