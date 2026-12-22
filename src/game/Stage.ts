import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { NPC } from '../entities/NPC';
import type { Beat, Mark, Place, Shot } from '../data/stage';
import { BELLS, LOC } from '../data/locations';

export interface Spot { x: number; y: number; z: number; /** Height of the eyes above y. */ h: number }
/** Finds places by name, and carries out what a scene asks for: camera, standing places, sound, light and pauses. */
export class Stage {
  private moved = new Map<NPC, { hidden: boolean; talking: boolean; back: () => void }>();
  constructor(private g: Game) {}
  /** Where a named place is in the zone the player is in, or null. */
  find(p: Place): Spot | null {
    const g = this.g, W = g.world, spot = (x: number, z: number, y = this.floor(x, z), h = 1): Spot => ({ x, y, z, h }); if (Array.isArray(p)) return spot(p[0], p[1]); if (typeof p === 'object') { const o = this.find(p.of); return o && spot(o.x + (p.x ?? 0), o.z + (p.z ?? 0)); }
    if (p === 'player') return { x: g.player.x, y: g.player.y, z: g.player.z, h: 1.1 }; if (p === 'bell') { const b = W.zone === 'vale' ? [...BELLS].sort((a, c) => Math.hypot(a.x - g.player.x, a.z - g.player.z) - Math.hypot(c.x - g.player.x, c.z - g.player.z))[0] : undefined; return b ? this.find(b.id) : null; }
    if (p === 'entry' || p === 'boss') { const i = W.here; return !i ? null : p === 'entry' ? spot(i.entry[0], i.entry[1]) : spot(i.boss[0], i.boss[1]); }
    const n = g.npcs.find(q => q.id === p); if (n) return n.zone === W.zone && !n.hidden ? { x: n.x, y: n.y, z: n.z, h: n.headY * 0.86 } : null; const e = g.enemies.find(q => !q.dead && (q.unique === p || q.def.id === p)); if (e) return { x: e.x, y: e.y, z: e.z, h: 1.6 };
    const t = W.things.find(q => q.id === p); if (t) return { x: t.x, y: t.y, z: t.z, h: 0.8 }; const l = W.zone === 'vale' ? LOC[p] : undefined; return l ? spot(l.x, l.z) : null;
  }
  /** The surface to stand on, bridges and stairs included. */
  floor(x: number, z: number) { const g = this.g, own = g.world.here?.floor?.(x, z); if (own !== undefined) return own; const low = g.phys.groundAt(x, z); return g.world.here ? low : Math.max(low, low + 12 - g.phys.ray(x, low + 12, z, 0, -1, 0, 14)); }
  /** A camera to one side of something, on whichever side has a clear view. */
  shoot(s: Shot) {
    const g = this.g, p = g.player, o = this.find(s.on); if (!o) return; const r = s.r ?? 2.6, y = o.y + o.h, up = y + (s.up ?? 0.3), a = (Math.hypot(p.x - o.x, p.z - o.z) > 1 ? Math.atan2(p.x - o.x, p.z - o.z) : p.yaw) + (s.turn ?? 0.6); let pos: THREE.Vector3 | null = null;
    for (const d of [0, -1.2, 1, 2, -2, 3]) { const q = new THREE.Vector3(o.x + Math.sin(a + d) * r, up, o.z + Math.cos(a + d) * r); if (g.phys.los(o.x, y, o.z, q.x, q.y, q.z)) { pos = q; break; } }
    g.camera.cine = { pos: pos ?? new THREE.Vector3(o.x + Math.sin(a) * r * 0.5, up + 0.4, o.z + Math.cos(a) * r * 0.5), look: new THREE.Vector3(o.x, y, o.z), k: 1 };
  }
  /** Carries out one beat and returns how long the line should wait. */
  beat(b: Beat | undefined): number {
    if (!b) return 0; const g = this.g; for (const id in b.cast ?? {}) this.stand(id, b.cast![id]); if (b.shot) this.shoot(b.shot);
    if (b.sound) { const f = b.from ? this.find(b.from) : null; g.audio.play(b.sound, f); } if (b.shake) g.shake(b.shake); if (b.glow) { const s = this.find(b.glow.at); if (s) g.world.particles.emit({ x: s.x, y: s.y + s.h, z: s.z, n: b.glow.n ?? 34, spread: 0.6, up: 1.4, life: 1.8, size: 0.1, color: b.glow.color, glow: 1 }); } return b.pause ?? 0;
  }
  private stand(id: string, m: Mark) {
    const g = this.g, n = g.npcs.find(q => q.id === id), o = this.find(m.at); if (!n || !o) return; if (!this.moved.has(n)) this.moved.set(n, { hidden: n.hidden, talking: n.talking, back: n.borrow() });
    const f = typeof m.yaw === 'number' ? null : this.find(m.yaw ?? 'player'), yaw = typeof m.yaw === 'number' ? m.yaw : f ? Math.atan2(f.x - o.x, f.z - o.z) : 0; n.hidden = false; n.post(g.world.zone, o.x, o.y, o.z, yaw, m.pose);
  }
  /** Everyone goes back to where they were. */
  clear() { for (const [n, was] of this.moved) { was.back(); n.hidden = was.hidden; n.talking = false; } this.moved.clear(); }
}
