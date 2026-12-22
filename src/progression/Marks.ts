import * as THREE from 'three';
import type { Ctx } from '../core/Ctx';
import type { Enemy } from '../entities/Enemy';
import { canine } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { marked } from './Scroll';

interface Guest { obj: THREE.Object3D; t: number; dur: number; tick: (k: number, t: number, dt: number) => void; free: () => void }
const TEAL = 0x7fd8cc, HEARTWOOD = 0x8a3a30, BRONZE = 0xe07a2c, GHOST = 0x9fb4c8, RED = 0xff4a3a;
/**
 * Keeper's marks: what a Seal leaves on the page it opened. Each is short, belongs to the foe it came from, and works only while that
 * page is in use. What a mark does teaches nothing and feeds no combo, so none of them can keep itself going.
 */
export class Marks {
  private live: Guest[] = []; private deflects = 0; private tolling = false; /** How often each has shown itself, for checks. */ readonly seen: Record<string, number> = {};
  constructor(private c: Ctx, private p: Player) {}
  private on(k: string) { if (!marked(this.c.save.player, k, !!this.p.arms.element)) return false; return true; }
  private note(k: string) { this.seen[k] = (this.seen[k] ?? 0) + 1; }
  private others(x: number, z: number, r: number, not?: Enemy | null) { return this.c.enemies.filter(e => e !== not && !e.dead && e.active && e.hostile && Math.hypot(e.x - x, e.z - z) < r + e.radius); }
  private add(g: Guest) { g.obj.traverse(o => o.layers.set(1)); this.c.world.scene.add(g.obj); this.live.push(g); }
  update(dt: number) { for (let i = this.live.length - 1; i >= 0; i--) { const g = this.live[i]; g.t += dt; if (g.t >= g.dur) { this.live.splice(i, 1); g.obj.removeFromParent(); g.free(); } else g.tick(g.t / g.dur, g.t, dt); } }
  clear() { for (const g of this.live) { g.obj.removeFromParent(); g.free(); } this.live.length = 0; this.deflects = 0; }
  // ---------- moments in a fight
  hit(e: Enemy, n: number) { if (n % 15 === 0 && this.on('alpha')) this.wolf(e); if (n % 10 === 0 && this.on('precentor')) this.tenth(e); }
  deflect(foe?: Enemy) { if (foe && !foe.dead && this.on('marl') && ++this.deflects % 3 === 0) this.opinion(foe); if (this.on('warden')) this.roots(foe ?? null); }
  /** The Stone Listener has waited long enough. */
  crushed() {
    if (!this.on('guardian')) return; this.note('guardian'); const { c, p } = this; c.audio.play('slam', p, 0.8); c.shake(0.7); for (let i = 0; i < 8; i++) { const a = i * 0.785, x = p.x + Math.sin(a) * 2.6, z = p.z + Math.cos(a) * 2.6; c.combat.fx.spears(x, c.phys.groundAt(x, z) - 1, z, 0.9, a, 0xa39c90, 0.9); }
    for (const e of this.others(p.x, p.z, 5)) { const d = p.distTo(e) || 1; e.push(((e.x - p.x) / d) * 13, ((e.z - p.z) / d) * 13); e.strain(20); if (!e.broken) e.reel(e.def.boss ? 0.6 : 1, ''); }
  }
  chanted() {
    if (!this.on('keysinger')) return; const { c, p } = this, L = this.others(p.x, p.z, 7); if (!L.length) return; this.note('keysinger'); c.audio.play('hushbolt', p, 0.6); c.world.particles.emit({ x: p.x, y: p.y + 1.6, z: p.z, n: 36, vel: 4.5, life: 1.2, size: 0.22, color: 0xb08aff, glow: 1 }); L.forEach((e, i) => { this.still(e, 1.5); if (!i) c.number(e.x, e.y + e.height + 0.9, e.z, 'What was I doing?', 'dim'); });
  }
  broke(e: Enemy) { if (this.tolling || !this.on('regent')) return; this.tolling = true; this.note('regent'); const { c } = this; c.audio.play('toll', e); c.world.particles.emit({ x: e.x, y: e.y + 1.6, z: e.z, n: 50, vel: 8, life: 0.8, size: 0.2, color: 0xa07aff, glow: 1 }); for (const o of this.others(e.x, e.z, 14, e)) this.still(o, 0.9); this.tolling = false; }
  heavy(e: Enemy) {
    if (!this.on('founder')) return; this.note('founder'); const { c } = this, x = e.x, y = e.y, z = e.z; c.audio.play('fire', e, 0.7); c.audio.play('anvil', e, 0.8); c.combat.fx.burst(x, y, z, 2.4, BRONZE); c.world.particles.emit({ x, y: y + 1, z, n: 44, vel: 5, up: 4, life: 1.1, size: 0.24, color: 0xffa040, color2: 0x6a2008, glow: 1, gravity: 10 });
    for (const o of this.others(x, z, 3)) { if (o !== e) c.combat.strike(o, { m: 0.9, e: 0, p: 16, src: 'The Ladle', el: null, magic: true, echo: true, from: { x, z } }); if (!o.dead) o.afflict('burn', 9); }
  }
  executed(e: Enemy) {
    if (!this.on('kinryu')) return; this.note('kinryu'); const { c, p } = this, at = new THREE.Vector3(e.x, e.y + 0.7, e.z); c.combat.fx.dragon(new THREE.Vector3(p.x, p.y + 0.9, p.z), at, 0.95, 0.3); c.audio.play('growl', p, 2.1);
    c.combat.later(0.95, () => { c.audio.play('burst', at, 1.5); c.combat.fx.burst(at.x, at.y - 0.6, at.z, 1.9, 0xffd34d); c.combat.area(at.x, at.y - 0.6, at.z, 2.2, { m: 1.2, e: 0, p: 20, src: 'A Smaller Sun', el: null, echo: true }); });
  }
  // ---------- how they look
  /** Whoever hears it lets the blow it was making go, and waits a breath before the next. */
  private still(e: Enemy, rest: number) { if (e.attack) e.interrupt(); e.brain.rest = Math.max(e.brain.rest, rest); }
  private wolf(e: Enemy) {
    this.note('alpha'); const { c, p } = this, dog = canine(c, 'wolf'), side = Math.random() < 0.5 ? 1 : -1, a = p.yaw + Math.PI - side * 0.7, from = { x: p.x + Math.sin(a) * 2.6, z: p.z + Math.cos(a) * 2.6 }, y0 = p.y; let bit = false; dog.g.scale.multiplyScalar(1.25); c.audio.play('howl', p, 1.25);
    for (const m of dog.mats) { m.transparent = true; m.depthWrite = false; m.opacity = 0; m.color.setHex(GHOST); m.emissive.setHex(0x5a7088); m.emissiveIntensity = 0.9; } dog.act.Run.setEffectiveWeight(1); dog.act.Run.timeScale = 1.5;
    const obj = new THREE.Group(); obj.add(dog.g); const to = { x: e.x, z: e.z }; this.add({ obj, t: 0, dur: 1, free: () => dog.mats.forEach(m => m.dispose()), tick: (_k, t, dt) => { if (!bit && !e.dead) { to.x = e.x; to.z = e.z; } const k = t / 0.5, x = from.x + (to.x - from.x) * k, z = from.z + (to.z - from.z) * k; obj.position.set(x, y0 + Math.max(0, Math.sin(Math.min(1, k) * Math.PI)) * 1.3, z); obj.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); dog.g.rotation.x = k < 1 ? -0.5 * Math.cos(Math.min(1, k) * Math.PI) : 0; dog.mixer.update(dt); const o = 0.62 * Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.6); for (const m of dog.mats) m.opacity = o;
      if (!bit && k >= 0.9) { bit = true; c.audio.play('bite', e); if (!e.dead) c.combat.strike(e, { m: 1.5, e: 0, p: 22, src: 'Her Grudge', el: null, magic: true, echo: true, knock: 5, from: { x: from.x, z: from.z } }); } } });
  }
  private opinion(e: Enemy) {
    this.note('marl'); const { c, p } = this, m = c.assets.mesh('sword_2handed_color'), mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.transparent = true; mat.depthWrite = false; mat.color.setHex(0xff8a7a); mat.emissive.setHex(RED); mat.emissiveIntensity = 0.7; m.material = mat; m.castShadow = false; m.scale.setScalar(1.35); m.rotation.set(Math.PI / 2, 0, 0); m.position.set(0, 0, 0.5);
    const obj = new THREE.Group(), yaw = Math.atan2(e.x - p.x, e.z - p.z), stand = e.radius + 1.3; obj.add(m); obj.position.set(e.x - Math.sin(yaw + 0.5) * stand, e.y + 1.15, e.z - Math.cos(yaw + 0.5) * stand); let cut = false; c.audio.play('swing_heavy', e, 0.8);
    this.add({ obj, t: 0, dur: 0.62, free: () => mat.dispose(), tick: (_k, t) => { const s = Math.min(1, Math.max(0, (t - 0.14) / 0.2)); obj.rotation.set(0, yaw + 0.5 + 1.7 - s * s * (3 - 2 * s) * 3.2, 0); mat.opacity = 0.85 * Math.min(1, t * 12) * Math.min(1, (0.62 - t) * 5); if (!cut && t > 0.24) { cut = true; if (!e.dead) c.combat.strike(e, { m: 1.7, e: 0, p: 34, src: 'A Third Opinion', el: null, magic: true, heavy: true, echo: true, knock: 5, from: obj.position }); } } });
  }
  private roots(foe: Enemy | null) {
    const { c, p } = this, e = this.others(p.x, p.z, 10, foe).sort((a, b) => a.distTo(p) - b.distTo(p))[0]; if (!e) return; this.note('warden'); c.audio.play('bellshrine', p, 1.7); e.root0 = Math.max(e.root0, 2.4); c.number(e.x, e.y + e.height + 0.5, e.z, 'Rooted', 'good'); for (const a of [0, 2.1, 4.2]) c.combat.fx.spears(e.x + Math.sin(a) * e.radius, e.y - 0.5, e.z + Math.cos(a) * e.radius, 0.7, a + Math.PI, HEARTWOOD, 2.2);
  }
  private tenth(e: Enemy) { this.note('precentor'); const { c, p } = this; c.audio.play('handbell', p, 0.7 + (this.p.chain.hits % 40) / 100); c.combat.fx.burst(e.x, e.y + 0.6, e.z, 1.7, TEAL); this.still(e, 0.8); }
}
