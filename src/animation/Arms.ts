import * as THREE from 'three';
import type { Animator } from './Animator';

type V3 = [number, number, number];
/** How a blade is held: length of the handle below the guard, and whether it is made for two hands. */
interface Hold { grip: number; two: boolean; /** Two hands only for thrusts, the second one on the pommel. */ brace?: boolean; /** Resting on the shoulder while on the move. */ shoulder?: boolean }
const HOLDS: Record<string, Hold> = {
  blade_katana: { grip: 0.46, two: true }, blade_odachi: { grip: 0.72, two: true, shoulder: true }, blade_wakizashi: { grip: 0.3, two: false, brace: true }, blade_tanto: { grip: 0.25, two: false, brace: true },
  sword_2handed: { grip: 0.4, two: true, shoulder: true }, sword_2handed_color: { grip: 0.4, two: true, shoulder: true },
};
/** Direction of the blade and of its edge in the body's own space: x is the left side, y up, z forward. */
const POSE: Record<string, [V3, V3]> = { low: [[-0.26, -0.36, 0.9], [0, -1, 0]], ready: [[0.2, 0.5, 0.84], [0, -0.84, 0.5]], trail: [[-0.5, 0.05, -0.86], [-0.4, -0.9, 0]], shoulder: [[0.02, 0.62, -0.78], [0, 0.78, 0.62]], guard: [[0.72, 0.55, 0.45], [-0.3, -0.3, 1]], parry: [[-0.5, 0.75, 0.6], [-0.6, 0, 0.8]], shock: [[0.9, 0.35, 0.12], [-0.1, 0.2, 1]] };
const basis = (d: V3, e: V3) => { const y = new THREE.Vector3(...d).normalize(), x = new THREE.Vector3(...e).negate(); x.addScaledVector(y, -x.dot(y)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))); };
const Q = Object.fromEntries(Object.entries(POSE).map(([k, [d, e]]) => [k, basis(d, e)])) as Record<string, THREE.Quaternion>, I = new THREE.Quaternion();
/** Orientation of a worn prop that points along `d` with its edge toward `e`. */
export const pointing = basis;

/** Settles a blade in the hands after the clips have played. The packs' clips were made for other weapons: two-handed ones put the left hand above the
 *  right, where our blades have steel, and nothing in them says how to carry a naked sword on the run. */
