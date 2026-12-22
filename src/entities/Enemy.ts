import * as THREE from 'three';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Actor, type Hit } from './Actor';
import type { Ctx } from '../core/Ctx';
import { DIFFICULTY } from '../core/GameState';
import type { Affinity, Element } from '../data/dragon';
import type { StatusId } from '../data/items';
import { ENEMIES, affinityOf, blowOf, type EnemyAttack, type EnemyDef } from '../data/enemies';
import { EnemyBrain } from '../ai/EnemyBrain';
import { MANNERISMS, cadence } from '../animation/Animator';
import { BLAZE, FADE, GLINT } from '../animation/CharacterModel';
import { Dog } from '../animation/Dog';
import { MeshKit, kitMaterial } from '../world/MeshKit';
import { bark } from './Bark';
import { clamp, damp, dampAngle, lerp, angleDelta } from '../core/math';
import { Cut, attackTiming, bodyOf, clipAt, legsOf, pathOf, pounce, touch, type Body, type Contact, type Edge, type Part, type Timing } from '../combat/swings';
import { STATUS, exposed, postureRecovery, type Blow } from '../combat/formulas';

let wolfMat: THREE.MeshStandardMaterial | null = null;
const wolfTex = new Map<boolean, THREE.Texture>(); let wolfGeo: THREE.BufferGeometry | null = null;
/** Cool greys from the fox's palette, with the white tail tip darkened. */
const wolfTexture = (src: THREE.Texture, dark: boolean) => {
  let t = wolfTex.get(dark); if (t) return t; const im = src.image as ImageBitmap, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), p = d.data, k = dark ? 0.62 : 0.95;
  for (let i = 0; i < p.length; i += 4) { const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width); let l = (p[i] * 0.35 + p[i + 1] * 0.5 + p[i + 2] * 0.15) * k; if (px > c.width * 0.65 && py > c.height * 0.61) l = Math.min(l, 105 * k); else if (l > 180 * k) l = 190 * k; p[i] = l * 0.98; p[i + 1] = l * 0.98; p[i + 2] = Math.min(255, l * 1.03); }
  x.putImageData(d, 0, 0); t = new THREE.CanvasTexture(c); t.flipY = src.flipY; t.colorSpace = src.colorSpace; wolfTex.set(dark, t); return t;
};
/** Fox to wolf: short ears, blunt muzzle, heavy ruff and shoulders. */
const wolfShape = (src: THREE.BufferGeometry) => {
  if (wolfGeo) return wolfGeo; const g = src.clone(), p = g.attributes.position, bump = (v: number, a: number, b: number) => Math.max(0, 1 - Math.abs((v - (a + b) / 2) / ((b - a) / 2)));
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > 74) { y = 74.5; x *= 0.82; z -= 1.5; } if (z > 55) { x *= 1.45; if (y < 54) y -= 1.5; } const ruff = bump(z, 2, 48); if (y > 30) { x *= 1 + ruff * 0.42; if (y < 50) y -= ruff * 5; else if (z < 32) y += ruff * 2.5; } if (y > 30 && z < 10 && z > -45) x *= 1.12; if (y < 30 && y > 3) x += Math.sign(x) * 0.8 * (Math.abs(x) > 6 ? 1 : -1); p.setXYZ(i, x, y, z); }
  return (wolfGeo = g);
};
/** Fox rig from Khronos, reshaped and recoloured into wolves (and left red for wildlife). */
export function canine(ctx: Ctx, kind: 'wolf' | 'alpha' | 'fox') { const g = skClone(ctx.assets.fox.scene) as THREE.Group, s = kind === 'fox' ? 0.0085 : kind === 'alpha' ? 0.0225 : 0.0142, mats: THREE.MeshStandardMaterial[] = []; g.scale.setScalar(s); g.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isMesh) { const b = m.material as THREE.MeshStandardMaterial, n = b.clone(); if (kind !== 'fox') { n.map = wolfTexture(b.map!, kind === 'alpha'); m.geometry = wolfShape(m.geometry); } m.material = n; m.castShadow = true; m.frustumCulled = false; mats.push(n); } if (kind !== 'fox' && /Tail01/.test(o.name)) o.scale.set(0.7, 0.62, 0.7); if (kind !== 'fox' && /Neck/.test(o.name)) o.scale.setScalar(1.14); }); wolfMat = mats[0]; const mixer = new THREE.AnimationMixer(g), act = Object.fromEntries(ctx.assets.fox.clips.map(c => { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); return [c.name, a]; })) as Record<'Survey' | 'Walk' | 'Run', THREE.AnimationAction>; return { g, mixer, act, mats }; }
/** An old wolf that got away once: rust in the coat, and the arrow still in its shoulder. */
function scarred(ctx: Ctx, d: ReturnType<typeof canine>) { d.g.scale.multiplyScalar(1.1); for (const m of d.mats) m.color.setHex(0xa8806c); let b: THREE.Object3D | null = null; d.g.traverse(o => { if (/Spine02/.test(o.name)) b = o; }); if (!b) return; d.g.updateMatrixWorld(true); const a = ctx.assets.mesh('arrow'), k = 1 / d.g.scale.x, at = (b as THREE.Object3D).getWorldPosition(new THREE.Vector3()); d.g.worldToLocal(at); at.x += 5; at.y += 12; a.scale.set(1.5 * k, 1.5 * k, 0.85 * k); a.rotation.set(-0.9, 0.55, 0); a.position.copy(at); d.g.add(a); (b as THREE.Object3D).attach(a); }
/** Boulders hung on the humanoid rig. Arms are set wide and lengthened so the silhouette reads as a hulking figure. */
function golem(model: { bones: Map<string, THREE.Bone> }, seed: number) {
  const mat = kitMaterial(), B = (n: string) => model.bones.get(n)!, R = 0x7d7a78, D = 0x65615f, put = (bone: string, f: (k: MeshKit) => void) => { const k = new MeshKit(seed++); f(k); const m = new THREE.Mesh(k.build(), mat); m.castShadow = m.receiveShadow = true; B(bone).add(m); };
  B('root').scale.setScalar(1.12); B('head').position.y *= 1.55; B('chest').position.y *= 1.12; for (const s of ['l', 'r']) { const a = B('upperarm' + s); a.position.x *= 2.15; a.position.y *= 1.5; B('lowerarm' + s).position.y *= 1.3; B('wrist' + s).position.y *= 1.3; const u = B('upperleg' + s); u.position.x *= 1.3; }
  put('hips', k => k.rock(0, 0.08, 0, 0.27, D, { sy: 0.7 })); put('spine', k => k.rock(0, 0.16, 0, 0.29, D, { sy: 1 }));
  put('chest', k => { k.rock(0, 0.1, -0.02, 0.41, R, { sy: 0.8, sx: 1.12, sz: 0.8, moss: 0.8 }); k.rock(0.12, 0.3, -0.2, 0.2, D, { sy: 1.1, moss: 1 }); k.rock(-0.16, 0.26, -0.2, 0.17, D, { sy: 1.2, moss: 1 }); });
  put('head', k => { k.rock(0, 0.14, 0, 0.23, R, { sy: 0.85, rough: 0.2, moss: 0.9 }); k.box(0, 0.21, 0.14, 0.34, 0.1, 0.12, R, { jit: 0.03, taper: 0.3 }); k.box(0, -0.02, 0.1, 0.28, 0.12, 0.17, D, { jit: 0.03 }); });
  for (const s of ['l', 'r']) { put('upperarm' + s, k => { k.rock(0, 0.02, 0, 0.21, R, { sy: 0.9, moss: 0.9 }); k.rock(0, 0.24, 0, 0.13, D, { sy: 1.1 }); }); put('lowerarm' + s, k => k.rock(0, 0.17, 0, 0.17, R, { sy: 1.3 })); put('hand' + s, k => k.rock(0, 0.08, 0, 0.21, D, { sy: 0.9 })); put('upperleg' + s, k => k.rock(0, 0.12, 0, 0.15, D, { sy: 1.2 })); put('lowerleg' + s, k => k.rock(0, 0.06, 0, 0.15, R, { sy: 0.9 })); }
  // Feet hang off the ankle, whose axes are tilted, so undo the rest rotation to keep the soles flat.
  for (const s of ['l', 'r']) { const f = B('foot' + s), k = new MeshKit(seed++); k.rock(0, 0, 0.05, 0.19, R, { sy: 0.62, sz: 1.2, rough: 0.2 }); const m = new THREE.Mesh(k.build(), mat); m.castShadow = m.receiveShadow = true; const q = new THREE.Quaternion(); for (let o: THREE.Object3D | null = f; o && o.name !== 'root'; o = o.parent) q.premultiply(o.quaternion); m.quaternion.copy(q.invert()); m.position.set(0, -0.095, 0).applyQuaternion(m.quaternion); f.add(m); }
  const e = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.5) }); for (const q of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), e); m.position.set(q * 0.1, 0.16, 0.225); B('head').add(m); } const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), e); c.scale.z = 0.6; c.position.set(0, 0.2, 0.33); B('chest').add(c); return e;
}

