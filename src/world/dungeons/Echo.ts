import * as THREE from 'three';
import { MeshKit } from '../MeshKit';
import { clamp, damp } from '../../core/math';
import type { Game } from '../../core/Game';
import type { LightSpec } from '../Builder';
import type { Stage } from './Stage';
import type { Flags } from './types';

/** The four notes the roots know, low to high, then the odd one out. Each has a pitch, a colour and a number of cut bars, so any one sense is enough. */
export const NOTES = [{ hz: 293.66, color: 0xff6048, bars: 1 }, { hz: 440, color: 0x4fe6d2, bars: 2 }, { hz: 698.46, color: 0xb68cff, bars: 3 }, { hz: 523.25, color: 0xcfe6ff, bars: 4 }] as const;
/** How long a struck note stays with whoever struck it. */
export const HOLD = 14;
interface Chime { x: number; y: number; z: number; n: number; lit: number; swing: number; bar: THREE.Object3D; mat: THREE.MeshStandardMaterial; quiet?: boolean }
interface Curtain { id: string; x: number; y: number; z: number; ry: number; w: number; need: number[]; awake: number[]; open: number; halves: THREE.Object3D[]; knots: { m: THREE.MeshBasicMaterial; o: THREE.Object3D; n: number; y: number }[]; col: { c: ReturnType<Stage['p']['phys']['box']> | null }; hum: ReturnType<Game['audio']['hum']> | null; shiver: number; from?: (x: number, z: number) => boolean; told?: boolean }

