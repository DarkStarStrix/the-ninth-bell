import { describe, expect, it } from 'vitest';
import { render, SOUNDS } from '../src/audio/bank';
import '../src/audio/instruments'; import '../src/audio/nature';
import { Kit } from '../src/audio/dsp';
import { Score, type Place, type Scene } from '../src/audio/Score';
import { BELL_NOTE, BLADE_NOTE, DEFLECT, LINK, nearest, NINTH, PEAL, SCALE, THEME } from '../src/audio/theme';
import { BELLS } from '../src/data/locations';
import { spectrum, strongest, toMidi } from './spectrum';
/** The missing note. Only these may hold it, and only faintly, until the bell is rung. */
const MAY = new Set(['gold']);
const isE = (m: number, cents = 40) => { const c = (((m - NINTH) % 12) + 12) % 12; return Math.min(c, 12 - c) * 100 < cents; };
const cents = (m: number, n: number) => { const d = (((m - n) % 12) + 12) % 12; return 100 * (d > 6 ? d - 12 : d); };
const kit = (sr: number, s: string) => new Kit(sr, s); const all = Object.keys(SOUNDS).map(n => ({ n, takes: Array.from({ length: SOUNDS[n].n ?? 1 }, (_, i) => render(n, i, kit)) }));
describe('the missing ninth', () => {
  it('is in none of the tables', () => { for (const m of [...THEME, ...SCALE, ...DEFLECT, ...LINK.flat(), ...Object.values(BLADE_NOTE), ...Object.values(BELL_NOTE), ...PEAL.map(p => p[1])]) expect(isE(m), String(m)).toBe(false); });
  it('cannot be asked for by frequency', () => { for (let f = 100; f < 2000; f += 3) expect(isE(nearest(f))).toBe(false); expect(nearest(659.25)).not.toBe(NINTH); });
  it('is never written by the score, whatever has been won and wherever the player is', () => {
    const places: Place[] = ['menu', 'village', 'forest', 'lake', 'open', 'night', 'keep', 'mine', 'rootvault', 'choir', 'foundry', 'undercroft', 'combat', 'boss', 'ending'], players = new Set(['bell', 'muffled', ...Object.keys(SOUNDS).map(k => k.split('_')[0])]), bad = new Set<string>(); let notes = 0;
    for (const place of places) for (let won = 0; won < 16; won++) { const S = new Score(), s: Scene = { place, voices: [1, 2, 4, 8].map(b => !!(won & b)), heat: (won % 5) / 4, mend: won / 15, hushed: won % 2 === 0 }; S.enter(place, 'open'); for (let b = 0; b < 40; b++) { const d = S.next(s, (who, m, t, v) => { notes++; if (isE(m)) bad.add(`E: ${place} ${who} ${m}`); if (!(t >= 0 && v > 0 && v <= 1.1)) bad.add(`${place} ${who} at ${t}, strength ${v}`); if (!players.has(who)) bad.add(`nobody plays ${who}`); }); if (!(d > 0)) bad.add(`${place}: a bar of ${d}`); } }
    expect([...bad]).toEqual([]); expect(notes).toBeGreaterThan(20000);
  }, 30000);
  it('rings in no sound but those allowed', () => { const bad: string[] = []; for (const { n, takes: [r] } of all) { if (MAY.has(n)) continue; const [P, hz] = spectrum(r.data, r.sr), s = strongest(P, hz, 60); if (s.share > 0.3 && isE(toMidi(s.f))) bad.push(`${n} ${s.f.toFixed(1)} Hz, ${(s.share * 100).toFixed(0)}%`); } expect(bad).toEqual([]); }, 30000);
});
describe('every sound', () => {
  it('is finite, not silent and below full scale', () => { for (const { n, takes } of all) for (const { data } of takes) { let p = 0, e = 0; for (const x of data) { p = Math.max(p, Math.abs(x)); e += x * x; } expect(Number.isFinite(e), n).toBe(true); expect(p, n).toBeGreaterThan(0.02); expect(p, n).toBeLessThanOrEqual(0.96); } });
  it('sits on the note it says it has, within 15 cents, or 25 if it is too short to tell', () => { const off: string[] = []; for (const { n, takes } of all) { const m = SOUNDS[n].note; if (m === undefined || /^(drum|tap)_|^sour$|^break$|^execute$/.test(n)) continue; const [P, hz] = spectrum(takes[0].data, takes[0].sr, 65536), s = strongest(P, hz, 50), c = cents(toMidi(s.f), m); if (process.env.TABLE) console.log(n.padEnd(16), m, s.f.toFixed(1), c.toFixed(1)); if (Math.abs(c) > (SOUNDS[n].t < 0.3 ? 25 : 15)) off.push(`${n} ${m}: ${s.f.toFixed(1)} Hz, ${c.toFixed(0)} cents`); } expect(off).toEqual([]); });
  it('ends in silence, or runs into its own beginning', () => { for (const { n, takes } of all) for (const { data } of takes) { const L = data.length; if (SOUNDS[n].loop === undefined) { expect(Math.abs(data[L - 1]), n).toBeLessThan(1e-3); continue; } let step = 0; for (let i = 1; i < L; i++) step = Math.max(step, Math.abs(data[i] - data[i - 1])); expect(Math.abs(data[0] - data[L - 1]), n).toBeLessThanOrEqual(step); } });
});
describe('the bells of the Vale', () => { it('all stand where the peal expects them, each on its own note', () => { expect(PEAL.map(p => p[0]).sort()).toEqual(BELLS.map(b => b.id).sort()); expect(new Set(PEAL.map(p => p[1])).size).toBe(8); expect(PEAL.slice(0, 4).map(p => p[1])).toEqual([...THEME]); }); });
