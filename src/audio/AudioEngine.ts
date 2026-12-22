import type { SettingsData } from '../core/Settings';
import type { Blow } from '../combat/formulas';
import type { Element, WeaponId } from '../data/dragon';
import { SETS, SOUNDS, type SetId } from './bank'; import './instruments'; import './nature';
import { Score, type Place, type Scene } from './Score';
import { BELL_NOTE, BLADE_NOTE, DEFLECT, LINK, midi, nearest, PEAL, plainBell, THEME } from './theme';
import { BELLS } from '../data/locations';
type P3 = { x: number; y: number; z: number };
export type Mood = 'none' | 'menu' | 'village' | 'explore' | 'night' | 'hush' | 'combat' | 'boss' | 'ending';
/** What the world is like around the listener, once a frame. */
export interface Surroundings {
  /** The listener, rather than the character's feet, is below the surface. */
  underwater?: boolean;
  forest: number; day: number; water: number; falls: number; rain: number; wind: number; blight: number; inside: boolean; fire: number; roof: number;
  zone: string; hours: number; /** Bells the player has rung. */ bells: string[]; /** Root, Stone, Water, Flame. */ voices: boolean[]; mend: number; /** How well the fight is flowing, 0 to 1. */ heat: number; /** The Hush still holds this place. */ hushed: boolean; /** Simulated seconds for each real one: warnings slow down with the world. */ pace: number; busy: boolean;
}
interface Voice { src: AudioBufferSourceNode; gain: GainNode; pri: number; rate: number; done: boolean }
interface Say { p?: P3 | null; /** Decibels on top of the sound's own level. */ db?: number; rate?: number; note?: number; at?: number; wet?: number; pan?: number; len?: number; bus?: 'sfx' | 'amb' | 'music'; /** Skips the first part, in seconds. */ from?: number; /** Distance at which it starts to fade, in metres. */ near?: number }
interface Tell { id: string; secs: number; wait: number; p: P3; voice: Voice | null }
export interface Hum { vol(v: number): void; move(p: P3): void; stop(): void }
/** The bells answering at dawn. Built and measured, but parked until the present work has landed. */
const DAWN = false;
const dB = (v: number) => Math.pow(10, v / 20), MOST = 40;
/** Names other systems use for several notes together: [sound, note, seconds later, decibels]. */
const PHRASES: Record<string, [string, number, number, number][]> = {
  buff: [['gust', 0, 0, 0], ['link', 62, 0, -3], ['link', 69, 0.09, -3]], quest: [['chime', 62, 0, -9], ['chime', 69, 0.16, -9]], questdone: THEME.map((m, i) => ['chime', m, i * 0.17, -7]), level: [['bell', 62, 0, -8], ['chime', 69, 0.12, -7], ['chime', 74, 0.24, -7], ['chime', 81, 0.36, -9]],
  // The Ninth Bell from below, as it sounds while it cannot ring: its low D, never its own note.
  ninth: [['toll', 38, 0, 2], ['bell', 50, 0.02, -2]], bellshrine: [['bell', 62, 0, 0]], execute: [['execute', 38, 0, 0], ['link', 62, 0.05, 0], ['link', 65, 0.05, 0], ['link', 69, 0.05, 0], ['link', 72, 0.05, 0]],
};
/** Notes for blows that follow one another from the same blade: the first is its own, the rest stay near and below. */
const AGAIN: Record<WeaponId, number[]> = { katana: [62, 74, 69, 62, 77], wakizashi: [69, 81, 74, 79], odachi: [50, 53, 57], tanto: [72, 84, 77] };
const TELL: Record<Blow, string> = { strike: 'tell_strike', thrust: 'tell_thrust', sweep: 'tell_sweep', heavy: 'tell_heavy', grab: 'tell_grab', magic: 'tell_magic' };
/** Every sound in the game is made in code: a worker writes each one once, and here they are only placed, tuned and mixed. There are no audio files. */
export class AudioEngine {
  ctx: AudioContext | null = null; private master!: GainNode; private bus!: Record<'music' | 'sfx' | 'amb', GainNode>; private echo!: Record<'music' | 'sfx' | 'amb', GainNode>; private duck!: GainNode; private veil!: BiquadFilterNode; private rooms!: { open: GainNode; stone: GainNode }; private verbs!: Record<string, ConvolverNode>; private verbOut!: GainNode;
  private worker: Worker | null = null; private bank = new Map<string, AudioBuffer[]>(); private sets = new Set<SetId>(); private waiting = new Map<string, { until: number; go: () => void }>();
  private live = new Set<Voice>(); private last: Record<string, number> = {}; private take: Record<string, number> = {}; private ear: P3 = { x: 0, y: 0, z: 0 };
  constructor(private s: () => SettingsData) {}
  // ---------- setting up
  /** Starts making the sounds, off the main thread and without needing a click. Called when loading is over. */
  warm(sets: SetId[] = ['ui', 'fight', 'score', 'vale']) {
    const more = SETS.filter(q => sets.includes(q) && !this.sets.has(q)); if (!more.length || typeof Worker === 'undefined') return; for (const q of more) this.sets.add(q);
    try { if (!this.worker) { this.worker = new Worker(new URL('./bank.worker.ts', import.meta.url), { type: 'module' }); this.worker.onmessage = (e: MessageEvent<{ name: string; sr: number; takes: Float32Array<ArrayBuffer>[] }>) => this.arrived(e.data); this.worker.onerror = e => { e.preventDefault(); console.warn('The sounds could not be made, so the game is silent.', e.message ?? ''); }; } this.worker.postMessage({ sets: more }); } catch (e) { console.warn('The sounds could not be made, so the game is silent.', e); }
  }
  private arrived({ name, sr, takes }: { name: string; sr: number; takes: Float32Array<ArrayBuffer>[] }) {
    const room = name.startsWith('room_'), make = (d: Float32Array<ArrayBuffer>[]) => { const b = new AudioBuffer({ length: d[0].length, sampleRate: sr, numberOfChannels: d.length }); d.forEach((x, i) => b.copyToChannel(x, i)); return b; }; this.bank.set(name, room ? [make(takes)] : takes.map(d => make([d]))); if (room) this.room(name);
    const w = this.waiting.get(name); if (w) { this.waiting.delete(name); if (performance.now() < w.until) w.go(); }
  }
  /** The echo of a place. The impulse is resampled once if the sound card runs at another rate. */
  private room(name: string) {
    const v = this.verbs?.[name], b = this.bank.get(name)?.[0], C = this.ctx; if (!v || !b || !C || v.buffer) return; if (b.sampleRate === C.sampleRate) { v.buffer = b; return; }
    const o = new OfflineAudioContext(2, Math.ceil(b.duration * C.sampleRate), C.sampleRate), n = o.createBufferSource(); n.buffer = b; n.connect(o.destination); n.start(); void o.startRendering().then(r => { v.buffer = r; });
  }
  /** Must be called from a user gesture. */
  start() { this.warm(); if (this.ctx) { void this.ctx.resume(); return; } this.build(new AudioContext()); this.master.gain.setTargetAtTime(this.s().volMaster, this.ctx!.currentTime, 0.4); setInterval(() => this.tick(), 90); }
  /** Lays the desk: three groups, their echoes, a gentle press and a ceiling. The master volume comes last, so it can never cause clipping. */
  build(C: AudioContext) {
    this.ctx = C; const g = (to: AudioNode, v = 1) => { const n = C.createGain(); n.gain.value = v; n.connect(to); return n; }; this.master = g(C.destination, 0);
    const top = C.createWaveShaper(), N = 4097, c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = ((i / (N - 1)) * 2 - 1) * 4, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37)); } top.curve = c; top.connect(this.master); const pre = g(top, 0.25);
    const press = C.createDynamicsCompressor(); press.threshold.value = -16; press.knee.value = 14; press.ratio.value = 2.5; press.attack.value = 0.008; press.release.value = 0.18; press.connect(g(pre, 0.62)); this.veil = C.createBiquadFilter(); this.veil.type = 'lowpass'; this.veil.frequency.value = 20000; this.veil.Q.value = 0.4; const low = C.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 130; low.gain.value = -3.5; this.veil.connect(low); low.connect(g(press, 3.2));
    const s = this.s(); this.verbOut = g(this.veil, 0.9); this.verbs = {}; const room = (name: string) => { const v = C.createConvolver(); v.connect(this.verbOut); this.verbs[name] = v; this.room(name); return g(v, 0); }; this.rooms = { open: room('room_open'), stone: room('room_stone') }; this.rooms.open.gain.value = 0.7; const send = g(this.rooms.open); send.connect(this.rooms.stone);
    this.duck = g(this.veil); this.bus = { music: g(this.duck, s.volMusic), sfx: g(this.veil, s.volSfx), amb: g(this.veil, s.volAmbient) }; this.echo = { music: g(send, s.volMusic), sfx: g(send, s.volSfx), amb: g(send, s.volAmbient) }; this.desk = this.newDesk();
  }
  volumes() { if (!this.ctx) return; const s = this.s(), t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.volMaster, t, 0.05); for (const [k, v] of [['music', s.volMusic], ['sfx', s.volSfx], ['amb', s.volAmbient]] as const) { this.bus[k].gain.setTargetAtTime(v, t, 0.05); this.echo[k].gain.setTargetAtTime(v, t, 0.05); } }
  /** Running for real, or being rendered to a file by a test. */
  private get on() { const C = this.ctx; return !!C && (C.state === 'running' || typeof (C as unknown as OfflineAudioContext).startRendering === 'function'); }
  /** For tests and the developer display. */
  get stats() { return { voices: this.live.size, ready: this.bank.size, beds: Object.keys(this.beds).length, tells: this.tells.size, place: this.place, heat: this.around?.heat ?? 0 }; }
  // ---------- one sound
  /** Plays a sound from the bank. Lesser sounds give way when many are playing. */
  private say(name: string, o: Say = {}, late = true): Voice | null {
    const C = this.ctx, S = SOUNDS[name]; if (!C || !S || C.state === 'closed') return null; const now = C.currentTime, pri = S.pri ?? 1, music = o.bus === 'music'; if (!music) { if (S.gap && !o.at && now - (this.last[name] ?? -9) < S.gap) return null; if (this.fx >= (pri === 2 ? MOST : pri ? 26 : 14)) return null; }
    const L = this.bank.get(name); if (!L) { if (late && !music) { this.warm([S.set]); this.waiting.set(name, { until: performance.now() + 250, go: () => this.say(name, o, false) }); this.worker?.postMessage({ first: name }); } return null; } if (!o.at) this.last[name] = now;
    const p = o.p, far = p ? Math.hypot(p.x - this.ear.x, p.y - this.ear.y, p.z - this.ear.z) : 0; if (far > 75 && !o.near) return null; const i = (this.take[name] = ((this.take[name] ?? 0) + 1 + (L.length > 2 ? (Math.random() * (L.length - 1)) | 0 : 0)) % L.length), t = now + (o.at ?? 0);
    const src = C.createBufferSource(), gain = C.createGain(), rate = (o.rate ?? 1) * (o.note !== undefined && S.note !== undefined ? Math.pow(2, (o.note - S.note) / 12) : S.note === undefined && !o.rate ? 0.95 + Math.random() * 0.1 : 1), bus = o.bus ?? 'sfx', v = dB(S.lv + (o.db ?? 0)); src.buffer = L[i]; src.playbackRate.value = rate; if (S.loop !== undefined) src.loop = true; gain.gain.value = v; src.connect(gain); let tail: AudioNode = gain;
    if (p) { const n = C.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = o.near ?? 6; n.rolloffFactor = o.near ? 1 : pri === 2 ? 0.7 : 1.2; n.maxDistance = 1000; n.positionX.value = p.x; n.positionY.value = p.y + 1; n.positionZ.value = p.z; gain.connect(n); tail = n; } else if (o.pan) { const n = C.createStereoPanner(); n.pan.value = o.pan; gain.connect(n); tail = n; }
    const dry = music ? this.desk : this.bus[bus]; tail.connect(dry); const w = o.wet ?? S.wet ?? 0; let send: GainNode | null = null; if (w > 0.02) { send = C.createGain(); send.gain.value = w; tail.connect(send); send.connect(music ? this.deskEcho : this.echo[bus]); }
    const voice: Voice = { src, gain, pri: music ? -1 : pri, rate, done: false }; this.live.add(voice); if (!music) this.fx++; src.onended = () => { if (voice.done) return; voice.done = true; this.live.delete(voice); if (!music) this.fx--; src.disconnect(); gain.disconnect(); tail.disconnect(); send?.disconnect(); };
    src.start(t, o.from ?? 0); if (o.len !== undefined) { gain.gain.setValueAtTime(v, t + o.len); gain.gain.setTargetAtTime(0, t + o.len, 0.16); src.stop(t + o.len + 1); } return voice;
  }
  private fx = 0;
  private fade(v: Voice | null, t = 0.03) { if (!v || v.done || !this.ctx) return; const now = this.ctx.currentTime; v.gain.gain.cancelScheduledValues(now); v.gain.gain.setTargetAtTime(0, now, t); v.src.stop(now + t * 6); }
  /** Lowers the music for a moment, so that what matters is heard. */
  private hush(db: number, hold: number, back: number) { const C = this.ctx; if (!C) return; const t = C.currentTime, a = this.duck.gain; if (t < this.ducked.until && db >= this.ducked.db) return; this.ducked = { until: t + hold, db }; a.cancelScheduledValues(t); a.setTargetAtTime(dB(db), t, 0.015); a.setTargetAtTime(1, t + hold, back); }
  private ducked = { until: 0, db: 0 };
  /** Any sound by name. `chime:294`, `handbell:523` and `sour:440` take a pitch in hertz. */
  play(n: string, p?: P3 | null, pitch = 1) {
    if (!this.ctx) return; const near = (m: number) => (pitch === 1 ? m : nearest(midi(m) * pitch)); const c = n.indexOf(':'); if (c > 0) { this.say(n.slice(0, c), { p, note: nearest(+n.slice(c + 1)) }); return; } if (n === 'parry') { this.parry(p); return; } if (n === 'break') this.hush(-26, 0.42, 0.45); if (n === 'execute') this.hush(-18, 0.55, 0.5);
    const L = PHRASES[n]; if (L) { const now = this.ctx.currentTime; if (now - (this.last[n] ?? -9) < 0.1) return; this.last[n] = now; for (const [s, m, at, db] of L) this.say(s, { p, at, db, note: m ? near(m) : undefined }); return; }
    if (!SOUNDS[n]) { if (n.startsWith('chime')) this.say('chime', { p, note: THEME[+n[5]] }); else if (import.meta.env.DEV) console.warn('no sound', n); return; } const m = SOUNDS[n].note; this.say(n, m !== undefined ? { p, note: near(m) } : { p, rate: pitch === 1 ? undefined : pitch });
  }
  /** A bell on the note of the game nearest to `f`. */
  bell(f: number, v: number, _t: number, p?: P3 | null) { this.toll(nearest(f), p, 20 * Math.log10(Math.max(0.05, v))); }
  private toll(m: number, p?: P3 | null, db = 0, more: Say = {}) { return this.say(plainBell(m) ? 'bell_plain' : 'bell', { p, note: m, db, ...more }); }
  /** One of the bells that stand in the Vale, on its own note. */
  shrine(id: string, p?: P3 | null) { this.toll(BELL_NOTE[id] ?? 62, p, 2); this.score.enter(this.place, 'combat'); this.calm(7); }
  /** The sword joins in with the village bell, a moment late. */
  sheath(p?: P3 | null) { this.say('sheath', { p, at: 1.6 }); }
  step(surface: string, p: P3, speed: number) { this.say(SOUNDS['step_' + surface] ? 'step_' + surface : 'step_dirt', { p, db: Math.min(5, speed * 0.7) - 2 }); }
  // ---------- the fight
  private chain = { blade: null as WeaponId | null, n: 0, t: -9, tune: 0 }; private deflects = { n: 0, t: -9 };
  /** A blade through the air. */
  air(w: WeaponId, p: P3) { this.say('air_' + w, { p }); }
  /** A blow by the player went home. Each blade has its note, and a blade just drawn rings it in full; after that it varies and stays under the blow itself. */
  blade(w: WeaponId, p: P3, o: { heavy?: boolean; crit?: boolean; dull?: boolean } = {}) {
    const C = this.ctx; if (!C) return; const c = this.chain, t = C.currentTime, since = t - c.t; if (since < 0.045) return; if (since > 3.5) { c.blade = null; c.tune = 0; } const fresh = c.blade !== w; c.t = t; if (fresh) { c.n = 0; c.tune = this.follows(c.blade, w) ? c.tune + 1 : w === 'katana' ? 1 : 0; c.blade = w; } else c.n++;
    const L = AGAIN[w], note = fresh ? BLADE_NOTE[w] : L[(c.n - 1) % L.length], db = (fresh ? 3 : -4 - Math.min(4, Math.max(0, 0.42 - since) * 12)) + (o.heavy ? 2 : 0) - (o.dull ? 9 : 0); this.say('ring_' + w, { p, note, db }); if (fresh && c.tune === 4) { c.tune = 0; this.say('low_38', { p, at: 0.09, db: 5 }); this.say('link', { p, at: 0.09, note: 62, db: 0 }); this.say('link', { p, at: 0.12, note: 69, db: -1 }); }
  }
  /** Was that the next blade in the order that plays the tune? */
  private follows(a: WeaponId | null, b: WeaponId) { return (a === 'katana' && b === 'wakizashi') || (a === 'wakizashi' && b === 'odachi') || (a === 'odachi' && b === 'tanto'); }
  draw(w: WeaponId, p: P3) { this.say('draw_' + w, { p }); }
  /** Arts linked to one another stack the chord, one note each. */
  link(n: number, p: P3) { LINK[Math.min(LINK.length - 1, n)].forEach((m, i) => this.say('link', { p, note: m, at: i * 0.028, db: n ? i * 0.6 : -4 })); }
  /** An element settles into the blade. */
  chant(el: Element, p: P3) { this.play({ fire: 'fire', ice: 'frost', wind: 'buff', thunder: 'zap', golden: 'gold' }[el], p); }
  private parry(p?: P3 | null) { const C = this.ctx!, d = this.deflects, t = C.currentTime; if (t - d.t < 0.05) return; d.n = t - d.t < 4 ? Math.min(DEFLECT.length - 1, d.n + 1) : 0; d.t = t; this.say('parry', { p, note: DEFLECT[d.n] }); this.hush(-7, 0.12, 0.25); }
  private tells = new Map<object, Tell>();
  /** Warns of a blow that lands in `secs`. Each kind of blow has its own sound, which swells and stops just before it. */
  tell(e: P3 & object, blow: Blow | 'snarl', secs: number) { if (!this.ctx) return; this.quiet(e, 0.02); const id = blow === 'snarl' ? 'tell_snarl' : TELL[blow], full = SOUNDS[id].t, room = Math.max(0.1, secs - 0.05), rate = Math.max(0.75, Math.min(1.5, full / room)), T: Tell = { id, secs: room, wait: Math.max(0, room - full / rate), p: e, voice: null }; this.tells.set(e, T); if (!T.wait) this.begin(T, rate); }
  private begin(T: Tell, rate: number) { const full = SOUNDS[T.id].t, crowd = [...this.tells.values()].filter(q => q.voice && !q.voice.done && q !== T).length; T.voice = this.say(T.id, { p: T.p, rate, from: Math.max(0, full - T.secs * rate), db: 3 - 1.5 * crowd }); this.hush(-5, Math.min(0.8, T.secs), 0.3); }
  /** The blow will not come after all. */
  quiet(e: object, t = 0.04) { const T = this.tells.get(e); if (!T) return; this.tells.delete(e); this.fade(T.voice, t); }
  private warnings(dt: number, pace: number) {
    for (const [e, T] of this.tells) { T.secs -= dt * pace; if (T.voice) { if (!T.voice.done) T.voice.src.playbackRate.value = T.voice.rate * Math.max(0.05, Math.min(1.5, pace)); if (T.secs <= 0 || T.voice.done) this.tells.delete(e); } else if ((T.wait -= dt * pace) <= 0) this.begin(T, 0.75); if (T.secs < -1) this.tells.delete(e); }
  }
  // ---------- held notes, for puzzles
  private hums = new Set<{ v: Voice | null; stop: () => void }>(); private carried = 0; private deadAir = 0;
  /** A steady note that stays until stopped. */
  hum(f: number, p?: P3 | null): Hum {
    const C = this.ctx, none: Hum = { vol() {}, move() {}, stop() {} }; if (!C || this.hums.size >= 6) return none; const S = SOUNDS.hum, L = this.bank.get('hum')?.[0]; if (!L) { this.warm(); return none; } const src = C.createBufferSource(), g = C.createGain(), n = C.createPanner(), w = C.createGain(); src.buffer = L; src.loop = true; src.playbackRate.value = Math.pow(2, (nearest(f) - S.note!) / 12); g.gain.value = 0; n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = 4; n.rolloffFactor = 1.6; if (p) { n.positionX.value = p.x; n.positionY.value = p.y + 1; n.positionZ.value = p.z; } else { n.rolloffFactor = 0; }
    w.gain.value = 0.35; src.connect(g); g.connect(n); n.connect(this.bus.sfx); n.connect(w); w.connect(this.echo.sfx); src.start(0, Math.random() * 3); const self = { v: null, stop: () => { if (!this.hums.delete(self)) return; g.gain.setTargetAtTime(0, C.currentTime, 0.12); src.stop(C.currentTime + 0.8); src.onended = () => { src.disconnect(); g.disconnect(); n.disconnect(); w.disconnect(); }; } }; this.hums.add(self); let was = -1;
    return { vol: v => { if (Math.abs(v - was) < 0.01) return; was = v; g.gain.setTargetAtTime(dB(S.lv) * Math.max(0, Math.min(1, v)), C.currentTime, 0.08); }, move: q => { const t = C.currentTime; n.positionX.setTargetAtTime(q.x, t, 0.03); n.positionY.setTargetAtTime(q.y + 1, t, 0.03); n.positionZ.setTargetAtTime(q.z, t, 0.03); }, stop: self.stop };
  }
  stopHums() { for (const h of [...this.hums]) h.stop(); this.carried = this.deadAir = 0; }
  /** 0 to 1: the music makes way for a note that is being carried. */
  carry(k: number) { this.carried = Math.max(0, Math.min(1, k)); }
  /** 0 to 1: air in which nothing rings. */
  dead(k: number) { this.deadAir = Math.max(0, Math.min(1, k)); }
  // ---------- music
  private score = new Score(); private place: Place = 'belfry'; private at = 0; private mode: Mood = 'none'; private desk!: GainNode; private deskEcho!: GainNode; private around: Surroundings | null = null;
  private newDesk(fight = false) { const C = this.ctx!, d = C.createGain(), w = C.createGain(); d.gain.value = w.gain.value = fight ? 1.6 : 2.9; d.connect(this.bus.music); w.connect(this.echo.music); this.deskEcho = w; return d; }
  mood(m: Mood) { this.mode = m; }
  /** Leaves the place to itself for a while. */
  private calm(t: number) { if (this.ctx) this.at = Math.max(this.at, this.ctx.currentTime + t); }
  private where(): Place | null {
    const m = this.mode, a = this.around; if (m === 'none') return null; if (m === 'menu' || m === 'combat' || m === 'boss' || m === 'ending') return m; if (a && a.zone !== 'vale') return a.zone as Place; if (m === 'hush') return 'keep'; if (m === 'village') return 'village'; if (m === 'night') return 'night'; if (!a) return 'open';
    const w = this.place === 'lake' ? 0.45 : 0.7, f = this.place === 'forest' ? 0.35 : 0.6; return a.water > w ? 'lake' : a.forest > f ? 'forest' : 'open';
  }
  private page: [number, string, number, number, number | undefined, number | undefined][] = [];
  private asked: Place | null = null; private since = 0;
  /** Writes the music a little ahead of itself. */
  tick() {
    const C = this.ctx; if (!C || !this.on) return; const now = C.currentTime, want = this.where(), sharp = (p: Place) => p === 'combat' || p === 'boss'; if (!want) return;
    if (want !== this.place) { if (this.asked !== want) { this.asked = want; this.since = now; } if (this.bank.has('low_38') && (sharp(want) || sharp(this.place) || want === 'ending' || now - this.since > (this.place === 'menu' ? 0.2 : 4))) { const from = this.place, d = this.desk, w = this.deskEcho, k = sharp(want) ? 0.18 : sharp(from) ? 1.1 : 1.8; for (const n of [d, w]) n.gain.setTargetAtTime(0, now, k); setTimeout(() => { d.disconnect(); w.disconnect(); }, k * 7000); this.desk = this.newDesk(sharp(want)); this.page.length = 0; this.place = want; this.at = now + this.score.enter(want, from); } } else this.asked = null;
    if (!this.bank.has('low_38')) return; if (this.at < now - 0.5) this.at = now + 0.05; const a = this.around, scene: Scene = { place: this.place, voices: a?.voices ?? [false, false, false, false], heat: a?.heat ?? 0, mend: a?.mend ?? 0, hushed: a?.hushed ?? false };
    while (this.at < now + 0.4 && this.place !== 'belfry') { const t0 = this.at; this.at += this.score.next(scene, (who, note, t, v, len, pan) => void this.page.push([t0 + t, who, note, v, len, pan])); }
    // A bar is written at once but its notes are handed over a few at a time, so that no frame carries a whole bar.
    this.page = this.page.filter(([t, who, note, v, len, pan]) => { if (t > now + 0.35) return true; this.note(who, note, Math.max(0.005, t - now), v, len, pan); return false; });
  }
  private players = new Map<string, [string, number][]>();
  /** A note in the music, on the recording nearest to it. */
  private note(who: string, m: number, at: number, v: number, len?: number, pan?: number) {
    let L = this.players.get(who); if (!L) { L = Object.keys(SOUNDS).filter(k => k.startsWith(who + '_') && SOUNDS[k].set === 'score').map(k => [k, SOUNDS[k].note!]); if (!L.length) L = [[who, SOUNDS[who]?.note ?? 62]]; this.players.set(who, L); } let [name] = L.reduce((b, q) => (Math.abs(q[1] - m) < Math.abs(b[1] - m) ? q : b)); if (who === 'bell' && plainBell(m)) name = 'bell_plain';
    this.say(name, { bus: 'music', note: m, at, db: 20 * Math.log10(Math.max(0.03, v)) - (who === 'bell' || who === 'muffled' ? 8 : 0), len: len !== undefined && len < SOUNDS[name].t - 0.2 ? len : undefined, pan });
  }
  // ---------- the place itself
  private beds: Record<string, { gain: GainNode; srcs: AudioBufferSourceNode[]; quiet: number; was: number }> = {}; private lifeT = 3; private hourWas = -1; private zoneWas = ''; private bedT = 0;
  /** A sound that lies under a place. It exists only while it can be heard. */
  private bed(name: string, v: number, now: number) {
    let b = this.beds[name]; const C = this.ctx!; if (!b) { if (v < 0.01) return; const L = this.bank.get(name)?.[0]; if (!L) return; const g = C.createGain(); g.gain.value = 0; g.connect(this.bus.amb); const srcs = [-0.7, 0.7].map((p, i) => { const s = C.createBufferSource(), n = C.createStereoPanner(); s.buffer = L; s.loop = true; s.playbackRate.value = i ? 1 : 0.97; n.pan.value = p; s.connect(n); n.connect(g); s.start(0, Math.random() * L.duration); return s; }); b = this.beds[name] = { gain: g, srcs, quiet: 0, was: -1 }; }
    if (v < 0.01) { if (!b.quiet) { b.quiet = now; b.gain.gain.setTargetAtTime(0, now, 0.6); b.was = 0; } else if (now - b.quiet > 5) { for (const s of b.srcs) s.stop(); b.gain.disconnect(); delete this.beds[name]; } return; } b.quiet = 0; if (Math.abs(v - b.was) > 0.015) { b.was = v; b.gain.gain.setTargetAtTime(v * dB(SOUNDS[name].lv), now, 0.6); }
  }
  /** One small sound from somewhere near, and then a wait. */
  private life(o: Surroundings) {
    const r = Math.random, a = r() * 6.283, at = (d: number, y = 3) => ({ x: this.ear.x + Math.cos(a) * d, y: this.ear.y + y, z: this.ear.z + Math.sin(a) * d }), one = (n: string, d: number, y?: number, db = 0) => void this.say(n, { p: at(d, y), bus: 'amb', db, near: 14 }, false);
    if (o.busy) return 4; switch (this.place) { case 'mine': if (r() < 0.5) { const n = 2 + (r() * 3 | 0), p = at(34, 0); for (let i = 0; i < n; i++) this.say('pick', { p, bus: 'amb', at: i * 0.93, near: 14 }, false); } else one(r() < 0.6 ? 'drip' : 'stones', 12); return 4 + r() * 7; case 'rootvault': one(r() < 0.55 ? 'creak' : 'drip', 10); return 4 + r() * 7; case 'choir': one('drip', 9, 2); return 1.6 + r() * 4; case 'foundry': one(r() < 0.5 ? 'creak' : 'stones', 16); return 7 + r() * 9; case 'undercroft': one('drip', 14, 2, -4); return 11 + r() * 14; }
    if (o.inside || o.blight > 0.45) { if (r() < 0.4 && !o.inside) one('crow', 30, 10); return 9 + r() * 12; } if (o.rain > 0.3) return 5; if (o.water > 0.6 && r() < 0.4) { one(o.day < 0.45 && r() < 0.6 ? 'diver' : 'fish', o.day < 0.45 ? 40 : 14, 0); return 6 + r() * 10; }
    if (o.day < 0.35) { if (r() < 0.5) one('owl', 30, 7); return 11 + r() * 16; } if (this.mode === 'village' && r() < 0.35) { one(r() < 0.6 ? 'sheep' : 'hammer', 34, 1); return 6 + r() * 8; } // The birds come back with the voices.
    one('bird', 14 + r() * 14, 6, o.forest * 3); return (2.2 + r() * 7) * (2.2 - 1.4 * o.mend) * (o.forest > 0.5 ? 0.7 : 1);
  }
  /** Dawn: every bell the player has woken answers from where it stands. The ones still silent leave their gap. */
  private peal(bells: string[]) { if (!DAWN) return; const n = PEAL.filter(([id]) => bells.includes(id)).length; if (!n) return; PEAL.forEach(([id, m], i) => { const b = BELLS.find(q => q.id === id); if (b && bells.includes(id)) this.toll(m, { x: b.x, y: 20, z: b.z }, 1, { bus: 'amb', at: 0.6 + i * 1.9, near: 70, wet: 0.8 }); }); this.calm(0.6 + 8 * 1.9 + 5); }
  /** Places the listener and keeps the air of the place around them. */
  update(dt: number, cam: { position: P3 }, fwd: P3, o: Surroundings) {
    const C = this.ctx; this.around = o; if (!C || !this.on) return; const t = C.currentTime, L = C.listener, c = cam.position, e = this.ear; if (Math.abs(c.x - e.x) + Math.abs(c.y - e.y) + Math.abs(c.z - e.z) > 0.02) { e.x = c.x; e.y = c.y; e.z = c.z; if (L.positionX) { L.positionX.value = c.x; L.positionY.value = c.y; L.positionZ.value = c.z; } else L.setPosition(c.x, c.y, c.z); } if (L.forwardX) { L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; } else L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); this.warnings(dt, o.pace);
    if ((this.lifeT -= dt) <= 0) this.lifeT = this.life(o); const h = o.hours; if (this.hourWas >= 0 && o.zone === 'vale' && !o.busy && ((this.hourWas < 6 && h >= 6 && h < 8) || (h >= 6.9 && h < 7.2 && Math.abs(h - this.hourWas) > 0.5 && this.zoneWas === 'vale'))) this.peal(o.bells); this.hourWas = h;
    if ((this.bedT -= dt) > 0) return; this.bedT = 0.15; if (o.zone !== this.zoneWas) { this.zoneWas = o.zone; this.stopHums(); this.tells.clear(); if (o.zone !== 'vale') this.warm(['under']); } const open = o.inside ? 0 : 1, z = o.zone, dead = 1 - this.deadAir;
    for (const [n, v] of [['wind', open * Math.min(1.6, 0.35 + o.wind * 0.6) + (z === 'belfry' ? 0.6 : 0)], ['leaves', open * o.forest * Math.min(1.4, 0.35 + o.wind * 0.6)], ['lake', open * o.water], ['falls', open * o.falls * 1.3], ['rain', open * o.rain * (1 - o.roof * 0.75)], ['roof', open * o.rain * o.roof], ['hearth', o.fire], ['crickets', open * (1 - o.day) * (1 - o.rain) * (1 - o.blight)], ['cave', o.inside && z !== 'belfry' ? 0.9 : 0], ['hush', o.hushed || z === 'undercroft' ? (z === 'vale' ? 0.7 * Math.max(0, o.blight - 0.3) : o.hushed ? 0.9 : 0) : 0], ['forge', z === 'foundry' ? 1 : 0], ['drowned', z === 'choir' ? 1 : 0]] as [string, number][]) this.bed(n, v * dead * (o.busy ? 0.55 : 1), t);
    // Nothing rings in the Undercroft while the Hush holds it.
    const mute = z === 'undercroft' && o.hushed ? 0.12 : 1; this.rooms.open.gain.setTargetAtTime(o.inside ? 0 : 0.7, t, 0.4); this.rooms.stone.gain.setTargetAtTime((o.inside ? 0.85 : 0) * mute, t, 0.4); this.verbOut.gain.setTargetAtTime(0.9 * dead * dead, t, 0.15); // Reuse the existing low-pass filter. Preserve warning attacks in combat.
    const clear = o.underwater ? (o.busy ? 4800 : 1700) : 20000;
    this.veil.frequency.setTargetAtTime(Math.min(clear, 20000 * Math.pow(0.03, this.deadAir)), t, 0.2); if (t > this.ducked.until) this.duck.gain.setTargetAtTime(1 - 0.86 * this.carried, t, 0.4);
  }
}
