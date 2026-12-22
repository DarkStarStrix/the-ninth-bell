import { THEME } from './theme';
/** Where the music is. Each place in `PLACES` has its own way with the same tune. */
export type Place = 'menu' | 'village' | 'forest' | 'lake' | 'open' | 'night' | 'keep' | 'mine' | 'rootvault' | 'choir' | 'foundry' | 'undercroft' | 'belfry' | 'ending' | 'combat' | 'boss';
export interface Scene {
  place: Place; /** Root, Stone, Water, Flame: which have been won back, in any order. */ voices: readonly boolean[];
  /** 0 to 1: how well the fight is flowing. */ heat: number; /** 0 to 1: how far the Vale has mended. */ mend: number; /** A foe of the Hush: its bell does not ring. */ hushed: boolean;
}
/** Where the notes go: player, note, seconds from the bar's start, strength 0 to 1, length in seconds, left to right. */
export type Play = (who: string, note: number, t: number, v: number, len?: number, pan?: number) => void;
const Dm = [50, 57, 62, 65], F = [53, 57, 60, 65], Bb = [46, 53, 58, 62], C = [48, 55, 60, 67], Gm = [43, 55, 58, 62], D5 = [38, 50, 57, 62];
/** Who carries each note of the tune once its voice is back. */
export const VOICE_PLAYER = ['flute', 'stone', 'glass', 'horn'] as const;
const VOICE_SHIFT = [0, 0, 12, 0], VOICE_LEVEL = [1, 1, 0.9, 0.85];
/** Sixteen bars of three. The tune is asked twice, by the voices; between, the place gives its own answer: [beat, note, beats]. */
const CHORDS = [Dm, F, Bb, C, Bb, Dm, Gm, C, Dm, F, Bb, C, Gm, C, Dm, Dm];
const REPLY: Record<number, [number, number, number][]> = { 2: [[2, 67, 1]], 4: [[0, 74, 2], [2, 72, 1]], 5: [[0, 69, 3]], 6: [[0, 67, 2], [2, 65, 1]], 7: [[0, 67, 3]], 10: [[2, 67, 1]], 12: [[0, 70, 2], [2, 69, 1]], 13: [[0, 67, 2], [2, 65, 1]], 14: [[0, 62, 3]] };
interface Air { bpm: number; lead: string; shift: number; /** How the chords are laid under the tune. */ under: 'arp' | 'rock' | 'drift' | 'still'; /** Seconds the place is left to itself between two playings. */ rest: [number, number]; v: number; dance?: boolean }
const AIRS: Partial<Record<Place, Air>> = {
  village: { bpm: 96, lead: 'harp', shift: 0, under: 'rock', rest: [14, 28], v: 0.95, dance: true },
  forest: { bpm: 66, lead: 'harp', shift: -12, under: 'drift', rest: [28, 50], v: 0.8 },
  lake: { bpm: 60, lead: 'glass', shift: 12, under: 'arp', rest: [24, 44], v: 0.8 },
  open: { bpm: 78, lead: 'harp', shift: 0, under: 'arp', rest: [24, 46], v: 0.85 },
  night: { bpm: 56, lead: 'str', shift: 0, under: 'still', rest: [40, 70], v: 0.75 },
  menu: { bpm: 54, lead: 'harp', shift: 0, under: 'arp', rest: [9, 12], v: 0.9 },
  ending: { bpm: 60, lead: 'harp', shift: 0, under: 'arp', rest: [6, 9], v: 1 },
};
/** Writes the music one bar at a time. It knows nothing of sound cards, so what it plays can be checked. */
export class Score {
  private bar = 0; private seed = 11; private tune = 0;
  /** Goes to a new place. Outdoors the music waits a little before it begins, longest after a fight. */
  enter(place: Place, from: Place) { this.bar = 0; if (place === 'combat' || place === 'boss' || place === 'menu' || place === 'ending') return 0.05; return from === 'combat' || from === 'boss' ? 9 + this.r() * 6 : from === 'menu' ? 5 : 2.5 + this.r() * 3; }
  private r() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private rest(a: number, b: number) { return a + this.r() * (b - a); }
  /** Plays the next bar and returns how long it is, with any silence after it. */
  next(s: Scene, play: Play): number { const n = this.bar++, A = AIRS[s.place]; return A ? this.air(A, n, s, play) : s.place === 'combat' || s.place === 'boss' ? this.fight(n, s, play) : this.deep(n, s, play); }
  /** A note of the tune. Until its voice is won back it sounds like a bell with cloth round its clapper. */
  private voice(i: number, s: Scene, t: number, v: number, len: number, play: Play, shift = 0) {
    if (s.place === 'menu' || s.place === 'ending') return play('bell', THEME[i], t, v * 0.8, 6); if (!s.voices[i]) return play('muffled', THEME[i] + shift, t, v * 0.75);
    play(VOICE_PLAYER[i], THEME[i] + VOICE_SHIFT[i] + shift, t, v * VOICE_LEVEL[i], len, [-0.35, 0.3, -0.2, 0.35][i]);
  }
  private air(A: Air, n: number, s: Scene, play: Play): number {
    const i = n % 16, beat = 60 / A.bpm, bar = beat * 3, ch = CHORDS[i], won = s.voices.filter(Boolean).length, ask = i % 8 < 4 && i !== 12 && i !== 13 && i !== 14 && i !== 15, v = A.v;
    if (ask) this.voice(i % 4, s, 0, v, bar * 1.1, play); for (const [b, m, d] of REPLY[i] ?? []) play(A.lead, m + A.shift, b * beat, v * (0.62 + this.r() * 0.12), d * beat * 1.15, 0.12);
    // The ground under the tune thins out in the last two bars, and then there is only the place.
    if (i < 15) {
      if (A.under === 'rock') { play('harp', ch[0] < 46 ? ch[0] + 12 : ch[0], 0, v * 0.5, bar, -0.15); for (const b of [1, 2]) for (const m of ch.slice(1, 3)) play('harp', m, b * beat + 0.012 * (m === ch[2] ? 1 : 0), v * (0.26 + this.r() * 0.08), beat, 0.1); }
      if (A.under === 'arp') [0, 1, 2, 3, 2, 1].forEach((q, j) => { if (i === 14 && j > 2) return; if (j === 0 || this.r() < 0.86) play('harp', ch[q], j * beat * 0.5, v * (j ? 0.24 + this.r() * 0.08 : 0.42), beat * 1.6, j % 2 ? 0.2 : -0.2); });
      if (A.under === 'drift') { play('harp', ch[0] < 46 ? ch[0] + 12 : ch[0], 0, v * 0.42, bar, -0.2); if (this.r() < 0.6) play('harp', ch[2 + (this.r() * 2 | 0)], beat * (1 + (this.r() * 2 | 0)), v * 0.24, beat * 2, 0.25); }
      if (A.under === 'still' && i % 2 === 0) for (const m of ch.slice(0, 2)) play('str', m, 0, v * 0.5, bar * 2.1);
    }
    // What the Vale has got back stays under everything: first held strings, then a drum in the village, then voices.
    if (won >= 1 && i % 2 === 0 && i < 14 && A.under !== 'still') play('str', ch[1], 0, v * (0.3 + 0.25 * s.mend), bar * 2.05, -0.1); if (won >= 2 && A.dance && i > 3 && i < 14) { play('drum', 50, 0, v * 0.36); play('tap', 62, beat, v * 0.4); play('tap', 62, beat * 2, v * 0.55); if (this.r() < 0.5) play('tap', 62, beat * 2.5, v * 0.3); }
    if (won >= 3 && i >= 8 && i < 14 && i % 2 === 0) for (const m of [ch[1], ch[3]]) play('choir', m, 0, v * 0.34, bar * 2.1, m === ch[1] ? -0.3 : 0.3); if (won === 4 && i > 3 && i < 8) play('glass', ch[2] + 12, beat * 1.5, v * 0.3, bar);
    if (i < 15) return bar; const [a, b] = A.rest; return bar + this.rest(a, b) * (1.1 - 0.35 * s.mend);
  }
  /** Under the ground there is less to say. */
  private deep(n: number, s: Scene, play: Play): number {
    const i = n % 16, r = () => this.r();
    switch (s.place) {
      case 'keep': { // The tune at half its pace, low, with the cloth still on.
        const m = [Dm, D5, Bb, D5][(i >> 1) % 4]; if (i % 2 === 0) { play('str', m[0] < 41 ? m[0] + 12 : m[0], 0, 0.6, 7); play('str', m[1], 0.4, 0.36, 7); } if (i % 2 === 0 && i < 8) this.voice(i >> 1, s, 1.6, 0.8, 4.5, play, i >> 1 === 3 ? -12 : 0); return i === 9 ? 3.6 + this.rest(24, 42) : i > 9 ? (this.bar = 0, 0.1) : 3.6; }
      case 'mine': { // Picks, in time, from a shift that has not ended. One stroke is always missing.
        const beat = 0.62, miss = (n * 5) % 7; [0, 1, 2.5, 3, 4, 5, 6.5].forEach((b, j) => { if (j !== miss) play('stone', j % 3 === 0 ? 50 : 57, b * beat, 0.3 + 0.16 * (j % 3 === 0 ? 1 : 0) + r() * 0.06, 1.4, j % 2 ? 0.4 : -0.4); }); if (i % 4 === 1) this.voice(1, s, 0, 0.7, 3, play, -12); if (i % 4 === 0) play('str', 38 + 12, 0, 0.4, 6); return beat * 8 + (i % 6 === 5 ? this.rest(14, 26) : 0); }
      case 'rootvault': { if (i % 2 === 0) play('harp', [50, 53, 48, 55][(i >> 1) % 4], 0, 0.5, 4, -0.2); if (r() < 0.55) play('harp', [62, 65, 57, 60][(r() * 4) | 0], 1.8 + r(), 0.24, 3, 0.3); if (i % 4 === 2) this.voice(this.tune++ % 4, s, 0.6, 0.55, 3.4, play); return 4.2 + (i === 11 ? this.rest(10, 20) : 0); }
      case 'choir': { const c = [Dm, Bb, Gm, C][i % 4]; for (const [j, m] of [c[1], c[2], c[3]].entries()) play('choir', m, j * 0.25, 0.5, 6.4, (j - 1) * 0.35); if (i % 4 === 0) play('low', 38, 0, 0.4); if (i % 2 === 1) play('glass', [69, 65, 72, 67][(r() * 4) | 0] + 12, 2 + r(), 0.3, 4, 0.3); return 5.6 + (i % 8 === 7 ? this.rest(12, 22) : 0); }
      case 'foundry': { const beat = 0.75, c = [Dm, Dm, Bb, C][i % 4]; play('drum', 38, 0, 0.55); play('drum', 38, beat * 3, 0.32); play('stone', 57, beat * 2, 0.24, 1, 0.4); play('horn', c[1], 0, 0.42, 4.2, -0.2); if (i % 2 === 0) play('str', c[0], 0, 0.45, 6); if (i % 8 > 3) this.voice(i % 4, s, beat, 0.6, 3.2, play, i % 4 === 3 ? -12 : 0); return beat * 5 + (i === 15 ? this.rest(10, 18) : 0); }
      case 'undercroft': // Every bell he ever silenced. One note, and a long wait for the next.
        play('muffled', THEME[this.tune++ % 4] - 12, 0, 0.8); return this.rest(17, 27);
      default: return 4;
    }
  }
  /** Four beats, on the low strings, out of the notes of the tune. It gains players as the fight flows, and leaves room above for the blades. */
  private fight(n: number, s: Scene, play: Play): number {
    const boss = s.place === 'boss', beat = 60 / (boss ? 112 : 126), e = beat / 2, i = n % 8, h = Math.max(boss ? 0.45 : 0.12, s.heat), c = [Dm, Dm, Bb, C, Dm, Gm, Bb, C][i], up = c[0] < 48 ? 12 : 0, root = c[0] + up;
    [0, 0, 12, 0, 7, 0, 12, 7].forEach((d, j) => { const m = root + d; if (j % 2 === 0 || h > 0.25) play('short', (m % 12 + 12) % 12 === 4 ? root : m, j * e, [0.62, 0.3, 0.42, 0.52, 0.4, 0.3, 0.5, 0.34][j] * (0.7 + h * 0.3), e, j % 2 ? 0.22 : -0.22); });
    play('bass', c[0] >= 48 ? c[0] - 12 : c[0], 0, 0.55, beat * 2.6); if (h > 0.3) play('bass', c[0] >= 48 ? c[0] - 12 : c[0], beat * 2.5, 0.36, beat * 1.4);
    play('drum', 38, 0, 0.7); play('drum', 38, beat * 2.5, 0.42 + h * 0.15); if (h > 0.3) { play('drum', 50, beat, 0.4); play('drum', 50, beat * 3, 0.46); } if (h > 0.55) for (const b of [0.5, 1.5, 2, 3.5]) play('tap', 62, b * beat, 0.4 + this.r() * 0.2, 0.1, 0.3); if (i === 7 && h > 0.4) for (let j = 0; j < 4; j++) play('drum', 50, beat * 3 + j * e * 0.5, 0.26 + j * 0.09);
    // The tune, one note to a bar, once the fight has found its feet.
    if (h > 0.45 && i < 4) { play('horn', THEME[i] - 12 + (i === 0 || i === 2 ? 12 : 0), 0, 0.42 + h * 0.2, beat * 4.1, -0.15); const j = [0, 1, 2, 3].filter(q => s.voices[q])[0]; if (h > 0.7 && j !== undefined) play(VOICE_PLAYER[j], THEME[i] + (j === 2 ? 12 : 0), 0.02, 0.36, beat * 4, 0.2); } if (h > 0.6 && i % 2 === 0) play('str', c[2], 0, 0.42, beat * 8);
    if (boss) { if (n % 4 === 0) play(s.hushed ? 'muffled' : 'low', s.hushed ? 50 : 38, 0, 0.75); if (i > 3) for (const m of [c[1], c[2]]) if (i % 2 === 0) play('choir', m, 0, 0.3 + h * 0.15, beat * 8, m === c[1] ? -0.3 : 0.3); } return beat * 4;
  }
}