/** Chimes that can be struck, notes that can be carried, and curtains of root that open for the right one. */
export class Echo {
  readonly chimes: Chime[] = []; readonly curtains: Curtain[] = []; carry: { n: number; left: number } | null = null; /** The last notes struck, newest last. */ tune: number[] = [];
  /** How fast a carried note fades at a place: 1 in good air. */ air: (x: number, z: number) => number = () => 1; onStrike: ((c: Chime, g: Game) => void) | null = null; onOpen: ((id: string, g: Game) => void) | null = null;
  private halo: THREE.Mesh; private motes = new THREE.Group(); private light: LightSpec; private near = 0; private still = 0;
  constructor(private st: Stage) {
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 56).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, k: { value: 1 } }, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; uniform vec3 c; uniform float k; void main(){ float a=atan(q.x,q.y)/6.2832+.5; gl_FragColor=vec4(c*(a<k?1.5:.12),1.); }' }));
    this.halo.layers.set(1); this.halo.renderOrder = 4; this.halo.visible = false; this.halo.frustumCulled = false; st.put(this.halo); const g = new THREE.SphereGeometry(0.07, 8, 6); for (let i = 0; i < 4; i++) this.motes.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial())); this.motes.visible = false; st.put(this.motes); this.light = st.light(0, -99, 0, 0xffffff, 0, 9, { live: true });
  }
  /** A stone bar hung between two roots. `quiet` ones are found, not shown: they do not glow until struck. */
  chime(x: number, z: number, n: number, ry = 0, quiet = false) {
    const st = this.st, y = st.y(x, z), N = NOTES[n], k = st.kit(x, z), R = 0x5a4334, c = Math.cos(ry), s = Math.sin(ry), at = (a: number, h: number, b = 0): [number, number, number] => [x + a * c + b * s, y + h, z - a * s + b * c];
    k.limb([at(-0.95, -0.3), at(-0.86, 1.1, 0.12), at(-0.55, 2.35), at(0.15, 2.72)], 0.19, 0.09, 7, R); k.limb([at(0.95, -0.3), at(0.9, 1.2, -0.12), at(0.5, 2.3), at(-0.15, 2.66)], 0.17, 0.08, 7, R); k.cyl(x, y - 0.05, z, 1.15, 1, 0.12, 9, 0x6f6a62, { jit: 0.1 });
    const b = new MeshKit(300 + n), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: N.color, emissiveIntensity: 0.1 }), h = 1.75 - n * 0.16; b.box(0, -0.45 - h, 0, 0.42, h, 0.2, 0xb8b2a4, { taper: -0.12, jit: 0.02 }); b.cyl(0, -0.5, 0, 0.018, 0.018, 0.5, 5, 0x3a3028); const bar = new THREE.Group(), m = new THREE.Mesh(b.build(), mat); m.castShadow = true; bar.add(m);
    const e = new MeshKit(301); for (let i = 0; i < N.bars; i++) for (const q of [-1, 1]) e.box(0, -0.45 - h * 0.5 - (N.bars - 1) * 0.1 + i * 0.2 - 0.04, q * 0.11, 0.26, 0.075, 0.02, 0xffffff); bar.add(new THREE.Mesh(e.build(), new THREE.MeshBasicMaterial({ color: new THREE.Color(N.color).multiplyScalar(quiet ? 0.5 : 1.5) }))); bar.position.set(st.ox + x, y + 2.62, z); bar.rotation.y = ry; st.put(bar);
    const q: Chime = { x: st.ox + x, y: y + 1.2, z, n, lit: 0, swing: 0, bar, mat, quiet }; this.chimes.push(q); st.p.phys.box(st.ox + x, y + 1.2, z, 0.3, 1.2, 0.2, ry); for (const w of [-0.9, 0.9]) st.p.phys.cylinder(st.ox + x + w * c, y + 1, z - w * s, 0.2, 1); if (!quiet) st.light(x, y + 1.6, z, N.color, 7, 8);
    let g0: Game | null = null; const hit = () => g0 && this.strike(q, g0); this.wire.push(g => (g0 = g)); st.b.thing('use', `chime_${this.chimes.length}`, st.ox + x, y + 1.2, z, 2.1, { label: () => 'Strike the chime', use: () => { g0?.player.gesture('Interact', 0.4); hit(); }, struck: hit }); return q;
  }
  private wire: ((g: Game) => void)[] = [];
  /** A curtain across a passage. `ry` is the way the passage runs. With no notes, it is opened from the side for which `from` holds. */
  curtain(id: string, x: number, z: number, ry: number, w: number, need: number[], from?: (x: number, z: number) => boolean) {
    const st = this.st, y = st.y(x, z), H = Math.min(6, st.f.roof(x, z) - y + 0.3), halves: THREE.Object3D[] = [], knots: Curtain['knots'] = [], c = Math.cos(ry), s = Math.sin(ry); w += 0.9;
    for (const side of [-1, 1]) { const k = new MeshKit(320 + side), n = Math.round(w * 1.5); for (let i = 0; i < n; i++) { const a = -side * (w / 2) * ((i + 0.5) / n), d = (k.rnd() - 0.5) * 0.5, j = () => (k.rnd() - 0.5) * 0.9; k.limb([[a + j(), H, d], [a + j() * 0.7, H * 0.68, -d], [a + j() * 0.7, H * 0.36, d * 0.8], [a + j(), -0.4, -d]], 0.24, 0.11, 6, i % 3 ? 0x503a2e : 0x6a4c3a); } for (let i = 0; i < 4; i++) { const h = H * (0.14 + i * 0.22); k.limb([[side * 0.2, h, 0.25], [-side * w * 0.22, h + 0.4, -0.3], [-side * w * 0.52, h - 0.1, 0.1]], 0.12, 0.07, 6, 0x6a4c3a); }
      const m = st.moving(k, x + side * (w / 2) * c, y, z - side * (w / 2) * s, ry); m.castShadow = true; halves.push(st.put(m)); }
    need.forEach((n, i) => { const N = NOTES[n], o = new THREE.Group(), k = new MeshKit(330), e = new MeshKit(331), off = (i - (need.length - 1) / 2) * 1.5; k.cyl(0, 0, -0.42, 0.62, 0.62, 0.84, 9, 0x7a5a44, { rx: Math.PI / 2, jit: 0.12 }); for (let j = 0; j < N.bars; j++) for (const q of [-1, 1]) e.box(0, -0.08 + (j - (N.bars - 1) / 2) * 0.24, q * 0.46, 0.5, 0.11, 0.05, 0xffffff); const m = new THREE.MeshBasicMaterial({ color: N.color }); const stone = new THREE.Mesh(k.build(), st.b.kitMat); o.add(stone, new THREE.Mesh(e.build(), m)); o.position.set(st.ox + x + off * c, y + 1.75, z - off * s); o.rotation.y = ry; st.put(o); knots.push({ m, o, n, y: y + 1.75 }); });
    const q: Curtain = { id, x: st.ox + x, y, z, ry, w, need, awake: need.map(() => 0), open: 0, halves, knots, col: { c: st.p.phys.box(st.ox + x, y + 2.5, z, w / 2, 3, 0.35, ry) }, hum: null, shiver: 0, from }; this.curtains.push(q);
    if (from) st.b.thing('use', id, st.ox + x, y + 1.2, z, 3.2, { label: () => (q.col.c && this.g && from(this.g.player.x - st.ox, this.g.player.z) ? 'Loosen the roots' : null), use: () => this.g && this.free(q, this.g) }); return q;
  }
  private g: Game | null = null;
  strike(c: Chime, g: Game) {
    if (c.lit > 0.75) return; const N = NOTES[c.n]; c.lit = 1; c.swing = 1; g.audio.play(`chime:${N.hz}`, c); g.world.particles.emit({ x: c.x, y: c.y, z: c.z, n: 26, vel: 3, life: 1, size: 0.14, color: N.color, glow: 1 }); g.world.particles.emit({ x: c.x, y: c.y, z: c.z, n: 1, life: 0.5, size: 2.4, grow: 2, color: N.color, glow: 1, alpha: 0.5 });
    this.carry = { n: c.n, left: HOLD }; this.tune = [...this.tune, c.n].slice(-8); if (!g.save.world.flags.tip_echo) { g.save.world.flags.tip_echo = 1; g.hud.hint('The note stays with you for a while. The roots are listening for it.', 6); } this.onStrike?.(c, g);
  }
  drop(g: Game) { this.carry = null; g.audio.carry(0); }
  /** Opens for good. */
  release(id: string, g: Game) { const q = this.curtains.find(c => c.id === id); if (q) this.free(q, g); }
  private free(q: Curtain, g: Game) {
    if (!q.col.c) return; const { phys } = this.st.p; phys.remove(q.col.c); q.col.c = null; phys.step(); g.world.refreshNav(q.x, q.z); q.hum?.stop(); q.hum = null; g.flag(q.id); g.audio.play('gate', q); g.shake(0.25); const col = NOTES[q.need.at(-1) ?? 0].color; g.world.particles.emit({ x: q.x, y: q.y + 1.8, z: q.z, n: 50, spread: 1.4, vel: 2, life: 1.6, size: 0.14, color: col, glow: 1 }); g.world.particles.emit({ x: q.x, y: q.y + 2.5, z: q.z, n: 24, spread: 1.6, vel: 1, life: 1.6, size: 0.4, grow: 1.6, kind: 2, color: 0x5a4a3a, alpha: 0.4 }); this.onOpen?.(q.id, g); g.autosave();
  }
  restore(f: Flags) { for (const q of this.curtains) if (f[q.id]) { if (q.col.c) { this.st.p.phys.remove(q.col.c); q.col.c = null; } q.open = 1; this.pose(q); } }
  leave(g: Game) { g.audio.dead(0); for (const q of this.curtains) { q.hum?.stop(); q.hum = null; } this.drop(g); }
  /** Rules. */
  update(dt: number, g: Game) {
    this.g = g; for (const f of this.wire) f(g); const p = g.player, c = this.carry, fade = this.air(p.x - this.st.ox, p.z); g.audio.dead(clamp((fade - 1) / 2)); if (p.dead) this.carry = null;
    if (c && (c.left -= dt * fade) <= 0) { this.drop(g); g.audio.play('blink'); g.world.particles.emit({ x: p.x, y: p.y + 1.1, z: p.z, n: 16, spread: 0.4, vel: 0.6, life: 0.9, size: 0.1, color: NOTES[c.n].color, glow: 1 }); } if (this.carry) g.audio.carry(0.35 + 0.65 * (c!.left / HOLD));
    let by: Curtain | null = null;
    for (const q of this.curtains) {
      for (let i = 0; i < q.need.length; i++) q.awake[i] -= dt; q.shiver = Math.max(0, q.shiver - dt); const d = Math.hypot(p.x - q.x, p.z - q.z); if (!q.col.c || Math.abs(p.y - q.y) > 4) { continue; }
      if (q.need.length && d < 15 ) { q.hum ??= g.audio.hum(NOTES[q.need[0]].hz, { x: q.x, y: q.y + 1.6, z: q.z }); q.hum.vol(clamp(1 - d / 14) * 0.55); } else if (q.hum) { q.hum.stop(); q.hum = null; }
      if (d < q.w / 2 + 2.2 && q.need.length) { by = q; if (this.carry) { const i = q.need.findIndex((n, j) => n === this.carry!.n && q.awake[j] <= 0); if (i >= 0) { q.awake[i] = q.need.length > 1 ? 24 : 1; this.drop(g); q.knots[i].o.scale.setScalar(1.5); g.audio.play(`chime:${NOTES[q.need[i]].hz}`, q); if (q.awake.every(a => a > 0)) this.free(q, g); else g.hud.hint('One mouth is awake. It will not stay awake for long.', 4); } else if (q.shiver <= 0 && !q.need.includes(this.carry.n)) { q.shiver = 1.4; g.audio.play(`sour:${NOTES[this.carry.n].hz}`, q); } } }
    }
    if (by && by === this.last && !this.carry) { this.still += dt; if (this.still > 3.5 && !by.told && g.combat.inCombat <= 0) { by.told = true; g.hud.hint(by.need.length > 1 ? 'Two marks, two notes. It wants to hear both before the first one fades.' : 'The roots hum one note, over and over. Bring them the chime cut with the same marks.', 6); } } else this.still = 0; this.last = by;
  }
  private last: Curtain | null = null;
  private pose(q: Curtain) { const o = q.open, e = o * o * (3 - 2 * o), j = q.shiver > 0 ? Math.sin(q.shiver * 40) * 0.03 * q.shiver : 0; q.halves.forEach((h, i) => { h.scale.x = 1 - e * 0.84 + j; h.rotation.y = q.ry + (i ? -1 : 1) * e * 0.35; }); q.knots.forEach((k, i) => { const s = damp(k.o.scale.x, 1 - e * 0.999, 5, 0.016); k.o.scale.setScalar(Math.max(0.001, s)); k.o.visible = e < 0.95; k.o.position.y = k.y + e * 2.2; k.m.color.setHex(NOTES[k.n].color).multiplyScalar(q.awake[i] > 0 ? 3.2 : 1.1 + 0.35 * Math.sin(this.near * 2.4)); }); }
  /** Picture. */
  tick(dt: number, t: number) {
    this.near = t; for (const c of this.chimes) { c.lit = Math.max(0, c.lit - dt * 0.5); c.swing = Math.max(0, c.swing - dt * 0.4); c.mat.emissiveIntensity = (c.quiet ? 0.02 : 0.12) + c.lit * 1.6; c.bar.rotation.x = Math.sin(t * 7) * 0.3 * c.swing + (c.quiet ? 0 : Math.sin(t * 1.1 + c.x) * 0.025); }
    for (const q of this.curtains) { if (!q.col.c && q.open < 1) q.open = Math.min(1, q.open + dt * 0.75); if (q.open < 1 || q.knots[0]?.o.visible) this.pose(q); }
    const p = this.g?.player, c = this.carry, on = !!(p && c); this.halo.visible = this.motes.visible = on; this.light.power = damp(this.light.power, on ? 10 : 0, 6, dt); if (!p) return; const r = p.root.position; this.light.x = r.x; this.light.y = r.y + 1.5; this.light.z = r.z; if (!c) return;
    const N = NOTES[c.n], k = c.left / HOLD, u = (this.halo.material as THREE.ShaderMaterial).uniforms; this.light.color = N.color; (u.c.value as THREE.Color).setHex(N.color); u.k.value = k; this.halo.position.set(r.x, this.st.p.phys.groundAt(r.x, r.z) + 0.08, r.z); this.motes.position.copy(r); this.motes.children.forEach((m, i) => { const a = t * 2.2 + (i / N.bars) * 6.283; m.visible = i < N.bars; m.position.set(Math.cos(a) * 0.62, 1.15 + Math.sin(t * 2.6 + i) * 0.14, Math.sin(a) * 0.62); ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(N.color).multiplyScalar(0.8 + 1.8 * k); });
  }
}