export class Arms {
  /** 0 relaxed, 1 facing an enemy. */
  ready = 1; private want = 1; private age = 1; private h: Hold; private size = new THREE.Vector3(); private rest = new THREE.Vector3(); private restQ = new THREE.Quaternion();
  private q = new THREE.Quaternion(); private p = new THREE.Quaternion(); private d = new THREE.Quaternion(); private body = new THREE.Quaternion(); private v = new THREE.Vector3(); private w = new THREE.Vector3(); private e = new THREE.Vector3();
  static for(prop: string) { return HOLDS[prop] ? new Arms(prop) : null; }
  constructor(prop: string) { this.h = HOLDS[prop]; }
  seat(held: THREE.Object3D) { this.size.copy(held.scale); this.rest.copy(held.position); this.restQ.copy(held.quaternion); return this; }
  /** Only a change of weapon needs the short swap animation. Reseating
   * the same prop already has a draw pose, which a strike can interrupt. */
  after(was: Arms | null) {
    if (was) {
      this.age = this.h === was.h ? 1 : 0;
      this.ready = was.ready;
      this.want = was.want;
    }
    return this;
  }
  face(enemy: boolean) { this.want = enemy ? 1 : 0; }
  solve(root: THREE.Object3D, bones: Map<string, THREE.Bone>, held: THREE.Object3D, anim: Animator, dt: number) {
    this.ready += (this.want - this.ready) * (1 - Math.exp(-dt * 10)); this.age += dt; held.scale.copy(this.size); held.scale.y = dt ? Math.min(1, 0.3 + this.age * 9) : 1; /* A drawn blade slides out over a few frames. */ const h = this.h, wrist = bones.get('wristr')!, slot = held.parent!; held.position.copy(this.rest); held.quaternion.copy(this.restQ); root.updateWorldMatrix(true, true); root.getWorldQuaternion(this.body);
    // Share of each carrying pose. Attacks play exactly as authored.
    const parry = anim.share(/^Block_Attack/), shock = anim.share(/^Block_Hit/), block = anim.share(/^Block/) - parry - shock, stand = anim.share(/Idle$/, true), run = anim.share(/^Running_[AB]$/, true), walk = Math.max(0, anim.share(/./, true) - stand - run), rest = 1 - this.ready, sh = h.shoulder ? 1 : 0;
    const two = h.two ? anim.share(/^2H_Melee|^Block/) + (stand > 0 ? anim.share(/^2H_Melee_Idle/, true) * this.ready : 0) : h.brace ? anim.share(/^2H_Melee_Attack_Stab|^Block/) : 0;
    const poses: [string, number][] = [['guard', block], ['parry', parry], ['shock', shock], ['ready', (stand + walk) * this.ready], ['low', (stand + walk) * rest * (1 - sh)], ['shoulder', (run + (stand + walk) * rest) * sh], ['trail', run * (1 - sh)]];
    held.getWorldQuaternion(this.q); this.q.premultiply(this.p.copy(this.body).invert()); this.d.copy(this.q); let acc = 1; for (const [, w] of poses) acc -= w; acc = Math.max(0, acc); for (const [k, w] of poses) if (w > 0.001) { acc += w; this.q.slerp(Q[k], w / acc); }
    // The wrist takes what a wrist can, and the handle turns in the fist for the rest.
    this.d.invert().premultiply(this.q); const a = 2 * Math.acos(Math.min(1, Math.abs(this.d.w))); if (a > 0.002) { this.d.slerp(I, 1 - Math.min(1, 0.8 / a)); this.d.premultiply(this.body).multiply(this.p); wrist.parent!.getWorldQuaternion(this.p); wrist.quaternion.premultiply(this.p).premultiply(this.d).premultiply(this.p.invert()); wrist.updateMatrixWorld(true); }
    slot.getWorldQuaternion(this.p).invert(); held.quaternion.copy(this.p.multiply(this.body).multiply(this.q));
    // Two-handed, the right hand moves down to the end of the handle and the left closes under the guard.
    const low = h.grip - 0.1, slide = h.two ? 0.1 + (low - 0.1) * Math.max(two, sh * (1 - two) * 0.4) : 0.09; held.position.y = this.rest.y; held.position.add(this.v.set(0, slide, 0).applyQuaternion(held.quaternion)); held.updateMatrixWorld(true); if (two > 0.01) this.reach(bones, held, h.brace ? -h.grip : -0.12, two);
  }
  /** Meet the hilt at the mouth of the scabbard during the prop swap.
   * Only manual handling uses this correction. Attacks retain their authored path. */
  handle(bones: Map<string, THREE.Bone>, held: THREE.Object3D, sheath: THREE.Object3D, k: number) {
    this.reach(bones, sheath, -0.12, k, 'r');
    if (!held.visible) return;
    const slot = held.parent!;
    const target = slot.worldToLocal(sheath.getWorldPosition(this.v));
    const turn = slot.getWorldQuaternion(this.q).invert().multiply(sheath.getWorldQuaternion(this.p));
    held.position.lerp(target, k);
    held.quaternion.slerp(turn, k);
    held.scale.lerp(sheath.scale, k);
    held.updateMatrixWorld(true);
  }
  /** Brings a hand to a point on the handle by turning the elbow and shoulder a little at a time. */
  private reach(bones: Map<string, THREE.Bone>, held: THREE.Object3D, y: number, k: number, side: 'l' | 'r' = 'l') {
    const up = bones.get('upperarm' + side)!, low = bones.get('lowerarm' + side)!, wrist = bones.get('wrist' + side)!, slot = bones.get('handslot' + side)!, keep = [up, low, wrist].map(b => b.quaternion.clone()), goal = held.localToWorld(this.w.set(0, y, 0)).clone();
    // Close the fist round the handle, whichever way round is nearer.
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(held.getWorldQuaternion(this.q)), have = new THREE.Vector3(0, 1, 0).applyQuaternion(slot.getWorldQuaternion(this.q)); if (axis.dot(have) < 0) axis.negate(); this.turn(wrist, this.d.setFromUnitVectors(have, axis), 1);
    // The right hand wraps around a fixed hilt. Allow its wrist to help
    // reach the hip without straightening the elbow beyond the arm's length.
    const joints = side === 'r' ? [wrist, low, up] : [low, up];
    for (let i = 0; i < (side === 'r' ? 12 : 6); i++) for (const b of joints) {
      b.getWorldPosition(this.v);
      slot.getWorldPosition(this.e).sub(this.v).normalize();
      this.v.subVectors(goal, this.v).normalize();
      this.turn(b, this.d.setFromUnitVectors(this.e, this.v), b === wrist ? 0.25 : b === low ? 0.7 : 1);
    }
    if (k < 0.999) { [up, low, wrist].forEach((b, i) => b.quaternion.copy(keep[i].slerp(b.quaternion, k))); up.updateMatrixWorld(true); }
  }
  private turn(b: THREE.Object3D, world: THREE.Quaternion, k: number) { const P = b.parent!.getWorldQuaternion(this.p), q = k < 1 ? I.clone().slerp(world, k) : world.clone(); b.quaternion.premultiply(P).premultiply(q).premultiply(P.invert()); b.updateMatrixWorld(true); }
}
