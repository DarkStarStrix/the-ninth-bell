import * as THREE from 'three';
import type { AssetManager, CharKey } from '../core/AssetManager';
import { clamp } from '../core/math';
import type { Animator } from './Animator';
import { Arms, pointing } from './Arms';
import { Body } from './Body';

export interface BodySpec { body: CharKey; head?: CharKey; hat?: CharKey | null; cape?: CharKey | null; hue?: number; sat?: number; val?: number; headScale?: number; legs?: number; emissive?: number; ghost?: boolean; skin?: number; /** Hue also recolours leather, for characters dressed in nothing else. */ dye?: boolean }
const tints = new Map<string, THREE.Texture>(), squashed = new Map<string, THREE.BufferGeometry>();
/** Brings a scale-1 body to about 1.9 m, the height the hit capsules are written for. */
const SIZE = 0.92;
/**
 * Recolours a palette texture once and caches the result. Hue only moves dyed cloth: leather, wood and bone keep their
 * warm colours, and skin is left alone apart from its own tone.
 */
function tinted(map: THREE.Texture, hue: number, sat: number, val: number, skin = 0, dye = false) {
  const k = `${map.uuid}|${hue}|${sat}|${val}|${skin}|${dye}`; let t = tints.get(k); if (t) return t; const im = map.image as ImageBitmap, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true })!, read = (f: string) => { x.filter = f; x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
  const src = read('none').data, warm = read(`saturate(${sat}) brightness(${val})`).data, out = read(`hue-rotate(${hue * 360}deg) saturate(${sat}) brightness(${val})`), o = out.data;
  for (let i = 0; i < o.length; i += 4) { const r = src[i], g = src[i + 1], b = src[i + 2]; if (!(r > g && g >= b && r - b > 14 && (g - b) / (r - b) > 0.13 && (g - b) / (r - b) < 0.8)) continue; if (r > 225 && b > 95 && g < 226) { o[i] = r * (1 - skin * 0.12); o[i + 1] = g * (1 - skin * 0.2); o[i + 2] = b * (1 - skin * 0.26); } else if (!dye || (g - b) / (r - b) > 0.42) { o[i] = warm[i]; o[i + 1] = warm[i + 1]; o[i + 2] = warm[i + 2]; } }
  x.putImageData(out, 0, 0); t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; tints.set(k, t); return t;
}
/** Flattens hair, and for closed helmets the beard, so that a head fits inside a hat made for another one. */
function fitted(geo: THREE.BufferGeometry, hat: CharKey) {
  const k = geo.uuid + hat; let g = squashed.get(k); if (g) return g; g = geo.clone(); const p = g.attributes.position, helm = hat === 'knight' || hat === 'sk_warrior';
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const top = 1.84; if (y > top) { const q = 1 - Math.min(1, (y - top) / 0.12) * 0.1; y = top + (y - top) * 0.58; x *= q; z *= q; } if (helm && y < 1.42) { y = 1.42 + (y - 1.42) * 0.55; x *= 0.92; z *= 0.92; } if (helm && z < -0.46) z = -0.46 + (z + 0.46) * 0.15; p.setXYZ(i, x, y, z); }
  squashed.set(k, g); return g;
}
/** How each family of prop sits in the hand, taken from the source packs. */
const grip = (p: string): { x: number; y: number; z: number; ry: number; k?: number } => /shield/i.test(p) ? { x: 0, y: 0.017, z: 0.156, ry: 0 } : /crossbow/i.test(p) ? { x: -0.1, y: -0.01, z: 0, ry: Math.PI / 2, k: 0.86 } : /^mug/.test(p) ? { x: 0.3, y: -0.02, z: 0, ry: Math.PI } : { x: 0, y: 0.033, z: 0, ry: Math.PI };
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
/** Builds a character by grafting body parts from any of the packs onto one shared skeleton. */
/** Light of a blow landing: a glint for a hit, a blaze for a broken stance or an execution. `FADE` is lost each second. */
export const GLINT = 0.42, BLAZE = 0.95, FADE = 4.2;
export class CharacterModel {
  readonly root = new THREE.Group(); readonly rig: THREE.Object3D; readonly bones = new Map<string, THREE.Bone>(); private parts: THREE.Object3D[] = []; private mats: THREE.MeshStandardMaterial[] = []; private held: Record<'r' | 'l', THREE.Mesh | null> = { r: null, l: null }; private stretch = 0; /** How brightly a blow lights the body up; it fades by itself. */ flash = 0; /** Its colour. Pale bodies need a deeper one to show at all. */ spark = 0xffd9b0; spec!: BodySpec; private rest = new Map<string, number>(); private emis = new THREE.Color();
  constructor(private assets: AssetManager, spec: BodySpec, readonly scale = 1) {
    this.rig = this.cloneRig(assets.chars.knight); this.root.add(this.rig); this.root.scale.setScalar(scale * SIZE); this.rig.traverse(o => { if ((o as THREE.Bone).isBone) { this.bones.set(o.name, o as THREE.Bone); this.rest.set(o.name, o.position.y); } }); this.dress(spec);
  }
  private cloneRig(src: THREE.Object3D): THREE.Object3D { const c = (src as THREE.Bone).isBone ? new THREE.Bone() : new THREE.Object3D(); c.name = src.name; c.position.copy(src.position); c.quaternion.copy(src.quaternion); c.scale.copy(src.scale); for (const k of src.children) if (!(k as THREE.Mesh).isMesh && !(k.children.length === 0 && !(k as THREE.Bone).isBone)) c.add(this.cloneRig(k)); return c; }
  dress(s: BodySpec) {
    this.spec = s; this.parts.forEach(p => p.removeFromParent()); this.parts = []; this.capes = []; this.mats.forEach(m => m.dispose()); this.mats = [];
    const hat = s.hat === null ? null : (['knight', 'barbarian', 'mage', 'sk_mage', 'sk_warrior'] as CharKey[]).find(h => h === (s.hat ?? s.body)) ?? null;
    const take = (src: CharKey, test: RegExp, tint: boolean) => { this.assets.chars[src].traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !test.test(o.name)) return; const mat = (m.material as THREE.MeshStandardMaterial).clone(); if (/Eyes/.test(o.name)) { mat.emissive.setHex(s.emissive ?? 0x6fd8ff); mat.emissiveIntensity = 1.8; } else { const h = tint ? s.hue ?? 0 : 0, sa = tint ? s.sat ?? 1 : 1, v = tint ? s.val ?? 1 : 1, sk = s.skin ?? 0; if (mat.map && (h || sa !== 1 || v !== 1 || sk)) mat.map = tinted(mat.map, h, sa, v, sk, tint && s.dye); mat.emissiveIntensity = 0; mat.emissive.setHex(0xffffff); this.mats.push(mat); }
      if (s.ghost) { mat.transparent = true; mat.opacity = 0.42; mat.emissive.setHex(0x86c8ff); mat.emissiveIntensity = 0.55; }
      let out: THREE.Mesh; const geo = hat && /^(Knight|Barbarian|Mage|Rogue)_Head$/.test(o.name) ? fitted(m.geometry, hat) : m.geometry, sk = o as THREE.SkinnedMesh; if (sk.isSkinnedMesh) { const n = new THREE.SkinnedMesh(geo, mat), bones = sk.skeleton.bones.map(b => this.bones.get(b.name) ?? this.bones.get('hips')!); n.bind(new THREE.Skeleton(bones, sk.skeleton.boneInverses), sk.bindMatrix); n.position.copy(sk.position); n.quaternion.copy(sk.quaternion); n.scale.copy(sk.scale); this.rig.add(n); out = n; n.frustumCulled = false; } else { const n = new THREE.Mesh(geo, mat); n.position.copy(m.position); n.quaternion.copy(m.quaternion); n.scale.copy(m.scale); let p: THREE.Object3D | null = m.parent; while (p && !(p as THREE.Bone).isBone) p = p.parent; (this.bones.get(p?.name ?? '') ?? this.rig).add(n); out = n; } out.castShadow = !s.ghost; out.receiveShadow = true; this.parts.push(out); if (/_Cape$/.test(o.name) && !(out as THREE.SkinnedMesh).isSkinnedMesh) this.capes.push({ o: out, p: out.position.clone(), q: out.quaternion.clone() }); if (s.ghost) { const d = out.clone() as THREE.Mesh; d.material = depthOnly; d.renderOrder = -1; d.castShadow = false; d.frustumCulled = false; if ((out as THREE.SkinnedMesh).isSkinnedMesh) (d as THREE.SkinnedMesh).bind((out as THREE.SkinnedMesh).skeleton, (out as THREE.SkinnedMesh).bindMatrix); out.parent!.add(d); this.parts.push(d); } }); };
    take(s.body, /_(Body|ArmLeft|ArmRight|LegLeft|LegRight|Cloak)$/, true); take(s.head ?? s.body, /_(Head|Head_Hooded|Skull|Jaw|Eyes)$/, s.head === 'hooded'); if (s.hat !== null) take(s.hat ?? s.body, /_(Helmet|Hat|Hood)$/, true); if (s.cape !== null) take(s.cape ?? s.body, /_Cape$/, true);
    const hs = s.headScale ?? 0.78, lg = s.legs ?? 1.28; this.stretch = lg - 1; for (const b of ['lowerlegl', 'lowerlegr', 'footl', 'footr']) { const o = this.bones.get(b); if (o) o.position.y = this.rest.get(b)! * lg; } this.bones.get('head')!.scale.setScalar(hs); this.emis.setHex(0xffffff);
  }
  hold(hand: 'r' | 'l', prop: string | null, scale = 1, flip = false) { const was = this.arms; this.held[hand]?.removeFromParent(); this.held[hand] = null; if (!prop) { if (hand === 'r') this.arms = null; return null; } const m = this.pooled(hand, prop), b = this.bones.get('handslot' + hand)!; const g = grip(prop); m.scale.setScalar(scale * (g.k ?? 1)); m.position.set(g.x, g.y, g.z); m.rotation.set(0, 0, 0); m.rotation.y = g.ry + (flip ? Math.PI : 0); b.add(m); this.held[hand] = m; if (hand === 'r') { this.arms = Arms.for(prop)?.seat(m).after(was) ?? null; } return m; }
  /** Present while the right hand holds a blade that needs placing by hand. */
  arms: Arms | null = null;
  /** Planted feet, momentum and flinches. Made for anyone who moves in the world. */
  living: Body | null = null; alive() { return (this.living ??= new Body(this.root, this.bones, this.scale * SIZE)); }
  /** Meshes are kept once made: blades change hands about once a second in a fight. */
  private pool = new Map<string, THREE.Mesh>(); private pooled(slot: string, prop: string) { const k = slot + prop; let m = this.pool.get(k); if (!m) this.pool.set(k, (m = this.assets.mesh(prop))); return m; }
  private worn = new Map<string, THREE.Object3D>();
  putDownBlades() {
    this.hold('r', null); this.hold('l', null);
    for (const o of this.worn.values()) o.removeFromParent();
    this.worn.clear();
  }
  /** Hangs a prop from a bone, such as a sheathed blade. */
  wear(slot: string, prop: string | null, bone: string, pos: [number, number, number], rot: [number, number, number] | { dir: [number, number, number]; edge: [number, number, number] }, scale = 1) { this.worn.get(slot)?.removeFromParent(); this.worn.delete(slot); if (!prop) return; const m = this.pooled(slot, prop); m.position.set(...pos); if (Array.isArray(rot)) m.rotation.set(...rot); else m.quaternion.copy(pointing(rot.dir, rot.edge)); m.scale.setScalar(scale); this.bones.get(bone)!.add(m); this.worn.set(slot, m); }
  handleBlade(slot: string, weight: number) {
    const sheath = this.worn.get(slot);
    if (weight && this.arms && this.held.r && sheath) this.arms.handle(this.bones, this.held.r, sheath, weight);
  }
  weapon(hand: 'r' | 'l' = 'r') { return this.held[hand]; }
  /** World-space base and tip of the held blade. */
  blade(base: THREE.Vector3, tip: THREE.Vector3) { const w = this.held.r as THREE.Mesh | null; if (!w) return false; const y = w.geometry.boundingBox!.max.y, [bx, by, tx, ty] = (w.geometry.userData.edge as number[] | undefined) ?? [0, y * 0.25, 0, y]; w.updateWorldMatrix(true, false); base.set(bx, by, 0).applyMatrix4(w.matrixWorld); tip.set(tx, ty, 0).applyMatrix4(w.matrixWorld); return true; }
  bonePos(name: string, out: THREE.Vector3) { return this.bones.get(name)!.getWorldPosition(out); }
  private capes: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  /** Capes are stiff and follow the chest, so a deep crouch would hold them out like a board. Past a slight lean they fall back toward the ground. */
  private drape() { const v = new THREE.Vector3(0, 0, 1).applyQuaternion(this.bones.get('chest')!.getWorldQuaternion(new THREE.Quaternion())), a = Math.max(0, Math.asin(clamp(-v.y, -1, 1)) - 0.55) * 0.55, R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -a), neck = new THREE.Vector3(0, 0.34, -0.1); for (const c of this.capes) { c.o.quaternion.copy(c.q).premultiply(R); c.o.position.copy(c.p).sub(neck).applyQuaternion(R).add(neck); c.o.position.z -= a * 0.3; } }
  private lift() {
    const root = this.bones.get('root')!, hips = this.bones.get('hips')!, k = this.stretch, up = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(); let was = Infinity, now = Infinity;
    for (const s of ['l', 'r']) { const U = this.bones.get('upperleg' + s)!, L = this.bones.get('lowerleg' + s)!, a = this.rest.get('lowerleg' + s)!, b = this.rest.get('foot' + s)!; q.copy(root.quaternion).multiply(hips.quaternion); let y = v.copy(U.position).applyQuaternion(q).y; q.multiply(U.quaternion); let d = v.set(0, a, 0).applyQuaternion(q).y; q.multiply(L.quaternion); d += v.set(0, b, 0).applyQuaternion(q).y; y += d; was = Math.min(was, y); now = Math.min(now, y + d * k); }
    hips.position.add(up.set(0, was - now, 0).applyQuaternion(q.copy(root.quaternion).invert()));
  }
  tint(c: number, k: number) { for (const m of this.mats) { if (this.spec.ghost) continue; m.emissive.setHex(c); m.emissiveIntensity = k; } }
  /** Call after the mixer: keeps the lowest foot where the clip put it despite the longer legs, and applies hit flash. */
  post(dt: number, status: { color: number; k: number } | null) { if (this.stretch) this.lift(); const anim = this.root.userData.anim as Animator | undefined; if (this.capes.length) this.drape(); if (anim) { anim.bare = !!this.arms && !this.held.l; this.living?.solve(anim, dt); } if (this.arms && this.held.r && anim) this.arms.solve(this.root, this.bones, this.held.r, anim, dt); if (this.flash > 0) { this.tint(this.spark, this.flash); this.flash = Math.max(0, this.flash - dt * FADE); } else if (status) this.tint(status.color, status.k); else if (!this.spec.ghost) this.tint(0, 0); }
  fade(k: number) { for (const m of this.mats) { m.transparent = k < 1 || !!this.spec.ghost; m.opacity = this.spec.ghost ? k * 0.42 : k; } }
  dispose() { this.root.removeFromParent(); this.mats.forEach(m => m.dispose()); }
}
