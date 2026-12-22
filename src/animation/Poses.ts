import * as THREE from 'three';
import { aimBone, reachLeg, turnBone } from './Ik';

type V3 = [number, number, number];
const SMOOTH = (u: number) => u * u * (3 - 2 * u);
/** Value of a list of [time, value...] keys at `t`, eased between them. */
export function keyed(keys: number[][], t: number): number[] { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1] ?? a, k = b[0] > a[0] ? SMOOTH(Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])))) : 0; return a.slice(1).map((v, j) => v + (b[j + 1] - v) * k); }
/** A bare copy of the packs' skeleton that poses can be set on and recorded from. Everything is in the body's own space: x to the left, y up, z ahead. */
export class Poser {
  private bones = new Map<string, THREE.Object3D>(); private top: THREE.Object3D; private e = new THREE.Euler(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private feet: Record<'l' | 'r', { p: THREE.Vector3; q: THREE.Quaternion }> = { l: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, r: { p: new THREE.Vector3(), q: new THREE.Quaternion() } };
  constructor(rig: THREE.Object3D, private clips: Map<string, THREE.AnimationClip>) { this.top = rig.clone(true); this.top.position.set(0, 0, 0); this.top.traverse(o => { if ((o as THREE.Bone).isBone) { this.bones.set(o.name, o); this.bind.push([o, o.position.clone(), o.quaternion.clone()]); } }); }
  private bind: [THREE.Object3D, THREE.Vector3, THREE.Quaternion][] = [];
  b(n: string) { return this.bones.get(n)!; }
  /** Starts from a moment of an existing clip, and remembers where that puts the feet. */
  from(clip: string, t: number, only?: RegExp) {
    /* Clips leave out bones they never move, and those would keep whatever the last pose did to them. */ if (!only) for (const [b, p, q] of this.bind) { b.position.copy(p); b.quaternion.copy(q); }
    for (const k of this.clips.get(clip)!.tracks) { const [n, prop] = k.name.split('.'), o = this.bones.get(n); if (!o || (only && !only.test(n))) continue; const size = k.getValueSize(), I = size === 4 ? new THREE.QuaternionLinearInterpolant(k.times, k.values, 4) : new THREE.LinearInterpolant(k.times, k.values, size); (o as unknown as Record<string, { fromArray(a: ArrayLike<number>): void }>)[prop].fromArray(I.evaluate(t)); } this.plant(); return this;
  }
  plant() { this.top.updateMatrixWorld(true); for (const s of ['l', 'r'] as const) { const f = this.b('foot' + s); f.getWorldPosition(this.feet[s].p); f.getWorldQuaternion(this.feet[s].q); } }
  /** Turns a bone about the body's axes: x leans forward, y turns left, z leans right. */
  turn(n: string, x: number, y = 0, z = 0) { turnBone(this.b(n), this.q.setFromEuler(this.e.set(x, y, z, 'YXZ'))); return this; }
  /** Rolls a bone about its own length. */
  rolled = false; turnOwn(n: string, a: number) { this.rolled = true; const b = this.b(n); b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)); b.updateMatrixWorld(true); return this; }
  move(x: number, y: number, z: number) { const h = this.b('hips'); h.parent!.getWorldQuaternion(this.q).invert(); h.position.add(this.v.set(x, y, z).applyQuaternion(this.q)); h.updateMatrixWorld(true); return this; }
  /** Upper arm, forearm and hand, as directions relative to the chest. */
  arm(s: 'l' | 'r', upper: V3, fore: V3, hand: V3 = fore) { const c = this.b('chest').getWorldQuaternion(new THREE.Quaternion()); for (const [n, d] of [['upperarm', upper], ['lowerarm', fore], ['wrist', hand]] as const) aimBone(this.b(n + s), this.v.set(...d).applyQuaternion(c)); return this; }
  /** Brings the feet back to where `from` or `plant` left them, moved by the given steps. `flex` tips the toes down. */
  stand(l: V3 = [0, 0, 0], r: V3 = [0, 0, 0], flex: [number, number] = [0, 0]) { const ahead = new THREE.Vector3(0, 0, 1); for (const [s, d, f] of [['l', l, flex[0]], ['r', r, flex[1]]] as const) reachLeg(this.b('upperleg' + s), this.b('lowerleg' + s), this.b('foot' + s), this.v.set(...d).add(this.feet[s].p).clone(), this.q.setFromEuler(this.e.set(f, 0, 0)).multiply(this.feet[s].q).clone(), ahead); return this; }
  /** Points the held blade, by turning the wrist. */
  steel(s: 'l' | 'r', dir: V3, k = 1) { const slot = this.b('handslot' + s), have = this.v.set(0, 1, 0).applyQuaternion(slot.getWorldQuaternion(this.q)).clone(), want = new THREE.Vector3(...dir).normalize().applyQuaternion(this.b('chest').getWorldQuaternion(this.q)), R = new THREE.Quaternion().setFromUnitVectors(have, want); turnBone(this.b('wrist' + s), new THREE.Quaternion().slerp(R, k)); return this; }
  /** Every bone's pose, to blend back to later. */
  grab() { const m = new Map<THREE.Object3D, THREE.Quaternion>(); for (const b of this.bones.values()) m.set(b, b.quaternion.clone()); return { m, h: this.b('hips').position.clone() }; }
  blend(to: ReturnType<Poser['grab']>, k: number) { for (const [b, q] of to.m) b.quaternion.slerp(q, k); this.b('hips').position.lerp(to.h, k); this.top.updateMatrixWorld(true); return this; }
  /** Records a clip by asking for a pose at each step of 0 to 1. */
  record(name: string, len: number, n: number, pose: (u: number, p: this) => void) {
    this.rolled = false; const slots = ['l', 'r'].map(s => [this.b('handslot' + s), this.b('handslot' + s).quaternion.clone()] as const); const times: number[] = [], v = new Map<string, number[]>(), hips: number[] = [], root: number[] = []; for (let i = 0; i <= n; i++) { times.push((i / n) * len); for (const [b, q] of slots) b.quaternion.copy(q); pose(i / n, this); for (const [k, b] of this.bones) { if (!/^(root|hips|spine|chest|head|upperarm|lowerarm|wrist|hand|upperleg|lowerleg|foot|toes|handslot)[lr]?$/.test(k) || (/^handslot/.test(k) && !this.rolled)) continue; let a = v.get(k); if (!a) v.set(k, (a = [])); const q = b.quaternion.clone(); if (a.length && q.x * a[a.length - 4] + q.y * a[a.length - 3] + q.z * a[a.length - 2] + q.w * a[a.length - 1] < 0) q.set(-q.x, -q.y, -q.z, -q.w); a.push(q.x, q.y, q.z, q.w); } const h = this.b('hips').position; hips.push(h.x, h.y, h.z); const r = this.b('root').position; root.push(r.x, r.y, r.z); }
    for (const [b, q] of slots) b.quaternion.copy(q); this.clips.set(name, new THREE.AnimationClip(name, len, [new THREE.VectorKeyframeTrack('hips.position', times, hips), new THREE.VectorKeyframeTrack('root.position', times, root), ...[...v].map(([k, a]) => new THREE.QuaternionKeyframeTrack(k + '.quaternion', times, a))]));
  }
}
/** Clips the packs do not have, posed by hand here. */
export const HANDLE_TIME = 0.62;
export const CARRY = { katana: 'Blade', odachi: 'Back', wakizashi: 'Belt', tanto: 'Side' } as const;
const mountPose: Record<typeof CARRY[keyof typeof CARRY], { spine: V3; upper: V3; fore: V3 }> = {
  Blade: { spine: [0.26, 1.05, 0.18], upper: [-0.34, -0.62, 0.74], fore: [0.68, -0.46, 0.78] },
  Back: { spine: [-0.08, 0.4, 0], upper: [-0.5, 0.8, 0.18], fore: [0.45, 0.17, -1] },
  Belt: { spine: [-0.13, -0.58, 0.36], upper: [-0.6, -0.87, -0.38], fore: [0.58, -0.55, -0.62] },
  Side: { spine: [0.13, 0.21, 0.14], upper: [-0.5, -0.86, -0.05], fore: [0.3, -0.64, 0.56] }
};
export const POSED = [...Object.values(CARRY).flatMap(place => ['Draw_' + place, 'Sheathe_' + place]), 'Swim', 'Swim_Idle', 'Stagger', 'Stagger_In', 'Guard_Break', 'Running_Back', 'Air', 'Air_2H', '1H_Melee_Attack_Rising', '1H_Melee_Attack_Return', '1H_Melee_Attack_Twin', '1H_Melee_Attack_Triple', '2H_Melee_Attack_Whirl', '2H_Melee_Attack_Judgment', '2H_Melee_Attack_Sovereign', 'Rest_Hips', 'Rest_Fold', 'Rest_Behind', 'Rest_Clasp', 'Rest_Fidget', 'Talk_Open', 'Talk_Point', 'Talk_Shrug', 'Talk_Count', 'Talk_Heart', 'Habit_Rope', 'Habit_Cradle', 'Habit_Knead', 'Habit_Dig', 'Fuss_Shoulder', 'Fuss_Edge', 'Fuss_Toss'];
/** Seconds between which the blade cuts, for clips made here with more than one stroke or an unusual shape. The baking tool uses these instead of guessing. */
export const CUTS: Record<string, [number, number]> = { '1H_Melee_Attack_Rising': [0.3, 0.42], '1H_Melee_Attack_Return': [0.3, 0.43], '1H_Melee_Attack_Twin': [0.3, 0.62], '1H_Melee_Attack_Triple': [0.25, 0.37], '2H_Melee_Attack_Whirl': [0.2, 2.2], '2H_Melee_Attack_Judgment': [0.3, 2.3] };
export function poseClips(rig: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) {
  const P = new Poser(rig, clips), S = (u: number, o = 0) => Math.sin((u + o) * Math.PI * 2), idle = (u = 0) => P.from('Idle', u * clips.get('Idle')!.duration);
  // Turn the torso towards the mount first. The live rig closes the hand on
  // the fitted sheath, which varies with the wearer's cape and headgear.
  for (const place of Object.values(CARRY)) for (const draw of [false, true]) {
    const name = (draw ? 'Draw_' : 'Sheathe_') + place;
    const { spine, upper, fore } = mountPose[place];
    P.record(name, HANDLE_TIME, 22, u => {
      idle();
      const t = draw ? u : 1 - u, reach = Math.sin(t * Math.PI);
      const lift = Math.sin(Math.PI * Math.max(0, 2 * t - 1));
      const arm = (rest: V3, target: V3, rise: V3) =>
        rest.map((v, i) => v + (target[i] - v) * reach + rise[i] * lift) as V3;
      P.turn('spine', spine[0] * reach, spine[1] * reach, spine[2] * reach)
        .arm('r', arm([-0.22,-0.88,0.22], upper, [0,0.45,0.42]),
          arm([0.12,-0.58,0.78], fore, [-0.7,0,0.65]))
        .arm('l', [0.3, -0.8, 0.15 + 0.2 * reach], [-0.26, -0.42, 0.78 - 0.6 * reach]);
    });
  }
  // Breaststroke. The game lays the body forward, so "up" here is the way ahead.
  const stroke = [[0, 0.1, 1, 0.25, 0, 1, 0.1], [0.22, 0.1, 1, 0.2, 0, 1, 0.1], [0.42, 1, 0.35, 0.3, 0.7, 0.6, 0.45], [0.58, 0.75, -0.45, 0.35, -0.2, 0.3, 0.95], [0.72, 0.3, -0.1, 0.9, -0.15, 0.8, 0.5], [1, 0.1, 1, 0.25, 0, 1, 0.1]], kick = [[0, 0, 0, 0], [0.45, 0, 0, 0], [0.68, 0.16, 0.2, 0.04], [0.82, 0.24, 0.04, -0.08], [1, 0, 0, 0]];
  P.record('Swim', 1.25, 30, u => { idle(); const a = keyed(stroke, u), k = keyed(kick, u); P.move(0, 0.05, 0).turn('hips', 0.12 * S(u, 0.1)).turn('spine', 0.05 - 0.08 * S(u, 0.1)).turn('head', -0.55 - 0.18 * S(u, -0.15)).arm('l', [a[0], a[1], a[2]], [a[3], a[4], a[5]]).arm('r', [-a[0], a[1], a[2]], [-a[3], a[4], a[5]]).stand([k[0], k[1] - 0.05, k[2] - 0.08], [-k[0], k[1] - 0.05, k[2] - 0.08], [1.1 - k[1] * 4, 1.1 - k[1] * 4]); });
  P.record('Swim_Idle', 1.6, 30, u => { idle(); const w = S(u), c = Math.cos(u * Math.PI * 2); P.move(0, 0.03 * S(u * 2), 0).turn('spine', 0.06, 0.05 * w).turn('head', -0.1).arm('l', [0.95, -0.25, 0.35 + 0.35 * w], [0.75 + 0.2 * w, -0.1 + 0.18 * c, 0.65 + 0.3 * w]).arm('r', [-0.95, -0.25, 0.35 + 0.35 * w], [-0.75 - 0.2 * w, -0.1 + 0.18 * c, 0.65 + 0.3 * w]).stand([0.05, 0.05 + 0.06 * c, 0.13 * w], [-0.05, 0.05 - 0.06 * c, -0.13 * w], [0.5, 0.5]); });
  // A broken stance: knees giving, the weapon hanging, the head down, swaying to keep upright.
  const slump = (u: number, k = 1) => { const w = S(u), c = S(u, 0.2); P.move(0.05 * w * k, (-0.13 + 0.015 * S(u * 2)) * k, -0.05 * k).turn('hips', 0.12 * k, 0.1 * k, 0.05 * w * k).turn('spine', 0.28 * k, 0, 0.05 * c * k).turn('chest', (0.2 + 0.05 * c) * k, 0.08 * w * k).turn('head', (0.3 + 0.06 * c) * k, 0, 0.1 * w * k); };
  const hang = (u: number) => { const w = S(u) * 0.08; P.arm('l', [0.42, -0.85, 0.32 + w], [0.12, -0.95, 0.35 + w]).arm('r', [-0.5, -0.82, 0.22 + w], [-0.25, -0.95, 0.3 + w * 1.5]); };
  P.record('Stagger', 1.9, 38, u => { idle(); slump(u); hang(u); P.stand([0.05, 0, 0.13], [-0.06, 0, -0.15], [0, 0.25]); });
  const flung = [[0, 0, 0.55, -0.8, 0.2], [0.18, 1, 1, 0.45, -0.35], [0.42, 1, 0.95, 0.3, -0.3], [1, 0, 0.45, -0.85, 0.25]], back = [[0, 0], [0.14, 1], [0.38, 0.75], [0.8, 0], [1, 0]], sag = [[0, 0], [0.3, 0.05], [0.75, 1], [1, 1]];
  const thrown = (u: number) => { idle(); const [k] = keyed(back, u), [s] = keyed(sag, u), a = keyed(flung, u); P.move(0, -0.07 * k, -0.1 * k).turn('hips', -0.18 * k).turn('spine', -0.3 * k).turn('chest', -0.24 * k, 0.12 * k).turn('head', -0.3 * k); slump(0, s); P.arm('l', [a[1], a[2], a[3]], [a[1] * 0.8, a[2] + 0.25 * k, a[3] + 0.2 * k]).arm('r', [-a[1], a[2], a[3]], [-a[1] * 0.8, a[2] + 0.35 * k, a[3] + 0.1 * k]); P.stand([0.05, 0.05 * k, 0.13 + 0.12 * k], [-0.06, 0, -0.15 - 0.1 * k], [-0.4 * k, 0.25]); };
  P.record('Stagger_In', 0.7, 24, thrown);
  P.record('Guard_Break', 1, 32, u => { idle(); const rest = P.grab(); thrown(Math.min(1, u * 1.35)); if (u > 0.74) P.blend(rest, SMOOTH((u - 0.74) / 0.26)); });
  // One second from pushing off to coming down. The game scrubs it by how fast he is rising or falling: driven off one leg, gathered at the top, reaching for the ground.
  const L = [[0, 0, 0.03, -0.17], [0.42, 0, 0.17, -0.12], [0.62, 0.02, 0.16, -0.02], [1, 0.05, 0.02, 0.12]], R = [[0, 0, 0.2, 0.14], [0.42, 0, 0.25, 0.1], [0.62, -0.02, 0.18, 0.05], [1, -0.05, 0.05, -0.1]], trunk = [[0, 0.02, -0.06], [0.45, 0.24, 0.1], [1, 0.1, 0.22]], wing = [[0, 0.5, 0.15, 0.75], [0.45, 0.9, -0.1, 0.25], [1, 0.95, 0.35, -0.1]];
  for (const two of [false, true]) P.record(two ? 'Air_2H' : 'Air', 1, 24, u => { P.from(two ? '2H_Melee_Idle' : 'Idle', 0); const l = keyed(L, u), r = keyed(R, u), [b, h] = keyed(trunk, u), w = keyed(wing, u); P.turn('hips', b * 0.5, 0.12 * (1 - u)).turn('spine', b * 0.6).turn('chest', b * 0.3).turn('head', h - b * 0.7); if (!two) P.arm('l', [w[0], w[1] - 0.45, w[2]], [w[0] * 0.8, w[1], w[2] + 0.35]).arm('r', [-w[0] * 0.8, w[1] - 0.6, -0.25 * (1 - u) + 0.05], [-w[0] * 0.7, w[1] - 0.45, 0.3]); P.stand(l as V3, r as V3, [0.7 * (1 - u), 0.35 * (1 - u)]); });
  // Backing away at speed is the run played the other way round, with the chest kept up.
  const run = clips.get('Running_A')!; P.record('Running_Back', run.duration, 24, u => { P.from('Running_A', ((1 - u) % 1) * run.duration).turn('hips', -0.22).turn('spine', -0.14); });
  strikes(P, clips); people(P);
}