/** Seconds a grey wolf aims ahead of a moving target. Without it, walking past was enough to avoid every bite. */
const WOLF_LEAD = 0.2;
/** Fastest step taken into a blow, for one of ordinary size. */
const STEP = 3.4;
/** The player's body counts as slightly slimmer than it looks, so a blow that seems to miss does. */
const MERCY = -0.05;
/** How one enemy differs from the rest of its kind. `def` replaces the listed definition: a tougher veteran, a trial, a straw man. */
export interface EnemyOpts { asleep?: boolean; def?: EnemyDef; /** Beaten once already today, or called up by another: less to be had from it. */ again?: boolean }
/** Nobody told their hands. The dead who are not hunting anyone pull a bell rope, rock a child, knead dough or dig. */
const HABITS = ['Habit_Rope', 'Habit_Cradle', 'Habit_Knead', 'Habit_Dig'];
export class Enemy extends Actor {
  readonly def: EnemyDef; readonly brain: EnemyBrain; active = true; hostile = true; engaged = false; asleep = false; phase = 1; deadT = 0; attack: { a: EnemyAttack; t: number; hit: boolean; fx: boolean; glint: boolean; /** Time at the last step, the clip fitted to the blow, and the blade in flight. */ was: number; timing: Timing | null; cut: Cut | null } | null = null; protected dog: ReturnType<typeof canine> | null = null; private neck: Dog | null = null; private eye = new THREE.Vector3(); /** Small differences between one of a kind and the next. */ private own = Math.random(); private glow: THREE.MeshBasicMaterial | null = null; vx = 0; vz = 0; barT = 0; ghostHp = 1; guard = false; private wake = 0;
  /** Stance damage taken so far; at `def.posture` the stance breaks. */
  posture = 0;
  /** Seconds of pressure left: posture suffers far more while it lasts. */
  pressure = 0;
  /** The stance is broken and the enemy can be executed. */
  broken = false;
  /** Seconds a weak point stays open, and seconds the armour stays cracked. */
  weakT = 0; crack = 0;
  /** Weaknesses created in this fight, with the seconds they have left. */
  readonly open = new Map<Element, number>();
  protected ailing = new Map<StatusId, number>(); /** Steadier for a moment after recovering. */ protected firm = 0; /** Delay before posture starts to recover. */ private held = 0;
  /** Those who have been at this longer sound deeper. */ readonly tone: number;
  readonly again: boolean; /** The blade it has been watching, and how many cuts of it. */ private study: { w: string; n: number } = { w: '', n: 0 };
  constructor(ctx: Ctx, id: string, readonly home: { x: number; z: number; r: number; group: string; patrol?: [number, number][] }, readonly unique?: string, opts: EnemyOpts = {}) {
    const d = opts.def ?? ENEMIES[id]; super(ctx, d.radius, d.height); this.def = d; this.hp = this.maxHp = Math.round(d.hp * DIFFICULTY[ctx.save.player.difficulty].hp); this.asleep = opts.asleep ?? false; this.again = opts.again ?? false; this.tone = d.vet ? 0.72 : 1;
    if (d.kind === 'wolf') { this.dog = canine(ctx, id === 'alpha' ? 'alpha' : 'wolf'); this.root.add(this.dog.g); this.neck = new Dog(this.dog.g); if (d.vet) scarred(ctx, this.dog); } else if (d.kind !== 'dragon') { this.build(d.body ?? { body: 'knight', hat: null, cape: null, headScale: 0.8, legs: 1 }, d.scale); if (d.kind === 'golem') { this.model!.root.traverse(o => { if ((o as THREE.SkinnedMesh).isMesh) o.visible = false; }); this.glow = (d.skin === 'bark' ? bark : golem)(this.model!, 900); } if (d.r) this.model!.hold('r', d.r); if (d.l) this.model!.hold('l', d.l); if (d.id === 'regent') { const w = this.model!.weapon() as THREE.Mesh; w.material = (w.material as THREE.MeshStandardMaterial).clone(); (w.material as THREE.MeshStandardMaterial).emissive.setHex(0x5a36c0); (w.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.8; } if (this.asleep) this.anim!.play('Skeletons_Inactive_Floor_Pose', { hold: true, fade: 0.01 }); this.trail.color(d.undead ? 0xa88aff : 0xffd0a0); if (this.model && d.body?.body.startsWith('sk_')) this.model.spark = 0xff8038; }
    if (this.model) { this.model.alive().mass = clamp(Math.sqrt(d.posture / 90), 0.75, 1.9); this.anim!.offset = this.own; if (this.asleep) this.model.living!.grounded = false; }
    this.brain = new EnemyBrain(this, ctx);
  }
  get c() { return this.ctx; }
  spawn(x: number, z: number, yaw = Math.random() * 6.28) { this.teleport(x, this.ctx.phys.groundAt(x, z), z, yaw); }
  rouse() { if (!this.asleep) return; this.asleep = false; this.wake = 2.1; this.anim!.play('Skeletons_Awaken_Floor', { dur: 2.0, fade: 0.05 }); this.ctx.audio.play('bones', this); this.ctx.world.particles.emit({ x: this.x, y: this.y + 0.2, z: this.z, n: 12, vel: 1.4, up: 1, life: 0.9, size: 0.3, grow: 2, kind: 2, color: 0x8a8070, alpha: 0.4 }); }
  /** Everything on it that can be struck, all drawing on one pool of health. A swing counts once however many it meets. */
  bodies(): Body[] { const at = this.stand(); return [bodyOf(this.def.id, at, { r: this.radius, h: this.height }), ...legsOf(this.def.id, at)]; }
  /** The part nearest a point on the ground: what reach, sight and aim are measured to. */
  near(_x: number, _z: number): Part { return this; }
  // ---------- stance
  affinity(el: Element): Affinity { const a = affinityOf(this.def, el); return this.open.has(el) ? exposed(a) : a; }
  get armour() { return this.def.defense * (this.crack > 0 ? 0.3 : 1) * (this.status.some(s => s.id === 'burn') ? 0.8 : 1); }
  guards(from: { x: number; z: number }) { return this.guard && this.stagger <= 0 && this.facing(from) > 0.25; }
  /** Some learn a blade: the fourth plain cut in a row with the same one is turned aside, until another blade is drawn. */
  studied(w: string): boolean {
    if (!this.def.reads) return false; const s = this.study; if (s.w !== w) { s.w = w; s.n = 0; } if (this.broken || this.stagger > 0.5) return false; if (++s.n === 4) this.ctx.number(this.x, this.y + this.height + 0.6, this.z, 'It knows this blade', 'press'); return s.n > 3;
  }
  /** Opens weaknesses that were not there before. */
  expose(els: Element[], t: number) { for (const e of els) this.open.set(e, Math.max(this.open.get(e) ?? 0, t)); }
  /** Ailments build up under repeated blows. Returns true when one takes hold. */
  feed(id: StatusId, n: number, dmg: number) { const b = (this.ailing.get(id) ?? 0) + n / (this.def.boss ? 1.7 : 1); if (b < 100) { this.ailing.set(id, b); return false; } this.ailing.delete(id); this.afflict(id, dmg); return true; }
  /** Puts the enemy under pressure. Small creatures have no such state: they simply break. */
  press(t: number) {
    if (this.dead || this.broken || this.def.posture < 50) return;
    if (this.pressure <= 0) { this.ctx.number(this.x, this.y + this.height + 0.6, this.z, 'Pressured', 'press'); this.ctx.audio.play('lock', this); this.ctx.combat.tele.add({ k: 'state', foe: this.def.id, to: 'pressure' }); }
    this.pressure = Math.max(this.pressure, t);
  }
  /** Posture damage, from any source. */
  strain(n: number) {
    if (this.dead || this.broken || n <= 0) return; this.posture += n * (this.firm > 0 ? 0.35 : 1); this.held = 1.6;
    if (this.posture < this.def.posture) { if (this.posture >= this.def.posture * 0.6) this.press(6); return; }
    const c = this.ctx; this.posture = this.def.posture; this.broken = true; this.lit(BLAZE); this.pressure = 0; this.reel(this.def.boss ? 4.8 : 3.2, 'Stance broken');
    c.audio.play('break', this); c.slow(0.22); c.shake(0.4); c.world.particles.emit({ x: this.x, y: this.y + this.height * 0.6, z: this.z, n: 40, vel: 6, life: 0.6, size: 0.16, kind: 1, color: 0xffd34d, glow: 1, gravity: 5 });
    c.combat.tele.add({ k: 'state', foe: this.def.id, to: 'stagger' }); if (c.combat.tally) c.combat.tally.staggers++; c.player.broke(this);
  }
  protected recover() { if (!this.broken) return; this.broken = false; this.posture = 0; this.firm = this.def.boss ? 2.5 : 0; this.brain.rest = 0; }
  /** Stops whatever attack was under way. */
  interrupt() { if (this.dead || !this.attack) return; this.attack = null; this.ctx.audio.quiet(this); this.swinging = false; this.brain.rest = 0.8; this.anim?.play('Hit_A', { dur: 0.45, fade: 0.04 }); this.stagger = Math.max(this.stagger, 0.45); this.ctx.number(this.x, this.y + this.height + 0.3, this.z, 'Interrupted', 'good'); }
  /** Leaves the enemy unable to act for a while, without breaking its stance. */
  reel(t: number, text = 'Reeling') { if (this.dead) return; this.ctx.audio.quiet(this); this.stagger = Math.max(this.stagger, t); this.attack = null; this.swinging = false; this.guard = false; this.anim?.clear('Blocking', 0.1, true); this.limp = t > 1.2; this.anim?.play(this.limp ? 'Stagger_In' : 'Hit_B', { dur: this.limp ? 0.7 : Math.max(0.6, t), fade: 0.06, out: 0.18 }); { const p = this.ctx.player; this.jolt(this.x - p.x, this.z - p.z, this.limp ? 1.3 : 0.9); } this.ctx.number(this.x, this.y + this.height + 0.3, this.z, text, 'good'); }
  /** Colour of its eyes and heart, where they speak for it. */ mood: number | null = null;
  /** Left lying in the scene when it falls, instead of being cleared away. */ stays = false; /** One whose health comes in several bars: how many, which one, and its name and colour. */ get bars(): { of: number; at: number; voice: string; color: number } | null { return null; }
  /** Staggering about rather than just knocked off its rhythm. */
  private limp = false;
  /** The body gives way to a push from one side. */
  private jolt(x: number, z: number, power: number) { this.model?.living!.hit(x, z, power); this.model?.living!.dip(power * 0.6); this.neck?.hit(x, z, power); }
  /** A finishing blow to a broken stance: the end for most, a deep wound for the great. */
  execute(dmg: number) {
    if (this.dead) return; const c = this.ctx, d = Math.round(this.def.boss ? dmg + this.maxHp * 0.12 : Math.max(this.hp, dmg)); c.combat.tele.add({ k: 'state', foe: this.def.id, to: 'execute' }); if (c.combat.tally) c.combat.tally.executions++;
    this.lit(BLAZE); this.recover(); this.stagger = 0.9; this.takeHit({ dmg: d, phys: d, elem: 0, crit: true, from: c.player, knock: 9, heavy: true, magic: true, attacker: c.player, color: 0xffd34d });
  }
  /** Turned toward whoever is about to finish it. */
  meet(yaw: number) { this.facing2 = yaw; } private facing2: number | null = null;
  /** What the enemy is about to do and which defence it calls for, while there is still time to answer. */
  get tell(): { blow: Blow; k: number } | null { const s = this.attack; return s && s.t < s.a.hitAt + 0.05 && s.a.dmg > 0 ? { blow: blowOf(s.a), k: Math.min(1, s.t / s.a.hitAt) } : null; }
  protected tickStance(dt: number) {
    this.held -= dt; this.firm -= dt; this.crack -= dt; this.weakT -= dt; this.pressure = Math.max(0, this.pressure - dt);
    for (const [k, t] of this.open) if (t <= dt) this.open.delete(k); else this.open.set(k, t - dt); for (const [k, b] of this.ailing) if (b <= 6 * dt) this.ailing.delete(k); else this.ailing.set(k, b - 6 * dt);
    if (!this.broken && this.held <= 0 && this.posture > 0) this.posture = Math.max(0, this.posture - postureRecovery(this.def.posture, this.hp / this.maxHp) * (this.pressure > 0 ? 0.3 : 1) * dt);
  }
  get waking() { return this.wake > 0; }
  update(dt: number) {
    this.beginStep(); if (this.dead) { this.deadT += dt; this.step(0, 0, dt); return; }
    const dot = this.tickStatus(dt); if (dot) { this.hp -= dot; this.barT = 4; if (this.hp <= 0) return this.die(); } this.wake -= dt; this.barT -= dt; this.root0 -= dt; this.tickStance(dt); if (this.stagger > 0) { this.stagger -= dt; if (this.stagger <= 0) { for (const n of ['Hit_B', 'Stagger_In', 'Stagger']) this.anim?.clear(n, 0.3); this.recover(); } else if (this.stagger > 0.25 && this.limp && this.anim && !this.anim!.playing('Stagger_In') && !this.anim!.playing('Stagger')) this.anim!.play('Stagger', { loop: true, fade: 0.2, out: 0.3 }); }
    if (this.facing2 !== null) { this.turn(this.facing2, 14, dt); if (this.stagger <= 0) this.facing2 = null; } this.vx = this.vz = 0; if (!this.asleep && this.wake <= 0) { if (this.stagger <= 0) { if (this.attack) this.runAttack(dt); else this.brain.update(dt); } } const k = this.root0 > 0 ? 0 : 1 - this.slow; this.step(this.vx * k, this.vz * k, dt); this.carve(dt);
    const v = Math.hypot(this.x - this.prev.x, this.z - this.prev.z) / dt; this.anims(v, dt); this.ghostHp = damp(this.ghostHp, this.hp / this.maxHp, 3, dt);
  }
  /** How far a blow can land from where it is begun: the blade's own reach and the step that goes with it. */
  span(a: EnemyAttack): number { const p = pathOf(this.def.id, a.clip); return !p?.front || (a.kind !== 'melee' && a.kind !== 'lunge') ? a.range : Math.min(a.range, p.front * 0.92 + (a.lunge ? a.lunge * 0.3 : STEP * this.def.scale * 0.3)); }
  move(dir: number, speed: number, face: number | null, dt: number) { this.vx = Math.sin(dir) * speed; this.vz = Math.cos(dir) * speed; this.turn(face ?? dir, this.def.kind === 'golem' ? 3.2 : 8, dt); }
  begin(a: EnemyAttack) {
    const wolf = this.def.kind === 'wolf', T: Timing | null = wolf ? { clip: '', dur: a.dur, from: a.hitAt, to: a.hitEnd ?? a.hitAt + 0.15 } : attackTiming(this.def.id, a), path = a.kind === 'melee' || a.kind === 'lunge' || (a.kind === 'slam' && a.hitEnd) ? pathOf(this.def.id, a.clip) : null, s = (this.attack = { a, t: 0, was: 0, hit: false, fx: false, glint: false, timing: T, cut: T && path && new Cut(path, T) }); this.guard = false; this.anim?.clear('Blocking', 0.1, true); if (a.clip) this.anim!.play(a.clip, { dur: a.dur, fade: 0.12, out: 0.22, clock: T ? () => (this.attack === s ? clipAt(T, s.was + (s.t - s.was) * this.alpha) : 0) : undefined }); this.brain.cds[a.id] = a.cd * (this.phase === 3 ? 0.7 : this.phase === 2 ? 0.85 : 1); const p = this.ctx.player;
    const blow = blowOf(a); if (a.dmg > 0) this.ctx.audio.tell(this, blow === 'strike' && wolf ? 'snarl' : a.kind === 'proj' && !this.def.undead ? 'strike' : blow, (path && T ? T.from : a.hitAt) / (this.phase === 3 ? 1.18 : 1)); if (blow !== 'strike' && a.kind !== 'proj' && a.dmg > 0) { this.ctx.world.particles.emit({ x: this.x, y: this.y + this.height + 0.1, z: this.z, n: 1, life: 0.5, size: 1.6, grow: 0.2, color: 0xff5030, glow: 1 }); } if (a.kind === 'slam' && a.clip !== '2H_Melee_Attack_Spin') { const f = Math.min(this.distTo(p), a.lunge ? 3.5 : a.radius! * 0.35), x = this.x + Math.sin(this.yaw) * f, z = this.z + Math.cos(this.yaw) * f; this.ctx.combat.mark(x, z, a.radius!, a.hitAt, a.color ?? 0xff5a30); this.slamAt = [x, z]; } else if (a.kind === 'slam') this.ctx.combat.mark(this.x, this.z, path?.front ?? a.radius!, a.hitEnd ?? a.hitAt, a.color ?? 0xff5a30, this); if (a.kind === 'blink') { this.ctx.world.particles.emit({ x: this.x, y: this.y + 1.5, z: this.z, n: 50, spread: 1, vel: 2, life: 0.9, size: 0.4, color: 0xa07aff, glow: 1 }); this.slamAt = [p.x, p.z]; this.ctx.combat.mark(p.x, p.z, a.radius!, a.hitAt, a.color); this.ctx.audio.play('blink', this); }
  }
  private slamAt: [number, number] = [0, 0];
  private runAttack(dt: number) {
    const s = this.attack!, a = s.a, c = this.ctx, p = c.player, spd = this.phase === 3 ? 1.18 : 1; s.was = s.t; s.t += dt * spd; const t = s.t, T = s.timing, from = s.cut && T ? T.from : a.hitAt, end = s.cut && T ? T.to : a.hitEnd ?? a.hitAt + 0.14, dist = this.distTo(p); const lead = this.def.id === 'wolf' ? WOLF_LEAD : 0; if (t < a.hitAt * 0.82) this.faceTo(p.x + p.velX * lead, p.z + p.velZ * lead, this.def.kind === 'golem' ? 2.2 : 6.5, dt); this.swinging = (a.kind === 'melee' || a.kind === 'lunge' || a.kind === 'slam') && t > (T?.from ?? a.hitAt) - 0.04 && t < (T?.to ?? end) + 0.06;
    if (!s.glint && (a.kind === 'melee' || a.kind === 'lunge') && t > a.hitAt - 0.28) { s.glint = true; const b = blowOf(a); if (b === 'strike' || b === 'thrust') this.glint(); }
    const near = s.cut?.path.front ? s.cut.path.front * 0.84 : this.radius + 0.9; if (a.lunge && t > a.hitAt - 0.24 && t < end && dist > near) { this.vx = Math.sin(this.yaw) * a.lunge; this.vz = Math.cos(this.yaw) * a.lunge; }
    // Other blows are stepped into: far enough to reach someone who stands still, not someone who backs away in time.
    else if (a.kind === 'melee' && s.cut && t > a.hitAt - 0.36 && t < a.hitAt && dist > near) { const v = Math.min(STEP * this.def.scale, (dist - near) / Math.max(dt, a.hitAt - t)); this.vx = Math.sin(this.yaw) * v; this.vz = Math.cos(this.yaw) * v; } if (a.kind === 'blink' && t > a.hitAt * 0.35 && t < a.hitAt * 0.5) this.teleport(this.slamAt[0], c.phys.groundAt(...this.slamAt), this.slamAt[1], this.yaw);
    if (t >= (a.kind === 'melee' || a.kind === 'lunge' ? from : a.hitAt) && !s.fx) { s.fx = true; this.fire(a); }
    if (this.attack !== s) return;
    if (t >= a.dur) { this.swinging = false; this.attack = null; const golem = this.def.kind === 'golem', opens = golem ? a.kind !== 'melee' : a.kind === 'slam' && this.def.posture >= 130; if (opens) this.weakT = 2.4; const n = a.combo && this.distTo(p) < a.range + 1.4 && Math.random() < 0.55 + this.phase * 0.1 ? this.def.attacks.find(q => q.id === a.combo) : null; if (n) this.begin(n); else this.brain.rest = this.def.boss ? 1.9 - this.phase * 0.25 + Math.random() * 0.4 + (golem && opens ? 0.4 : 0) : 0.35 + Math.random() * 0.7; }
  }
  /** Leans into the blow and strikes the player if the blade passed through them this step. Runs after everyone has moved. */
  private carve(dt: number) {
    const s = this.attack, p = this.ctx.player; if (this.def.kind === 'wolf') { if (s?.a.kind === 'lunge') { const q = pounce(s.a, s.t); this.hop = q.hop; this.tilt = q.tilt; } else { this.hop = damp(this.hop, 0, 14, dt); this.tilt = damp(this.tilt, s ? -0.32 : 0, 12, dt); } } else this.aim(s?.timing ?? null, s?.cut?.path ?? null, s?.t ?? 0, { dist: this.distTo(p), lo: p.y - this.y, hi: p.y - this.y + 1.8 }, 0.45, dt);
    if (!s?.cut) return; const edges = s.cut.step(s.t, this.stand()), a = s.a, spin = a.kind === 'slam', view = this.ctx.combat.view; if (!edges.length || s.hit) return; view?.blade(edges, 0xff7a50); const at = this.meets(edges, a, s.cut.path.r); if (!at) return;
    view?.spot(at); s.hit = true; p.receive({ dmg: a.dmg * (spin ? 1 : 0.9 + Math.random() * 0.2), crit: false, from: this, knock: a.knock ?? (spin ? 7 : 4), blow: blowOf(a), heavy: spin || a.dmg > 24 || !!a.knock, status: a.status, attacker: this, at });
  }
  private meets(edges: Edge[], a: EnemyAttack, thick: number): Contact | null {
    const c = this.ctx, p = c.player, b = bodyOf('player', p.stand(), { r: p.radius, h: p.height });
    // A sweep covers the ground, so a jump over it is judged as a jump and not as standing out of reach. A close shave while dodging counts as dodged.
    if (blowOf(a) === 'sweep') b.e.ay = Math.min(b.e.ay, c.phys.groundAt(p.x, p.z) + b.r); const at = touch(edges, b, (p.iframes > 0 ? 0.7 : MERCY) + thick); return at && c.phys.los(this.x, this.y + Math.min(1.4, this.height * 0.6), this.z, at.x, Math.max(at.y, p.y + 0.3), at.z) ? at : null;
  }
  /** A flash on the weapon just before it lands: the moment to deflect. */
  private glint() { const w = this.model?.blade(this.a, this.b) ? this.b : this.a.set(this.x + Math.sin(this.yaw) * this.radius, this.y + this.height * 0.75, this.z + Math.cos(this.yaw) * this.radius); this.ctx.world.particles.emit({ x: w.x, y: w.y, z: w.z, life: 0.16, size: 0.9 * Math.min(1.6, this.def.scale), grow: 0.3, color: 0xffffff, glow: 1 }); }
  private fire(a: EnemyAttack) {
    const c = this.ctx, p = c.player, col = a.color ?? 0xffe0b0; if (a.kind === 'melee' || a.kind === 'lunge') c.audio.play(this.def.kind === 'wolf' ? 'bite' : this.def.kind === 'golem' ? 'swing_heavy' : 'swing', this, this.tone); const from = { x: this.x + Math.sin(this.yaw) * 0.8, y: this.y + 1.4 * this.def.scale, z: this.z + Math.cos(this.yaw) * 0.8 }, lead = Math.min(0.5, this.distTo(p) / (a.speed ?? 20)) * 0.55, aim = new THREE.Vector3(p.x + p.velX * lead * 0.5 - from.x, p.y + 1.05 - from.y, p.z + p.velZ * lead * 0.5 - from.z);
    if (a.kind === 'proj') { const arrow = !this.def.undead; if (arrow) aim.y += this.distTo(p) * 0.035; c.combat.shoot({ ...from, dir: aim.normalize(), speed: a.speed!, dmg: a.dmg, foe: true, arrow, color: col, status: a.status, r: arrow ? 0.15 : 0.24, by: this }); c.audio.play(arrow ? 'shoot' : 'hushbolt', this); }
    if (a.kind === 'volley') { const n = 7; for (let i = 0; i < n; i++) { const d = aim.clone().normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (n - 1) / 2) * 0.2); c.combat.shoot({ ...from, dir: d, speed: a.speed!, dmg: a.dmg, foe: true, color: col, r: 0.26, status: 'chill', by: this }); } c.audio.play('hushbolt', this); }
    if (a.kind === 'slam' && !a.hitEnd) { const [x, z] = this.slamAt; c.audio.play('slam', this); c.shake(0.5); c.world.particles.emit({ x, y: this.y + 0.2, z, n: 34, spread: a.radius! * 0.6, vel: 3, up: 3, life: 0.9, size: 0.5, grow: 2, kind: 2, color: a.color ?? 0x9a8a72, alpha: 0.5 }); if (Math.hypot(p.x - x, p.z - z) < a.radius! && p.y - this.y < 1.2 && c.phys.los(x, this.y + 1, z, p.x, p.y + 1, p.z)) p.receive({ dmg: a.dmg, crit: false, from: { x, z }, knock: a.knock ?? 7, blow: blowOf(a), heavy: true, attacker: this }); }
    if (a.kind === 'blink') { c.audio.play('slam', this); c.shake(0.6); c.world.particles.emit({ x: this.x, y: this.y + 0.4, z: this.z, n: 60, vel: 6, life: 0.8, size: 0.4, color: 0xa07aff, glow: 1 }); if (this.distTo(p) < a.radius! && c.phys.los(this.x, this.y + 1, this.z, p.x, p.y + 1, p.z)) p.receive({ dmg: a.dmg, crit: false, from: this, knock: 9, blow: blowOf(a), heavy: true, attacker: this }); }
    if (a.kind === 'ring') { c.audio.play('toll', this); c.shake(0.6); c.combat.ring(this.x, this.y, this.z, a.radius!, this.def.id === 'regent' ? 11 : 9, a.dmg, true, col, undefined, this); if (this.phase === 3) c.combat.later(0.72, () => { if (!this.dead) { c.audio.play('toll', this); c.combat.ring(this.x, this.y, this.z, a.radius!, 11, a.dmg, true, col, undefined, this); } }); }
    if (a.kind === 'summon') { c.audio.play(this.def.kind === 'wolf' ? 'howl' : 'summon', this); this.onSummon?.(this); }
  }
  onSummon: ((e: Enemy) => void) | null = null;
  /** Applies a blow whose damage Combat has already worked out. */
  takeHit(h: Hit): boolean {
    if (this.dead) return false; const c = this.ctx; this.barT = 6; if (this.asleep) this.rouse(); if (!this.hostile) this.provoke(); this.brain.alert(true);
    if (h.guarded) { c.audio.play('block', this); c.world.particles.emit({ x: this.x + Math.sin(this.yaw) * 0.6, y: this.y + 1.1, z: this.z + Math.cos(this.yaw) * 0.6, n: 10, vel: 3, life: 0.3, size: 0.11, kind: 1, color: 0xffe0a0, glow: 1 }); this.anim?.play('Block_Hit', { upper: true, dur: 0.35 }); c.number(this.x, this.y + this.height + 0.2, this.z, 'Guarded', 'dim'); }
    else { this.lit(GLINT); c.audio.play(this.def.kind === 'golem' ? 'hit_stone' : this.def.undead ? 'hit_bone' : 'hit', this, h.crit ? 1.25 : 1); if (h.crit) c.audio.play('crit', this); c.combat.strikeFx(this, h); }
    this.hp -= h.dmg; const y = this.y + this.height + 0.15; if (h.dmg > 0) { const el = !!h.elem && h.elem >= (h.phys ?? 0) * 0.4; c.number(this.x, y, this.z, String(Math.round(h.dmg)), h.crit ? 'crit' : el ? 'el' : 'hit', el ? h.color : undefined, h.aff === 'weak'); }
    if (!h.guarded) { const dx = this.x - h.from.x, dz = this.z - h.from.z, l = Math.hypot(dx, dz) || 1, m = (h.knock * 1.6) / (0.6 + this.def.posture / 70); const ux = dx / l + (h.at?.dx ?? 0) * 0.45, uz = dz / l + (h.at?.dz ?? 0) * 0.45, ul = Math.hypot(ux, uz) || 1; this.push((ux / ul) * m, (uz / ul) * m); this.jolt(ux, uz, (h.heavy || h.crit ? 1.25 : 0.75) * (this.attack ? 0.5 : 1)); if (this.anim) this.anim.stop = h.heavy || h.crit ? 0.09 : 0.05; }
    if (this.hp <= 0) { this.fell = this.facing(h.from) < 0; this.die(); return true; } if (h.posture) this.strain(h.posture);
    if (!this.broken && !h.guarded) { if (this.stagger <= 0 && !this.attack && this.anim && this.def.posture < 100) { this.anim.play(h.heavy && this.facing(h.from) > -0.2 ? 'Hit_B' : 'Hit_A', { dur: 0.4, fade: 0.04 }); this.stagger = 0.24; } else if (this.dog && !this.def.boss) { this.attack = null; this.stagger = Math.max(this.stagger, 0.3); } }
    if (this.def.id === 'regent') { const f = this.hp / this.maxHp, ph = f < 0.34 ? 3 : f < 0.67 ? 2 : 1; if (ph > this.phase) { this.phase = ph; this.onPhase?.(ph); } } return true;
  }
  onPhase: ((p: number) => void) | null = null; onProvoke: ((e: Enemy) => void) | null = null; onDeath: ((e: Enemy) => void) | null = null; private flash = 0; private lit(k: number) { if (this.model) this.model.flash = Math.max(this.model.flash, k); else this.flash = Math.max(this.flash, k); }
  provoke() { this.hostile = true; this.onProvoke?.(this); }
  /** Struck from behind, and so falling on the face. */
  private fell = false;
  die() { if (this.dead) return; this.dead = true; this.ctx.audio.quiet(this); if (this.model) { this.model.living!.grounded = false; this.model.living!.look = null; } this.engaged = false; this.broken = false; this.pressure = this.weakT = 0; this.open.clear(); this.hp = 0; this.attack = null; this.swinging = false; this.body.teleport(this.x, this.y, this.z); this.anim?.play(this.def.undead && this.def.id !== 'regent' && this.def.id !== 'hollow' ? 'Death_C_Skeletons' : this.def.boss || this.fell ? 'Death_B' : 'Death_A', { hold: true, fade: 0.08, dur: this.def.boss ? 2.4 : this.fell || this.def.undead ? 1.5 : 1 }); this.ctx.audio.play(this.def.undead ? 'bones' : this.def.kind === 'wolf' ? 'yelp' : this.def.kind === 'golem' ? 'slam' : 'death', this); this.onDeath?.(this); }
  dispose() { super.dispose(); this.dog?.mats.forEach(m => m.dispose()); if (this.glow) { this.glow.dispose(); this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh) m.geometry.dispose(); }); } }
  /** Busy with something from before, its weapon put by. */
  private lost = false;
  private anims(v: number, dt: number) {
    if (this.dog) { const a = this.dog.act, run = clamp((v - 3) / 3), walk = clamp(v / 1.2) * (1 - run); const s = (x: THREE.AnimationAction, w: number) => x.setEffectiveWeight(lerp(x.getEffectiveWeight(), w, 1 - Math.exp(-10 * dt))); s(a.Run, run); s(a.Walk, walk); s(a.Survey, 1 - run - walk); a.Run.timeScale = clamp(v / 6, 0.5, 1.6); a.Walk.timeScale = clamp(v / 1.5, 0.6, 2.4); return; }
    const d = this.def, w: Record<string, number> = {}, p = this.ctx.player, L = this.model!.living!, dist = this.distTo(p), habit = MANNERISMS && !this.engaged && this.hostile && d.id === 'drowned' && this.brain.state === 'idle' ? HABITS[Math.floor(this.own * HABITS.length)] : '', idle = habit ? habit : d.idle && (this.engaged || d.idle === 'Unarmed_Idle') ? d.idle : this.engaged ? 'Idle_Combat' : this.own < 0.4 ? 'Idle_B' : 'Idle', walk = d.walk ?? 'Walking_A', still = clamp(1 - v / 0.9), run = clamp((v - 2.2) / 1.4), gait = d.id === 'hollow' || d.kind === 'golem' || (d.undead && this.own < 0.35) ? 'Running_B' : 'Running_A';
    L.near = dist < 32; L.grounded = !this.asleep && this.wake <= 0 && this.body.grounded; L.look = !p.dead && !this.broken && (this.engaged || (this.hostile && this.brain.state === 'investigate')) ? this.eye.set(p.x, p.y + 1.45, p.z) : null;
    if (!!habit !== this.lost) { this.lost = !!habit; const h = this.model!.weapon(); if (h) h.visible = !habit; this.model!.wear('put by', habit ? d.r! : null, 'chest', [0.1, 0.28, -0.36], { dir: [-0.5, -0.85, 0], edge: [-0.85, 0.5, 0] }, 0.8); }
    w[idle] = still; const a = this.engaged ? angleDelta(this.yaw, Math.atan2(this.vx, this.vz)) : 0, f = Math.cos(a), side = Math.sin(a), go = 1 - still; if (f < -0.35) { w.Running_Back = run * go * f * f; w.Walking_Backwards = (1 - run) * go * f * f; } else { w[walk] = (1 - run) * go * f * f; w[gait] = (w[gait] ?? 0) + run * go * f * f; } if (Math.abs(side) > 0.1) w[side > 0 ? 'Running_Strafe_Left' : 'Running_Strafe_Right'] = go * side * side;
    if (v < 0.15) this.anim!.loco({ [idle]: 1 }, 0, idle); else this.anim!.loco(w, cadence(w, v, d.scale), idle);
  }
  render(alpha: number, dt: number) {
    super.render(alpha, dt);
    if (this.dog) { const g = this.dog.g, s = this.attack, p = this.ctx.player, howl = s?.a.kind === 'summon' ? 1 : 0; this.neck!.before(); this.dog.mixer.update(this.dead ? 0 : dt * (1 - this.slow));  g.position.y = this.hopNow; g.rotation.x = this.leanNow; if (dt) this.neck!.after(dt, this.dead ? { dead: 1 } : { howl, slump: this.stagger > 0 && (this.broken || this.limp) ? 1 : 0, coil: s && !howl && s.t < s.a.hitAt * 0.8 ? 1 : 0, snap: s && !howl && s.t >= s.a.hitAt * 0.8 && s.t < (s.a.hitEnd ?? s.a.hitAt + 0.15) ? 1 : 0, stalk: this.engaged && !s && this.stagger <= 0 ? 1 : 0 }, this.engaged && !p.dead ? this.eye.set(p.x, p.y + 1, p.z) : null); if (this.dead) { g.rotation.z = dampAngle(g.rotation.z, 1.5, 6, dt); g.position.y = 0.12; } this.flash = Math.max(0, this.flash - dt * FADE); const st = this.status[0]; for (const m of this.dog.mats) { m.emissive.setHex(this.flash > 0 ? 0xffe8d0 : st ? parseInt(STATUS[st.id].color.slice(1), 16) : 0); m.emissiveIntensity = this.flash > 0 ? this.flash : 0.3; } }
    if (this.glow) (this.mood === null ? this.glow.color.setRGB(2.6, 1.5, 0.5) : this.glow.color.setHex(this.mood).multiplyScalar(2.4)).multiplyScalar(this.dead ? 0.05 : 0.7 + 0.3 * Math.sin(this.ctx.time * 3)); if (this.dead && this.deadT > 3.4) this.root.position.y -= (this.deadT - 3.4) * 0.5; void wolfMat;
  }
}
