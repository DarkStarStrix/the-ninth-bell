import type { Game } from '../core/Game';
import type { NPC } from '../entities/NPC';
import { viewOf } from '../data/dialogue';
import { NPCS, type NpcPost } from '../data/npcs';
import { SCENES } from '../data/scenes';
import type { SceneDef } from '../data/stage';

const REST = 20, CLEAR = 14, BLUE = 0x9fc4ff;
/** Opens the scenes in src/data/scenes.ts when their moment comes, and keeps people who move with the story at their posts. */
export class Story {
  private id = ''; private t = 0; private rest = 0; private at = new Map<string, NpcPost | null>();
  constructor(private g: Game) {}
  private get v() { return viewOf(this.g.save); }
  /** Called a few times a second while the player is up and about. */
  tick(dt: number) {
    this.posts(); this.rest = Math.max(0, this.rest - dt); const s = this.rest > 0 ? null : this.next(); if (!s) { this.id = ''; return; }
    if (s.id !== this.id) { this.id = s.id; this.t = s.wait ?? 1; } if (!this.quiet()) { this.t = Math.max(this.t, 0.75); return; }
    if ((this.t -= dt) <= 0) this.play(s);
  }
  private quiet() { const g = this.g, p = g.player; return g.calm && !g.save.world.flags.lesson_at && !g.enemies.some(e => e.active && !e.dead && !e.asleep && e.hostile && e.distTo(p) < CLEAR); }
  private ready(s: SceneDef) { const v = this.v; return (s.after || !v.flag('ending')) && (!s.zone || s.zone === this.g.world.zone) && s.when(v); }
  private next() { const p = this.g.player; return SCENES.find(s => { if (!this.ready(s)) return false; if (!s.near) return true; const o = this.g.stage.find(s.near.at); return !!o && Math.hypot(o.x - p.x, o.z - p.z) < s.near.r && (s.near.r > 20 || Math.abs(o.y - p.y) < 4); }) ?? null; }
  /** The flags go up first, so that a scene left half way, or a save made during it, can neither repeat nor block anything. */
  play(s: SceneDef) {
    this.id = ''; this.rest = REST; for (const f in s.sets) this.g.flag(f, s.sets[f]); const n = this.g.npcs.find(q => q.id === s.talk && !q.hidden && q.zone === this.g.world.zone);
    this.g.talk(s.talk, n, { name: s.name, title: s.title, pitch: s.pitch, open: s.open, skip: true, then: () => { this.rest = REST; this.posts(); } });
  }
  /** The player speaks to someone who has a scene waiting: it opens now. */
  meet(n: NPC) { const s = SCENES.find(q => q.talk === n.id && this.ready(q)); if (s) this.play(s); return !!s; }
  // ---------- people who move with the story
  private posts() {
    const g = this.g, v = this.v, z = g.world.zone; for (const d of NPCS) {
      if (!d.posts) continue; const n = g.npcs.find(q => q.id === d.id); if (!n || n.talking) continue; const L = v.flag('ending') ? d.posts.filter(q => q.after) : d.posts, fit = L.filter(q => q.if(v)), to = fit.find(q => q.zone === z) ?? null; if (this.at.has(d.id) && this.at.get(d.id) === to) continue;
      const o = to && g.stage.find(to.at); if (to && !o) continue; if (!n.hidden && n.zone === z) this.fade(n); this.at.set(d.id, to); n.hidden = !to; if (to && o) n.post(z, o.x, o.y, o.z, to.yaw);
    }
  }
  private fade(n: NPC) { this.g.world.particles.emit({ x: n.x, y: n.y + 0.7, z: n.z, n: 46, spread: 0.35, up: 0.9, life: 2, size: 0.1, color: BLUE, glow: 1 }); }
  /** A save has been entered. */
  reset() { this.at.clear(); this.id = ''; this.rest = 4; for (const d of NPCS) if (d.posts) { const n = this.g.npcs.find(q => q.id === d.id); if (n) n.hidden = true; } }
}