/** What the trunk does at one point of a strike: turn of the hips and of the shoulders (left is positive), lean forward, how far the knees give, how far the weight comes forward, and the step of each foot. */
interface Trunk { hips?: number; turn?: number; lean?: number; sink?: number; go?: number; l?: number; r?: number }
interface Strike { /** Seconds of the source at which the arm is cocked, and at which the blade has done its work. */ at: [number, number]; wind: Trunk; hit: Trunk; /** Carried past the blow by its own weight. */ past?: Trunk; arm?: 'thrust' | 'brace' }
const row = (t: number, k: Trunk = {}, m = 1) => [t, (k.hips ?? 0) * m, (k.turn ?? 0) * m, (k.lean ?? 0) * m, (k.sink ?? 0) * m, (k.go ?? 0) * m, (k.l ?? 0) * m, (k.r ?? 0) * m];
const across = (d: number, w = 1): Pick<Strike, 'wind' | 'hit' | 'past'> => ({ wind: { hips: 0.24 * d, turn: 0.42 * d, lean: -0.05, sink: 0.05 * w, go: -0.05 }, hit: { hips: -0.26 * d, turn: -0.4 * d, lean: 0.2, sink: 0.12 * w, go: 0.11, l: d > 0 ? 0 : 0.2, r: d > 0 ? 0.2 : 0 }, past: { hips: -0.34 * d, turn: -0.52 * d, lean: 0.17, sink: 0.13 * w, go: 0.11, l: d > 0 ? 0 : 0.2, r: d > 0 ? 0.2 : 0 } });
const down = (w = 1): Pick<Strike, 'wind' | 'hit' | 'past'> => ({ wind: { turn: -0.16, lean: -0.24, sink: 0.02, go: -0.06 }, hit: { turn: 0.14, lean: 0.3 * w, sink: 0.13 * w, go: 0.12, l: 0.2 }, past: { turn: 0.18, lean: 0.4 * w, sink: 0.17 * w, go: 0.13, l: 0.2 } });
const lunge: Pick<Strike, 'wind' | 'hit' | 'past'> = { wind: { hips: -0.4, turn: -0.42, lean: -0.08, sink: 0.08, go: -0.12 }, hit: { hips: 0.22, turn: 0.36, lean: 0.2, sink: 0.15, go: 0.2, l: 0.1, r: 0.32 }, past: { hips: 0.26, turn: 0.42, lean: 0.24, sink: 0.16, go: 0.21, l: 0.1, r: 0.32 } };
/** The packs' strikes move the arms round a body that stands to attention. These drive them from the hips, carry the weight onto a foot and let it run on past the blow. The arms keep their timing. */
const STRIKES: Record<string, Strike> = {
  '1H_Melee_Attack_Slice_Diagonal': { at: [0.37, 0.47], ...across(1) }, '1H_Melee_Attack_Slice_Horizontal': { at: [0.2, 0.37], ...across(1) }, '2H_Melee_Attack_Slice': { at: [0.33, 0.5], ...across(1, 1.2) },
  '1H_Melee_Attack_Chop': { at: [0.53, 0.63], ...down() }, '1H_Melee_Attack_Jump_Chop': { at: [0.7, 0.83], wind: { lean: -0.12 }, hit: { lean: 0.12, sink: 0.05, go: 0.06 }, past: { lean: 0.16, sink: 0.06, go: 0.06 } }, '2H_Melee_Attack_Chop': { at: [0.7, 0.87], ...down(1.15) }, '2H_Melee_Attack_Jump_Chop': { at: [0.7, 0.8], wind: { lean: -0.22 }, hit: { lean: 0.26, sink: 0.09, go: 0.08 }, past: { lean: 0.36, sink: 0.12, go: 0.08 } },
  '1H_Melee_Attack_Stab': { at: [0.33, 0.43], arm: 'thrust', ...lunge }, '2H_Melee_Attack_Stab': { at: [0.33, 0.43], arm: 'brace', wind: { ...lunge.wind, go: -0.08 }, hit: { ...lunge.hit, go: 0.04 }, past: { ...lunge.past, go: 0.05 } },
  '2H_Melee_Attack_Spin': { at: [0.6, 1.43], wind: { hips: -0.2, turn: -0.4, lean: 0.05, sink: 0.12 }, hit: { turn: 0.1, lean: 0.12, sink: 0.12 }, past: { turn: 0.25, lean: 0.16, sink: 0.14 } },
};
function strikes(P: Poser, clips: Map<string, THREE.AnimationClip>) {
  const trunk = (k: number[]) => { const [hips, turn, lean, sink, go, l, r] = k; P.move(0, -sink, go).turn('hips', lean * 0.25, hips).turn('spine', lean * 0.45, turn * 0.5).turn('chest', lean * 0.3, turn * 0.5).turn('head', -lean * 0.6, -(turn + hips) * 0.7); return [l, r]; };
  const make = (name: string, src: string, len: number, s: Strike, pose: (t: number) => void) => {
    const [a, b] = s.at, keys = [row(0), row(a * 0.72, s.wind, 0.92), row(a, s.wind, 1.06), row(b, s.hit), row(b + (len - b) * 0.22, s.past ?? s.hit), row(b + (len - b) * 0.45, s.past ?? s.hit, 0.7), row(len)], thrust = [[0, 0, 0], [a * 0.7, 1, 0], [a, 1, 0], [b, 0, 1], [b + (len - b) * 0.3, 0, 1], [b + (len - b) * 0.7, 0, 0], [len, 0, 0]];
    P.record(name, len, Math.round(len * 40), u => { const t = u * len; pose(t); P.plant(); const [l, r] = trunk(keyed(keys, t)); if (s.arm) { const [back, out] = keyed(thrust, t), k = Math.max(back, out) * (s.arm === 'brace' ? 0.6 : 1), was = P.grab(), two = s.arm === 'brace'; if (k > 0.001) { const mix = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * out, p[1] + (q[1] - p[1]) * out, p[2] + (q[2] - p[2]) * out]; P.arm('r', mix([-0.55, -0.5, -0.65], [0.12, 0.02, 1]), mix([-0.12, 0.12, 1], [0.16, 0.03, 1])).steel('r', mix([0.1, 0.02, 1], [0.1, 0.02, 1])); if (!two) P.arm('l', mix([0.35, -0.1, 0.95], [0.6, -0.55, -0.6]), mix([-0.1, 0.35, 0.9], [0.45, -0.75, -0.5])); P.blend(was, 1 - k); } } const lift = Math.sin(Math.max(0, Math.min(1, (t - a) / (b - a))) * Math.PI) * 0.07; P.stand([0, l > 0.02 ? lift : 0, l], [0, r > 0.02 ? lift : 0, r]); });
  };
  // Cuts that come back the other way, so that a chain swings to and fro instead of starting over each time: the same stroke played in reverse with the blade turned over.
  const back = (name: string, src: string, x: number, y: number, len: number, a: number, b: number, lean: number) => { const rest = () => P.from('Idle', 0).grab(); make(name, src, len, { at: [a, b], ...across(-1) , past: { ...across(-1).past, lean } }, t => { const idle = rest(), roll = () => P.turnOwn('handslotr', Math.PI); if (t < a) { P.from(src, y + (a - t) * 0.12); roll(); P.blend(idle, 1 - SMOOTH(Math.min(1, t / (a * 0.7)))); } else if (t < b) { P.from(src, y + (x - y) * ((t - a) / (b - a))); roll(); } else { P.from(src, Math.max(0.1, x - (t - b) * 0.16)); roll(); P.blend(idle, SMOOTH(Math.max(0, (t - b) / (len - b) - 0.25) / 0.75)); } }); };
  back('1H_Melee_Attack_Return', '1H_Melee_Attack_Slice_Horizontal', 0.2, 0.37, 1, 0.3, 0.43, 0.12); back('1H_Melee_Attack_Rising', '1H_Melee_Attack_Slice_Diagonal', 0.37, 0.47, 1, 0.3, 0.42, -0.12);
  // Several strokes in one breath: across, back, and across again, the blade rolling over between them.
  const many = (name: string, len: number, strokes: [number, number][]) => { const idle = P.from('Idle', 0).grab(), a = strokes[0][0], b = strokes.at(-1)![1]; P.record(name, len, Math.round(len * 60), u => {
    const t = u * len; let x = 0, face = 0; strokes.forEach(([p, q], i) => { const k = SMOOTH(Math.max(0, Math.min(1, (t - p) / (q - p)))); if (t >= p) x = i % 2 ? 1 - k : k; const n = strokes[i + 1]; if (n && t > q) face = i % 2 ? 1 - Math.min(1, (t - q) / (n[0] - q)) : Math.min(1, (t - q) / (n[0] - q)); else if (t >= p) face = i % 2; });
    P.from('1H_Melee_Attack_Slice_Horizontal', 0.2 + 0.17 * x).turnOwn('handslotr', Math.PI * face); const ease = t < a ? SMOOTH(Math.min(1, t / (a * 0.75))) : t > b ? 1 - SMOOTH(Math.max(0, (t - b) / (len - b) - 0.3) / 0.7) : 1; if (ease < 1) P.blend(idle, 1 - ease); P.plant(); const w = ease; trunk([(0.24 - 0.5 * x) * w, (0.42 - 0.85 * x) * w, (0.05 + 0.12 * Math.sin(x * Math.PI)) * w, 0.11 * w, 0.08 * w, 0, 0]); P.stand([0.03 * w, 0, 0.1 * w], [-0.03 * w, 0, -0.06 * w]); }); };
  many('1H_Melee_Attack_Twin', 1, [[0.3, 0.44], [0.48, 0.62]]); many('1H_Melee_Attack_Triple', 1.37, [[0.25, 0.37], [0.38, 0.435], [0.46, 0.61]]);
  // Three full turns, for arts that cut from every side; the second ends by driving everything into the ground.
  const turns = clips.get('2H_Melee_Attack_Spinning')!.duration, spin = (name: string, w: number, tail: number, slam: boolean) => { const idle = P.from('2H_Melee_Idle', 0).grab(), T = turns * 3, len = w + T + tail; P.record(name, len, Math.round(len * 40), u => {
    const t = u * len - w; if (t < 0) { P.from('2H_Melee_Attack_Spinning', 0); const k = 1 - SMOOTH(Math.min(1, (t + w) / (w * 0.7))); P.blend(idle, k); P.plant(); trunk([-0.25 * (1 - k), -0.5 * (1 - k), 0.1 * (1 - k), 0.12 * (1 - k), 0, 0, 0]); P.stand(); return; }
    if (t <= T) { P.from('2H_Melee_Attack_Spinning', Math.min(t % turns, turns)); const k = Math.max(0, 1 - t / 0.12); trunk([-0.25 * k, -0.5 * k, 0.12, 0.11, 0, 0, 0]); P.plant(); return; }
    const q = t - T; if (!slam) { P.from('2H_Melee_Attack_Spinning', 0); P.blend(idle, SMOOTH(Math.max(0, q / tail - 0.15) / 0.85)); P.plant(); const k = 1 - SMOOTH(q / tail); trunk([0.1 * k, 0.25 * k, 0.12 * k, 0.11 * k, 0, 0, 0]); P.stand(); return; }
    const [y, lean, sink, back] = keyed([[0, 0.55, 0, 0.1, 0], [0.055, 0.7, -0.2, 0, 0], [0.13, 0.87, 0.42, 0.2, 0], [0.45, 0.87, 0.36, 0.18, 0], [tail, 0.87, 0, 0, 1]], q); P.from('2H_Melee_Attack_Chop', y); P.blend(idle, back); P.plant(); trunk([0, 0, lean, sink, 0.12 * (1 - back) * Math.min(1, q / 0.13), 0, 0]); P.stand([0, 0, 0.22 * Math.min(1, q / 0.13) * (1 - back)]); }); };
  spin('2H_Melee_Attack_Whirl', 0.2, 0.5, false); spin('2H_Melee_Attack_Judgment', 0.3, 1, true);
  // The golden blade held to the sky while the dragon circles, and brought down with it.
  { const idle = P.from('2H_Melee_Idle', 0).grab(), len = 2.28, K = [[0, 0, 0, 0, 0, 0], [0.16, 0.5, 0, 0.2, 0.12, 0], [0.36, 1, 0, -0.2, 0, 0], [1.72, 1, 0, -0.26, 0.02, 0], [1.86, 1, 0, -0.34, 0, 0], [2.02, 1, 1, 0.42, 0.19, 0.22], [2.28, 1, 1, 0.36, 0.17, 0.22]]; P.record('2H_Melee_Attack_Sovereign', len, 100, u => { const t = u * len, [k, fall, lean, sink, step] = keyed(K, t), hum = t > 0.4 && t < 1.8 ? Math.sin(t * 46) * 0.008 : 0; P.from('2H_Melee_Attack_Chop', 0.7 + 0.17 * fall); if (fall < 0.5) { const w = (1 - fall * 2) * k; const was = P.grab(); P.arm('r', [-0.28, 1, 0.12 + hum], [0.32, 1, 0.1 + hum]).steel('r', [0.02, 1, -0.05 + hum]); P.blend(was, 1 - w); } P.blend(idle, 1 - k); P.plant(); trunk([0, 0, lean + hum, sink, step * 0.6, 0, 0]); P.stand([0, 0, step], [0, 0, 0]); }); }
  for (const n in STRIKES) { const c = clips.get(n)!; make(n, n, c.duration, STRIKES[n], t => { P.from(n, t); }); }
}

