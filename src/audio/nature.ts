import { arch, define, type Entry } from './bank';
import { glide, line, Svf, type Buf, type Kit } from './dsp';
import { midi } from './theme';
const TAU = 6.283185;
/** Noise through a band that wanders. `f` is given the time as a share of the loop. */
const air = (k: Kit, o: Buf, type: 'lp' | 'bp' | 'hp', q: number, f: (t: number) => number, v: (t: number) => number = () => 1, dark = 0) => { const F = new Svf(k.sr, type, f(0), q), n = o.length; let b = 0; for (let i = 0; i < n; i++) { const t = i / k.sr; if ((i & 31) === 0) F.set(f(t), q); const w = k.r() * 2 - 1; b += (w - b) * (1 - dark); o[i] += F.run(b) * v(t); } return o; };
const loop = (lv: number, make: Entry['make'], t = 8, sr = 32000): Entry => ({ t, loop: 1.5, lv, sr, make });
const w = (t: number, s: number, p = 0) => Math.sin(t * TAU * s + p);
define('vale', {
  wind: loop(-26, (k, _v, o) => { air(k, o, 'bp', 0.7, t => 400 + 170 * w(t, 0.13) + 90 * w(t, 0.31, 2), t => 0.75 + 0.25 * w(t, 0.21, 1), 0.5); }, 10, 24000),
  leaves: loop(-27, (k, _v, o) => { air(k, o, 'bp', 0.7, t => 3300 + 700 * w(t, 0.19), t => 0.6 + 0.25 * w(t, 0.23) + 0.15 * w(t, 0.9, 1)); for (let i = 0; i < 40; i++) k.hiss(o, { at: k.r() * 9, t: 0.05, f: k.between(2500, 6000), q: 1.2, v: 0.5, a: 0.01 }); }),
  lake: loop(-23, (k, _v, o) => { air(k, o, 'bp', 0.8, () => 520, t => 0.25 + 0.2 * Math.max(0, w(t, 0.34)) + 0.12 * Math.max(0, w(t, 0.57, 2)), 0.3); for (let i = 0; i < 34; i++) { const f = k.between(380, 900); k.tone(o, { at: k.r() * 9, f: glide(f, f * k.between(1.3, 1.9)), t: k.between(0.05, 0.12), v: k.between(0.03, 0.1), a: 0.012 }); } }),
  falls: loop(-13, (k, _v, o) => { air(k, o, 'lp', 0.5, t => 1500 + 200 * w(t, 0.4), undefined, 0.2); air(k, o, 'bp', 0.6, () => 240, () => 0.9); }, 6),
  rain: loop(-18, (k, _v, o) => { air(k, o, 'hp', 0.6, () => 2400, () => 0.35); for (let i = 0; i < 900; i++) k.hiss(o, { at: k.r() * 7.4, t: 0.012, f: k.between(1800, 7500), q: 1.5, v: k.between(0.15, 0.8) }); }, 6, 44100),
  roof: loop(-18, (k, _v, o) => { air(k, o, 'bp', 0.6, () => 620, () => 0.3); for (let i = 0; i < 380; i++) k.ring(o, k.between(380, 1300), [[1, 0.5, 0.035], [2.3, 0.3, 0.02]], { at: k.r() * 7.4, v: k.between(0.2, 0.8) }); }, 6),
  hearth: loop(-20, (k, _v, o) => { air(k, o, 'lp', 0.6, t => 300 + 60 * w(t, 0.7), t => 0.6 + 0.3 * w(t, 1.1) * w(t, 0.3), 0.3); for (let i = 0; i < 60; i++) k.hiss(o, { at: k.r() * 9, t: k.between(0.006, 0.02), f: k.between(1300, 5200), q: 1.6, v: k.between(0.2, 1) }); }),
  crickets: loop(-28, (k, _v, o) => { for (let c = 0; c < 3; c++) { const f = 4100 + c * 330, rate = [2, 1.75, 1.5][c], n = Math.floor(9.5 * rate); for (let i = 0; i < n; i++) if (k.r() < 0.85) for (let j = 0; j < 3; j++) k.tone(o, { at: i / rate + j * 0.034 + c * 0.13, f, t: 0.026, a: 0.008, v: [1, 0.6, 0.4][c] }); } }, 8, 44100),
  // Life. One creature at a time, with room round it.
  bird: { t: 1.5, lv: -20, n: 6, wet: 0.45, pri: 0, make(k, v, o) {
    if (v === 0) for (let i = 0; i < 3; i++) k.tone(o, { at: i * 0.17, f: glide(3300 - i * 220, 2700 - i * 200), t: 0.12, a: 0.015 }); // three falling whistles
    if (v === 1) for (let i = 0; i < 9; i++) k.tone(o, { at: i * 0.075, f: line([0, 4200], [0.5, 5000 + i * 40], [1, 4300]), t: 0.055, a: 0.012, v: 0.4 + i * 0.06 }); // a trill that grows
    if (v === 2) { k.tone(o, { f: 2349, t: 0.34, a: 0.03 }); k.tone(o, { at: 0.38, f: 2093, t: 0.5, a: 0.03 }); } // two notes, one step down
    if (v === 3) for (let i = 0; i < 4; i++) k.tone(o, { at: i * 0.2, f: line([0, 2500], [0.3, 3600], [1, 2900 + (i % 2) * 400]), t: 0.14, a: 0.02, vib: [30, 0.03] });
    if (v === 4) for (let i = 0; i < 5; i++) k.tone(o, { at: i * 0.14, f: glide(k.between(2600, 4400), k.between(2600, 4400)), t: 0.11, a: 0.02 });
    if (v === 5) { for (let i = 0; i < 2; i++) k.tone(o, { at: i * 0.62, f: line([0, 700], [0.2, 760], [1, 690]), t: 0.5, a: 0.05, am: [27, 0.35] }); } // a dove
  } },
  owl: { t: 1.9, lv: -17, wet: 0.6, pri: 0, make(k, _v, o) { for (const [t, d, f] of [[0, 0.28, 398], [0.55, 0.16, 392], [0.78, 0.7, 392]]) { k.tone(o, { at: t, f: line([0, f * 0.95], [0.2, f], [1, f * 0.92]), t: d + 0.08, shape: arch(0.3), vib: [6, 0.006] }); k.hiss(o, { at: t, t: d, f, q: 4, v: 0.2, shape: arch(0.3) }); } } },
  sheep: { t: 0.9, lv: -20, n: 2, wet: 0.3, pri: 0, make(k, v, o) { const f = 235 + v * 60; k.tone(o, { f: line([0, f], [0.3, f * 1.08], [1, f * 0.9]), type: 'saw', t: 0.8, am: [11 + v * 2, 0.6], shape: line([0, 0], [0.1, 1], [0.8, 0.7], [1, 0]) }); k.mouth(o, [[780, 1.2, 5], [1750, 0.8, 6], [2700, 0.3, 6]]); } },
  crow: { t: 0.95, lv: -18, n: 2, wet: 0.5, pri: 0, make(k, v, o) { for (let i = 0; i < 2 + v; i++) { k.tone(o, { at: i * 0.3, f: line([0, 520], [0.3, 560], [1, 440]), type: 'saw', t: 0.24, am: [70, 0.6], shape: arch(0.25) }); k.hiss(o, { at: i * 0.3, t: 0.24, f: 1500, q: 1.5, v: 0.5, shape: arch(0.25) }); } k.mouth(o, [[1050, 1.2, 4], [1750, 0.8, 5]], 0.1); } },
  /** A diver on the lake. Two long notes. */
  diver: { t: 3, lv: -17, wet: 0.8, pri: 0, make(k, _v, o) { k.tone(o, { f: line([0, 560], [0.25, 587], [0.4, 880], [0.8, 870], [1, 700]), t: 2.8, shape: line([0, 0], [0.12, 0.8], [0.45, 1], [0.8, 0.6], [1, 0]), vib: [5.5, 0.006] }); k.tone(o, { f: line([0, 1120], [0.25, 1174], [0.4, 1760], [0.8, 1740], [1, 1400]), t: 2.8, v: 0.12, shape: arch(0.45) }); } },
  fish: { t: 0.5, lv: -20, n: 2, wet: 0.3, pri: 0, make(k, _v, o) { k.hiss(o, { t: 0.2, f: glide(600, 1900), q: 0.9, a: 0.02 }); for (let i = 0; i < 5; i++) { const f = k.between(420, 800); k.tone(o, { at: 0.05 + k.r() * 0.25, f: glide(f, f * 1.8), t: 0.06, v: 0.5 }); } } },
  hammer: { t: 1.7, lv: -21, wet: 0.5, pri: 0, note: 81, make(k, _v, o) { for (const t of [0, 0.42, 0.62, 1.04]) k.ring(o, midi(81), [[1, 0.7, 0.4], [2.41, 0.6, 0.25], [3.9, 0.4, 0.12]], { at: t, v: t === 0.62 ? 0.4 : 1 }); } },
  creak: { t: 1.6, lv: -18, n: 3, wet: 0.4, pri: 0, make(k, v, o) { let t = 0.02; for (let i = 0; i < 34 && t < 1.4; i++) { k.ring(o, 190 + v * 55, [[1, 1, 0.05], [2.6, 0.6, 0.03], [4.3, 0.3, 0.02]], { at: t, v: Math.sin((i / 34) * Math.PI) }); t += 0.055 - 0.03 * Math.sin((i / 34) * Math.PI) + k.r() * 0.012; } } },
});
define('under', {
  cave: loop(-22, (k, _v, o) => { air(k, o, 'lp', 1.4, t => 130 + 40 * w(t, 0.11), t => 0.8 + 0.2 * w(t, 0.17)); air(k, o, 'bp', 5, t => 290 + 30 * w(t, 0.2), () => 0.35); }, 10, 16000),
  /** The Hush: a pressure rather than a note. */
  hush: loop(-21, (k, _v, o) => { for (const [f, p] of [[73.4, 0], [103.8, 1], [77.8, 2]]) { const c = Math.round(f * 10) / 10; k.tone(o, { f: c, t: 11.5, v: 0.6, shape: q => 0.6 + 0.4 * w(q * 11.5, 0.2, p) }); } air(k, o, 'bp', 6, t => 420 + 160 * w(t, 0.1), () => 0.5); air(k, o, 'hp', 0.7, () => 5000, t => 0.03 + 0.02 * w(t, 0.3)); }, 10, 24000),
  forge: loop(-15, (k, _v, o) => { air(k, o, 'lp', 0.8, t => 190 + 70 * w(t, 0.25), t => 0.6 + 0.4 * w(t, 0.25)); air(k, o, 'bp', 1, () => 900, t => 0.12 + 0.1 * w(t, 0.25)); for (let i = 0; i < 26; i++) k.hiss(o, { at: k.r() * 9, t: 0.02, f: k.between(1200, 4200), q: 2, v: 0.4 }); }),
  drowned: loop(-16, (k, _v, o) => { air(k, o, 'lp', 1, t => 210 + 60 * w(t, 0.15), t => 0.7 + 0.3 * w(t, 0.2)); for (let i = 0; i < 46; i++) { const f = k.between(160, 520); k.tone(o, { at: k.r() * 9, f: glide(f, f * 1.7), t: k.between(0.05, 0.16), v: k.between(0.05, 0.2), a: 0.015 }); } }),
  drip: { t: 0.7, lv: -17, n: 4, wet: 0.8, pri: 0, make(k, v, o) { const f = [880, 1175, 698, 1047][v]; k.tone(o, { f: glide(f * 0.82, f * 1.24), t: 0.06, a: 0.004 }); k.tone(o, { at: 0.07, f: glide(f * 1.1, f * 1.7), t: 0.04, v: 0.4 }); } },
  /** Someone still at work, a long way down. */
  pick: { t: 0.9, lv: -20, n: 2, wet: 0.8, pri: 0, make(k, v, o) { k.ring(o, 1180 + v * 60, [[1, 0.6, 0.3], [2.3, 0.5, 0.16], [3.7, 0.3, 0.08]]); k.tone(o, { f: glide(180, 90), t: 0.08, v: 0.6 }); k.filter(o, 'lp', 2400); } },
  stones: { t: 1.1, lv: -19, n: 2, wet: 0.6, pri: 0, make(k, _v, o) { for (let i = 0; i < 9; i++) k.ring(o, k.between(500, 1500), [[1, 0.8, 0.05], [2.2, 0.4, 0.03]], { at: 0.02 + i * 0.07 + k.r() * 0.06, v: 1 - i * 0.09 }); k.hiss(o, { t: 0.9, f: 700, q: 0.8, v: 0.12 }); } },
});
/** Rooms: decaying noise, darker as it fades. Two takes make the two ears. */
define('ui', {
  room_open: { t: 1.7, lv: 0, n: 2, make(k, _v, o) { air(k, o, 'lp', 0.6, t => 5200 * Math.exp(-t * 1.8) + 350); const n = o.length; for (let i = 0; i < n; i++) o[i] *= Math.exp((-6.9 * i) / k.sr / 1.5) * (i < k.sr * 0.018 ? 0 : 1); } },
  room_stone: { t: 4, lv: 0, n: 2, make(k, _v, o) { air(k, o, 'lp', 0.6, t => 4300 * Math.exp(-t * 0.9) + 260); const n = o.length; for (let i = 0; i < n; i++) o[i] *= Math.exp((-6.9 * i) / k.sr / 3.5) * (i < k.sr * 0.026 ? 0 : 1); for (let i = 0; i < 9; i++) o[Math.round(k.between(0.02, 0.11) * k.sr)] += k.between(-1, 1) * 1.2; } },
  /** One unwavering note, for a chime that is being carried or a door that is listening. The turns fit the loop exactly. */
  hum: { t: 4, loop: 0, lv: -15, note: 69, sr: 24000, make(k, _v, o) { for (const [f, v] of [[440, 1], [440.5, 0.5], [880, 0.16], [1320.25, 0.05]]) k.tone(o, { f, t: 4, v, shape: 1 }); } },
  /** The sword on its own, answering the village bell on the same note. */
  sheath: { t: 6.5, lv: -10, note: 69, wet: 0.7, pri: 2, make(k, _v, o) { for (const d of [1, 1.0019]) k.ring(o, midi(69) * d, [[1, 1, 6], [2, 0.18, 4], [2.996, 0.14, 4.5]], { soft: 0.9, v: 0.6 }); } },
});
