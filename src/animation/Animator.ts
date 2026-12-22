import * as THREE from 'three';
import { CLIPS } from '../data/blades';
import { POSED, poseClips } from './Poses';

type LayerId = 'lower' | 'upper';
/** What the shield clips turn into for someone who guards with a blade. */
const BARE: Record<string, string> = { Blocking: 'Guard', Block: 'Guard', Block_Hit: 'Guard_Hit', Block_Attack: 'Guard_Parry' };
const REST = { upperlegl: new THREE.Quaternion(1, 0, 0, 0), upperlegr: new THREE.Quaternion(1, 0, 0, 0) };
interface Over { act: THREE.AnimationAction; w: number; target: number; fadeIn: number; fadeOut: number; once: boolean; hold: boolean; name: string; src: string; dur: number; clock?: () => number; last: number; /** Hip facing the clip was authored on, set for upper-body-only plays. */ ref?: THREE.Quaternion }
interface Layer { loco: Map<string, { act: THREE.AnimationAction; w: number; t: number }>; over: Over[] }
export interface PlayOpt { dur?: number; fade?: number; out?: number; loop?: boolean; hold?: boolean; upper?: boolean; from?: number; /** Clip time in seconds, read every frame instead of advancing by itself. Hit-stop and slow effects are then up to the caller. */ clock?: () => number }
/** Metres of ground each gait covers in one cycle with its feet still, at scale 1. */
const STRIDE: Record<string, number> = { Walking_A: 1.12, Walking_B: 1.05, Walking_C: 1.02, Walking_D_Skeletons: 1.05, Walking_Backwards: 1.12, Running_A: 2.85, Running_B: 2.1, Running_Back: 2.85, Running_Strafe_Left: 2.5, Running_Strafe_Right: 2.5 };
/** Cycles per second that keep a mix of gaits from skating at `v` metres per second. */
export function cadence(w: Record<string, number>, v: number, scale = 1) { let s = 0, n = 0; for (const k in w) if (STRIDE[k]) { s += STRIDE[k] * w[k]; n += w[k]; } return n ? Math.min(2.8, (v * n) / (s * scale)) : 0; }
/** Villagers' own stances and talking hands, the dead's old habits, Alaric's bearing and blade fidgets. Written, and parked until the five landings in docs/INTEGRATION.md are done. */
export const MANNERISMS = false;
/** Standing about, in all its forms. */
const STILL = /Idle|^Rest_|^Habit_/;
const LOWER = /^(root|hips|upperleg|lowerleg|foot|toes|control|IK)/, smooth = (w: number) => w * w * (3 - 2 * w), cache = new Map<string, Record<LayerId, THREE.AnimationClip>>();
/** The aiming clips raise the weapon and then hold it. Looping that would drop the arms every cycle, so keep only the hold. */
function steady(c: THREE.AnimationClip) {
  const a = c.duration * 0.45, n = 8, len = c.duration * 0.3, times = Array.from({ length: n + 1 }, (_, i) => (i / n) * len);
  return new THREE.AnimationClip(c.name, len, c.tracks.map(t => { const size = t.getValueSize(), I = size === 4 ? new THREE.QuaternionLinearInterpolant(t.times, t.values, 4) : new THREE.LinearInterpolant(t.times, t.values, size), v: number[] = []; for (let i = 0; i <= n; i++) v.push(...Array.from(I.evaluate(a + times[i % n]) as ArrayLike<number>)); return new (t.constructor as typeof THREE.KeyframeTrack)(t.name, times, v); }));
}
const lerpFor = (t: THREE.KeyframeTrack) => t.getValueSize() === 4 ? new THREE.QuaternionLinearInterpolant(t.times, t.values, 4) : new THREE.LinearInterpolant(t.times, t.values, t.getValueSize());
/** Names forgeClips adds to the ones in the built file. */
export const MADE_CLIPS = ['2H_Melee_Attack_Jump_Chop', 'Guard', 'Guard_Hit', 'Guard_Parry', ...POSED];
/** Clips assembled from the packs' own: a two-handed leaping chop, and dodges that stay in place because the body is moved by the game. */
export function forgeClips(clips: Map<string, THREE.AnimationClip>, rig: THREE.Object3D) {
  const jump = clips.get('1H_Melee_Attack_Jump_Chop'), chop = clips.get('2H_Melee_Attack_Chop'); if (!jump || !chop || clips.has('2H_Melee_Attack_Jump_Chop')) return;
  // Arms and legs each keep their own strike; the arms are re-timed so both land together.
  const N = 40, L = jump.duration, key: [number, number][] = [[0, 0], [0.5, 0.41], [0.6, 0.55], [1, 1]], map = (u: number) => { let i = 0; while (i < key.length - 2 && u > key[i + 1][0]) i++; const [a, b] = [key[i], key[i + 1]]; return b[1] * ((u - a[0]) / (b[0] - a[0])) + a[1] * ((b[0] - u) / (b[0] - a[0])); }, times = Array.from({ length: N + 1 }, (_, i) => (i / N) * L);
  clips.set('2H_Melee_Attack_Jump_Chop', new THREE.AnimationClip('2H_Melee_Attack_Jump_Chop', L, [...jump.tracks.filter(t => LOWER.test(t.name)), ...chop.tracks.filter(t => !LOWER.test(t.name)).map(t => { const I = lerpFor(t), v: number[] = []; for (const q of times) v.push(...Array.from(I.evaluate(map(q / L) * chop.duration) as ArrayLike<number>)); return new (t.constructor as typeof THREE.KeyframeTrack)(t.name, times, v); })]));
  // Guarding with a sword: the arms come from the two-handed stance, the shock through the body from the shield clips.
  const stance = clips.get('2H_Melee_Idle')!, arms = stance.tracks.filter(t => !/^(spine|chest|head)\./.test(t.name)); clips.set('Guard', new THREE.AnimationClip('Guard', stance.duration, stance.tracks.slice())); for (const [n, from] of [['Guard_Hit', 'Block_Hit'], ['Guard_Parry', 'Block_Attack']]) { const c = clips.get(from)!; clips.set(n, new THREE.AnimationClip(n, c.duration, [...arms, ...c.tracks.filter(t => /^(spine|chest|head)\./.test(t.name))])); }
  for (const n of ['Forward', 'Backward', 'Left', 'Right']) { const c = clips.get('Dodge_' + n); if (c) clips.set(c.name, new THREE.AnimationClip(c.name, c.duration, c.tracks.map(t => { if (!/^(root|hips)\.position$/.test(t.name)) return t; const v = t.values.slice(); for (let i = 3; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; } return new THREE.VectorKeyframeTrack(t.name, Array.from(t.times), Array.from(v)); }))); }
  poseClips(rig, clips);
}
/** Splits clips at the waist so a character can block, aim or cast while its legs keep walking. */
export class Animator {
  readonly mixer: THREE.AnimationMixer; private layers: Record<LayerId, Layer> = { lower: { loco: new Map(), over: [] }, upper: { loco: new Map(), over: [] } }; private phase = 0; timeScale = 1; stop = 0; private idle = 'Idle'; private pins: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  constructor(root: THREE.Object3D, private clips: Map<string, THREE.AnimationClip>) { this.mixer = new THREE.AnimationMixer(root); root.userData.anim = this; for (const n of ['hips', 'chest', 'spine', 'head', 'upperlegl', 'upperlegr', 'lowerlegl', 'lowerlegr', 'footl', 'footr', 'upperarml', 'lowerarml', 'wristl', 'wristr']) { const o = root.getObjectByName(n); if (o) this.pins.push({ o, p: o.position.clone(), q: o.quaternion.clone() }); } this.loco({ Idle: 1 }, 0); }
  private split(name: string) { let c = cache.get(name); if (!c) { let s = this.clips.get(name); if (!s) throw new Error('No clip ' + name); if (/_Ranged_Aiming$/.test(name)) s = steady(s); const { duration, tracks } = s; const f = (l: boolean) => new THREE.AnimationClip(name + (l ? '_L' : '_U'), duration, tracks.filter(t => LOWER.test(t.name) === l)); cache.set(name, (c = { lower: f(true), upper: f(false) })); } return c; }
  /** Locomotion blend targets; phase is shared so feet stay in step across walk and run. */
  loco(w: Record<string, number>, cadence: number, idle = 'Idle') { this.cad = cadence; this.idle = idle; for (const id of ['lower', 'upper'] as const) { const L = this.layers[id].loco; L.forEach(e => (e.t = 0)); for (const n in w) { let e = L.get(n); if (!e) { const act = this.mixer.clipAction(this.split(n)[id]); act.time = STILL.test(n) ? this.offset * act.getClip().duration : 0; act.play(); act.setEffectiveWeight(0); L.set(n, (e = { act, w: 0, t: 0 })); } e.t = w[n]; } } }
  /** Where in its idle this one starts, so that a group does not breathe as one. */
  offset = 0; private cad = 0;
  private refs = new Map<string, THREE.Quaternion>();
  private hipRef(name: string) { let q = this.refs.get(name); if (!q) { q = new THREE.Quaternion(); const s = this.clips.get(name)!; for (const b of ['root', 'hips']) { const t = s.tracks.find(x => x.name === b + '.quaternion'); if (t) q.multiply(new THREE.Quaternion().fromArray(Array.from(new THREE.QuaternionLinearInterpolant(t.times, t.values, 4).evaluate(s.duration * 0.5) as ArrayLike<number>))); } this.refs.set(name, q); } return q; }
  /** Strafing and running turn the hips. While only the upper body plays an action, cancel that so shields and crossbows keep pointing forward. */
  private square() {
    let k = 0; const ref = new THREE.Quaternion(); for (const x of this.layers.upper.over) if (x.ref && x.w > 0) { k += x.w; ref.slerp(x.ref, x.w / k); } if (!k) return; const hips = this.pins[0]?.o, spine = this.pins[2]?.o; if (!hips || !spine) return;
    spine.quaternion.premultiply(new THREE.Quaternion().slerp(hips.parent!.quaternion.clone().multiply(hips.quaternion).invert().multiply(ref), Math.min(1, k)));
  }
  /** Set while the character holds a blade and no shield. */
  bare = false;
  play(name: string, o: PlayOpt = {}) {
    const src = (this.bare && BARE[name]) || name, len = this.clips.get(src)!.duration || 0.001, dur = o.dur ?? len;
    for (const id of (o.upper ? ['upper'] : ['lower', 'upper']) as LayerId[]) { const L = this.layers[id]; L.over.forEach(x => { if (x.target) { x.target = 0; x.fadeOut = o.fade ?? 0.1; } }); const clip = this.split(src)[id], act = this.mixer.clipAction(L.over.some(x => x.act.getClip() === clip) || L.loco.has(src) ? clip.clone() : clip); act.reset(); act.setLoop(o.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = true; act.timeScale = o.clock ? 0 : len / dur; act.time = Math.min((o.from ?? (o.upper && name === '2H_Ranged_Shoot' ? 0.25 : 0)) * len, clip.duration); act.play(); act.setEffectiveWeight(0); L.over.push({ act, w: 0, target: 1, fadeIn: o.fade ?? 0.1, fadeOut: o.clock ? Math.min(o.out ?? 0.18, dur * 0.25) : o.out ?? 0.18, once: !o.loop, hold: !!o.hold, name, dur, clock: o.clock, last: 0, src, ref: o.upper ? this.hipRef(src) : undefined }); }
  }
  /** Fades out overrides, optionally only one clip or only the upper body. */
  clear(name?: string, fade = 0.15, upperOnly = false) { for (const id of (upperOnly ? ['upper'] : ['lower', 'upper']) as LayerId[]) for (const x of this.layers[id].over) if (!name || x.name === name) { x.target = 0; x.fadeOut = fade; } }
  playing(name: string) { return this.layers.upper.over.some(x => x.name === name && x.target > 0); }
  update(dt: number) {
    if (this.stop > 0) { this.stop -= dt; dt *= 0.04; } dt *= this.timeScale; this.phase = (this.phase + dt * this.cad) % 1;
    for (const id of ['lower', 'upper'] as const) { const L = this.layers[id]; let sum = 0;
      for (let i = L.over.length - 1; i >= 0; i--) { const x = L.over[i], len = x.act.getClip().duration, pace = len / x.dur;
        // A clock may be reset once its action is over, so a clip never runs backwards while it fades.
        if (x.clock) x.act.time = x.last = Math.min(len, Math.max(x.last, x.clock()));
        if (x.once && !x.hold && x.target && x.act.time >= Math.max(len - x.fadeOut * pace, x.clock ? CLIPS[x.src]?.b ?? 0 : 0)) x.target = 0; x.w += Math.sign(x.target - x.w) * Math.min(Math.abs(x.target - x.w), dt / (x.target ? x.fadeIn : x.fadeOut)); if (x.w <= 0 && !x.target) { x.act.stop(); L.over.splice(i, 1); const cl = x.act.getClip(); if (!cache.get(x.src) || cache.get(x.src)![id] !== cl) this.mixer.uncacheClip(cl); continue; } sum += smooth(x.w); }
      const n = Math.max(1, sum); L.over.forEach(x => x.act.setEffectiveWeight(smooth(x.w) / n)); const rest = Math.max(0, 1 - sum); let ls = 0; L.loco.forEach(e => { e.w += (e.t - e.w) * Math.min(1, dt * 11); ls += e.w; }); L.loco.forEach((e, k) => { e.act.setEffectiveWeight(ls > 0 ? (e.w / ls) * rest : 0); if (k !== this.idle && !STILL.test(k)) e.act.time = this.phase * e.act.getClip().duration; }); }
    // The mixer skips bones whose animated value has not changed, so undo last frame's leg-lift and aim offsets or they pile up on held poses.
    for (const b of this.pins) { if (b.o.name === 'hips') b.o.position.copy(b.p); b.o.quaternion.copy(b.q); } this.mixer.update(dt); for (const b of this.pins) { b.p.copy(b.o.position); b.q.copy(b.o.quaternion); } this.square(); this.stretch();
  }
  /** How much of the legs an action has taken over, and how much of the rest is walking or running. */
  get acting() { let k = 0; for (const x of this.layers.lower.over) k += smooth(x.w); return Math.min(1, k); }
  get moving() { let on = 0, all = 0; this.layers.lower.loco.forEach((e, k) => { all += e.w; if (!STILL.test(k)) on += e.w; }); return all ? (on / all) * (1 - this.acting) : 0; }
  /** Share of the upper body given to action clips, or to locomotion clips, whose name matches. */
  share(test: RegExp, moving = false) { const L = this.layers.upper; let on = 0, all = 0, ls = 0; for (const x of L.over) { const w = smooth(x.w); all += w; if (!moving && test.test(x.name)) on += w; } if (!moving) return on / Math.max(1, all); L.loco.forEach((e, k) => { ls += e.w; if (test.test(k)) on += e.w; }); return ls > 0 ? (on / ls) * Math.max(0, 1 - all) : 0; }
  /** The packs' running strides are short for the speeds in this game. Longer ones mean less sliding at a believable cadence. */
  private stretch() { let run = 0, all = 0; this.layers.lower.loco.forEach((e, n) => { all += e.w; if (/^Running/.test(n)) run += e.w; }); const k = all ? (1 - this.acting) * Math.min(1, this.cad) * 0.4 * (run / all) : 0; if (k < 0.01) return; for (const p of this.pins) if (p.o.name.startsWith('upperleg')) p.o.quaternion.slerpQuaternions(REST[p.o.name as 'upperlegl'], p.q, 1 + k); }
}