/** Two hands as directions: upper arm and forearm of the left, then of the right. */
type Hands = [V3, V3, V3, V3];
const mir = (u: V3, f: V3): Hands => [u, f, [-u[0], u[1], u[2]], [-f[0], f[1], f[2]]];
const HANDS: Record<string, Hands> = {
  hang: mir([0.32, -0.92, 0.05], [0.12, -0.95, 0.28]), hips: mir([0.86, -0.5, -0.2], [-0.52, -0.62, 0.45]), fold: [[0.42, -0.62, 0.62], [-0.85, 0.12, 0.5], [-0.42, -0.62, 0.62], [0.85, 0.2, 0.42]], behind: mir([0.5, -0.72, -0.5], [-0.62, -0.62, -0.48]), clasp: mir([0.36, -0.72, 0.58], [-0.55, 0.22, 0.8]), cradle: [[0.45, -0.62, 0.62], [-0.72, -0.05, 0.7], [-0.45, -0.7, 0.55], [0.62, 0.2, 0.75]],
};
/** Idles that belong to somebody, the hands people talk with, and what the dead still do with theirs. */
function people(P: Poser) {
  const TAU = Math.PI * 2, wave = (u: number, n = 1, o = 0) => Math.sin((u * n + o) * TAU), hands = (h: Hands) => P.arm('l', h[0], h[1]).arm('r', h[2], h[3]), mix = (a: Hands, b: Hands, k: number) => a.map((v, i) => v.map((x, j) => x + (b[i][j] - x) * k)) as unknown as Hands, H = HANDS;
  const rest = (name: string, len: number, f: (u: number) => void) => P.record(name, len, Math.round(len * 14), u => { P.from('Idle', 0).move(0, -0.02, 0); f(u); P.stand(); });
  rest('Rest_Hips', 4, u => { P.move(0.03 * wave(u), -0.01, 0).turn('hips', 0, 0, 0.05 * wave(u)).turn('spine', -0.05 + 0.02 * wave(u, 2), 0.06 * wave(u, 1, 0.2), -0.05 * wave(u)).turn('head', 0.02, 0.1 * wave(u, 1, 0.3), 0.04 * wave(u)); hands(H.hips); });
  rest('Rest_Fold', 5, u => { P.move(-0.02 * wave(u), -0.01, 0).turn('spine', -0.04 + 0.025 * wave(u, 2), 0.05 * wave(u)).turn('head', 0.05, 0.12 * wave(u, 1, 0.4), 0.05 * wave(u, 1, 0.1)); hands(H.fold); });
  rest('Rest_Behind', 5, u => { P.move(0, 0.012 * Math.max(0, wave(u, 2)), 0.02 * wave(u)).turn('spine', -0.06 + 0.02 * wave(u, 2)).turn('head', 0.06 * wave(u), 0.16 * wave(u, 1, 0.25)); hands(H.behind); });
  rest('Rest_Clasp', 5, u => { P.turn('spine', 0.05 + 0.02 * wave(u, 2)).turn('head', 0.2 + 0.05 * wave(u), 0.05 * wave(u, 1, 0.3)); hands(mix(H.clasp, H.hang, 0.03 * wave(u, 2))); });
  rest('Rest_Fidget', 2.4, u => { P.move(0.05 * wave(u), 0.02 * Math.abs(wave(u)), 0).turn('hips', 0, 0.2 * wave(u), 0.08 * wave(u)).turn('spine', 0, 0.12 * wave(u, 1, 0.1)).turn('head', -0.06, -0.2 * wave(u, 1, 0.1), 0.08 * wave(u)); hands(mix(H.behind, H.hang, 0.5 + 0.5 * wave(u, 1, 0.3))); });
  // Gestures: out, a beat or two, and back. The legs and any walking stay as they were.
  const say = (name: string, len: number, f: (k: number, u: number) => void) => P.record(name, len, Math.round(len * 24), u => { P.from('Idle', 0).move(0, -0.02, 0); f(SMOOTH(Math.min(1, u / 0.2)) * (1 - SMOOTH(Math.max(0, (u - 0.72) / 0.28))), u); P.stand(); });
  say('Talk_Open', 1.9, (k, u) => { P.turn('spine', 0.05 * k, 0.06 * wave(u) * k).turn('head', 0.05 * k * wave(u, 2), 0, 0.07 * k); hands(mix(H.hang, mir([0.55, -0.7, 0.45], [0.35 + 0.12 * wave(u, 2), 0.25 + 0.12 * wave(u, 2), 0.9]), k)); });
  say('Talk_Point', 2, (k, u) => { P.turn('spine', 0, -0.2 * k).turn('head', 0, -0.35 * k * (1 - Math.max(0, (u - 0.4) * 2)), 0); hands(mix(H.hang, [[0.3, -0.92, 0.1], [0, -0.7, 0.7], [-0.85, -0.02 + 0.06 * wave(u, 2), 0.55], [-0.75, 0.15, 0.65]], k)); });
  say('Talk_Shrug', 1.5, (k, u) => { P.turn('spine', -0.07 * k).turn('head', 0.08 * k, 0, 0.2 * k); hands(mix(H.hang, mir([0.7, -0.5, 0.35], [0.75, 0.5, 0.45]), k)); void u; });
  say('Talk_Count', 2.2, (k, u) => { const tap = Math.max(0, wave(u, 4)) * 0.18; P.turn('spine', 0.08 * k).turn('head', 0.2 * k, 0.05 * k * wave(u, 2)); hands(mix(H.hang, [[0.35, -0.65, 0.65], [-0.45, 0.3, 0.85], [-0.35, -0.62 + tap, 0.7], [0.5, 0.35 + tap, 0.8]], k)); });
  say('Talk_Heart', 2.2, (k, u) => { P.turn('spine', 0.08 * k).turn('head', 0.22 * k, 0.08 * k, 0.1 * k); hands(mix(H.hang, [H.hang[0], H.hang[1], [-0.42, -0.72, 0.55], [0.8, 0.42 + 0.04 * wave(u, 2), 0.42]], k)); });
  // The dead at rest: hauling on a bell rope, rocking someone small, working dough, swinging a pick that is not there.
  rest('Habit_Rope', 3.2, u => { const y = 0.5 + 0.5 * Math.cos(u * TAU), k = 1 - y; P.move(0, -0.09 * k, 0).turn('spine', -0.12 + 0.42 * k).turn('head', -0.35 + 0.45 * k); hands(mix(mir([0.3, 0.86, 0.45], [-0.2, 0.95, 0.15]), mir([0.42, -0.6, 0.65], [-0.45, -0.1, 0.9]), k)); });
  rest('Habit_Cradle', 3.6, u => { P.move(0.04 * wave(u), -0.01, 0).turn('hips', 0, 0.1 * wave(u), 0.05 * wave(u)).turn('spine', 0.1, 0.16 * wave(u, 1, -0.06)).turn('head', 0.34 + 0.05 * wave(u, 2), 0.12, 0.12 * wave(u, 1, -0.1)); hands(H.cradle); });
  rest('Habit_Knead', 1.8, u => { const k = 0.5 + 0.5 * wave(u); P.move(0, -0.03 * k, 0.04 * k).turn('spine', 0.22 + 0.16 * k).turn('head', 0.16); hands([[0.35, -0.8 + 0.1 * k, 0.45 + 0.25 * k], [-0.25, -0.3 - 0.2 * k, 0.9], [-0.35, -0.8 + 0.1 * k, 0.5 + 0.25 * k], [0.25, -0.3 - 0.2 * k, 0.9]]); });
  rest('Habit_Dig', 2.8, u => { const [k] = keyed([[0, 0], [0.4, 1], [0.55, 1], [0.66, -0.15], [0.78, 0], [1, 0]], u); P.move(0, -0.08 * (1 - k), 0).turn('hips', 0, 0.16 * k).turn('spine', 0.42 - 0.6 * k, -0.14 * k).turn('head', -0.12 + 0.05 * k); hands(mix(mir([0.35, -0.55, 0.75], [-0.35, -0.4, 0.85]), [[0.25, 0.4, 0.88], [-0.75, 0.6, 0.1], [-0.6, 0.5, 0.35], [0.1, 0.95, -0.3]], k)); });
  // Small things a swordsman does when nothing is happening.
  say('Fuss_Shoulder', 2.4, (k, u) => { P.turn('hips', 0, 0, 0.05 * k * wave(u, 1)).turn('spine', -0.1 * k, 0.12 * k * wave(u, 1, 0.1), 0.12 * k * wave(u, 1.5)).turn('head', -0.12 * k, 0, 0.3 * k * wave(u, 1.5)); hands(mix(H.hang, mir([0.75, -0.62, -0.25], [0.35, -0.9, 0.05]), k * 0.8)); });
  say('Fuss_Edge', 3, (k, u) => { P.turn('spine', 0.06 * k, 0.12 * k).turn('head', 0.28 * k, 0.05 * k + 0.12 * k * wave(u, 1, -0.2)); hands(mix(H.hang, [[0.4, -0.55, 0.72], [-0.35 + 0.5 * u, 0.3, 0.85], [-0.4, -0.68, 0.6], [0.35, 0.12, 0.92]], k)); });
  say('Fuss_Toss', 1.5, (k, u) => { const up = Math.max(0, wave(u, 1.5, -0.15)); P.turn('spine', 0, -0.06 * k).turn('head', 0.18 * k - 0.35 * up * k); hands(mix(H.hang, [H.hang[0], H.hang[1], [-0.4, -0.75 + 0.18 * up, 0.55], [-0.1, 0.1 + 0.45 * up, 1]], k)); });
}
