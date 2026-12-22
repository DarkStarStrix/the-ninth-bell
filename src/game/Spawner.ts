import { addSeal, sealId } from '../progression/Seals';
import { winTrial, RANKS } from '../progression/Trials';
import { fangOf, type Fang } from '../data/fangs';
import type { Game } from '../core/Game';
import { Enemy } from '../entities/Enemy';
import { Dragon } from '../entities/Dragon';
import { ARENA } from '../data/kinryu';
import { SPAWNS, ENEMIES } from '../data/enemies';
import { dist2 } from '../core/math';
import { foeFor, onJourney } from '../progression/Foes';
import { live } from '../progression/live';
import type { DungeonId } from '../world/dungeons';

const NEAR = 125, FAR = 175, RESPAWN_H = 20, /** For so long after a fall the same foe is worth less, even if a bell has called it back. */ STALE_H = 24;
/** Streams enemy groups in and out around the player, remembers the fallen, and handles summons. */
export class Spawner {
  private live = new Map<string, Enemy[]>(); private t = 0;
  constructor(private g: Game) {}
  private get now() { const w = this.g.save.world; return w.day * 24 + w.hours; }
  private down(k: string) { const t = this.g.save.world.harvested['k:' + k]; return t !== undefined && this.now - t < RESPAWN_H; }
  private allowed(type: string) { return !(this.g.save.world.flags.ending === 1 && ['drowned', 'skeleton', 'singer', 'hollow'].includes(type)); }
  private make(type: string, group: string, key: string | null, x: number, z: number, home: { x: number; z: number; r: number; patrol?: [number, number][] }, unique?: string, asleep = false, again = false) {
    const g = this.g, h = g.save.world.harvested, under = g.world.zone !== 'vale', i = key ? Number(/\d+$/.exec(key.slice((under ? g.world.zone : group).length))?.[0] ?? 0) : -1, worn = again || (!unique && (!key || this.now - (h['t:' + key] ?? -99) < STALE_H)), e = new (type === 'kinryu' || fangOf(type) ? Dragon : Enemy)(g, type, { ...home, group }, unique, { asleep, again: worn, def: onJourney(key && live('foes') ? foeFor(g.save, type, under ? g.world.zone : group, i, !under) : ENEMIES[type], g.save.world.journey ?? 0, i) }); e.spawn(x, z); g.enemies.push(e); if (!this.live.has(group)) this.live.set(group, []); this.live.get(group)!.push(e);
    e.onSummon = s => this.summon(s); e.onDeath = d => { if (key) h['k:' + key] = h['t:' + key] = this.now; g.onKill(d, key === null); }; return e;
  }
  /** A clear spot near (x, z). */
  private spot(x: number, z: number, r: number): [number, number] { const nav = this.g.world.navFor(x); for (let i = 0; i < 24; i++) { const a = Math.random() * 6.283, d = r * (0.35 + Math.random() * 0.65), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (!nav.blocked(px, pz)) return [px, pz]; } return [x, z]; }
  private summon(s: Enemy) {
    const g = this.g, mine = g.enemies.filter(e => !e.dead && e.home.group === s.home.group + '+').length, type = s.def.id === 'alpha' ? 'wolf' : s.def.id === 'regent' && s.phase > 2 ? 'hollow' : 'drowned', n = Math.min(s.def.id === 'regent' && s.phase > 2 ? 1 : 2, 3 - mine);
    for (let i = 0; i < n; i++) { const [x, z] = this.spot(s.x, s.z, 5), e = this.make(type, s.home.group + '+', null, x, z, { x: s.home.x, z: s.home.z, r: s.home.r + 6 }); e.faceTo(g.player.x, g.player.z, 99, 1); if (type !== 'wolf') { e.asleep = true; e.rouse(); } e.brain.alert(false); g.world.particles.emit({ x, y: e.y + 0.4, z, n: 24, spread: 0.5, up: 2.4, life: 1, size: 0.3, color: type === 'wolf' ? 0x8a8070 : 0xa07aff, glow: type === 'wolf' ? 0 : 1 }); }
  }
  /** A trial never runs the unique-kill path. A rest cancels an unfinished attempt. */
  callFang(f: Fang, rank = 0) {
    const g = this.g, group = 'dragon_' + f.zone;
    if (this.live.get(group)?.some(e => !e.dead) || g.world.zone !== f.zone) return;
    this.drop(group);
    const d = this.make(f.id, group, null, f.ox, 0, { x: f.ox, z: 0, r: 7 }, rank ? undefined : f.id, false, rank > 0) as Dragon;
    if (rank) d.onDeath = () => {
      if (!winTrial(g.save.player, f.id, rank, d.battleTime)) return;
      const first = addSeal(g.save.player, sealId(f.keeper, 'trial' + rank));
      if (first) {
        g.bus.emit('toast', { text: f.name + ' · a free Seal for the smith or scroll', kind: 'quest', icon: 'wax-seal' });
        g.give('hush_shard', 1);
      }
      g.give('iron_ore', 1 + rank); g.gold(30 * rank);
      g.bus.emit('banner', { title: RANKS[rank - 1] + ' · ' + f.name, sub: d.battleTime.toFixed(1) + ' s · Bell Trial cleared' });
      g.autosave();
    };
    return d;
  }
  /** The dragon for someone who has already fought it: at rest where they left it, or ready to be fought again. */
  spawnKinryu(calm: boolean) {
    const existing = this.live.get('belfry_dragon')?.[0];
    if (existing instanceof Dragon) return existing;
    const e = this.make('kinryu', 'belfry_dragon', null, ARENA.x, ARENA.z, { x: ARENA.x, z: ARENA.z, r: 7 }, 'kinryu', false, this.g.save.world.defeated.includes('kinryu')) as Dragon; if (calm) e.settle(); return e; }
  spawnMarl(x: number, z: number, yaw: number) { const e = this.make('marl', 'marlboss', null, x, z, { x, z, r: 9 }, 'marl'); e.teleport(x, this.g.phys.groundAt(x, z), z, yaw); return e; }
  enterInterior(zone: DungeonId) {
    this.clear(); const g = this.g, I = g.world.interior(zone), w = g.save.world; g.things.restore(); for (const n of g.npcs) if (n.zone === zone) n.place(w.hours);
    I.spawns.forEach((s, i) => { if (s.type.startsWith('npc') || (s.flag && !w.flags[s.flag]) || (s.notFlag && w.flags[s.notFlag]) || (s.unique && w.defeated.includes(s.unique)) || (!s.unique && this.down(`${zone}${i}`)) || !this.allowed(s.type)) return; const e = this.make(s.type, s.group, s.unique ? null : `${zone}${i}`, s.x, s.z, { x: s.x, z: s.z, r: s.r ?? (s.unique ? 7 : 3) }, s.unique, s.asleep); e.yaw = s.yaw ?? (s.unique ? 0 : e.yaw); if (s.unique === 'regent') { e.hostile = false; e.onPhase = p => g.regentPhase(e, p); } }); I.logic?.enter?.(g);
  }
  /** Forgets who has fallen, as after a rest. */
  reset() { const h = this.g.save.world.harvested; for (const k in h) if (k.startsWith('k:')) delete h[k]; this.clear(); if (this.g.world.zone !== 'vale') this.enterInterior(this.g.world.zone); }
  clear() { this.g.combat.lock = null; for (const n of this.g.npcs) if (n.id === 'marl' && !this.g.save.world.defeated.includes('marl')) n.hidden = false; for (const e of this.g.enemies) e.dispose(); this.g.enemies.length = 0; this.live.clear(); this.t = 0; }
  private drop(id: string): void { if (this.live.has(id + '+')) this.drop(id + '+'); for (const e of this.live.get(id) ?? []) { if (this.g.combat.lock === e) this.g.combat.lock = null; e.dispose(); const i = this.g.enemies.indexOf(e); if (i >= 0) this.g.enemies.splice(i, 1); } this.live.delete(id); }
  update(dt: number) {
    const g = this.g, p = g.player, w = g.save.world;
    for (let i = g.enemies.length - 1; i >= 0; i--) { const e = g.enemies[i]; if (e.dead && e.deadT > 6 && !e.stays) { e.dispose(); g.enemies.splice(i, 1); const L = this.live.get(e.home.group); if (L) L.splice(L.indexOf(e), 1); continue; } e.active = e.distTo(p) < 85; e.root.visible = e.active; }
    this.t -= dt; if (this.t > 0 || g.world.zone !== 'vale') return; this.t = 0.6; const night = g.world.sky.dayness < 0.35;
    for (const s of SPAWNS) {
      const d = dist2(s.x, s.z, p.x, p.z), on = this.live.has(s.id), ok = (!s.flag || w.flags[s.flag]) && (!s.notFlag || !w.flags[s.notFlag]) && (!s.night || night);
      if (on && (d > FAR || !ok)) { const L = this.live.get(s.id)!; if (d > FAR || !L.some(e => !e.dead && (e.engaged || e.distTo(p) < 40))) this.drop(s.id); } else if (!on && ok && d < NEAR && (d > 45 || s.flag || g.fresh)) { this.live.set(s.id, []); s.members.forEach((m, i) => { const u = i === 0 ? s.unique : undefined; if ((u ? w.defeated.includes(u) : this.down(s.id + i)) || !this.allowed(m)) return;
          const post = s.posts?.[i];
          const fixed = post && !g.world.navFor(post.x).blocked(post.x, post.z);
          const [x, z] = fixed ? [post.x, post.z] : this.spot(s.x, s.z, s.r);
          const home = fixed ? { x, z, r: 0 } : { x: s.x, z: s.z, r: s.r, patrol: s.patrol };
          this.make(m, s.id, u ? null : s.id + i, x, z, home, u, post?.asleep ?? s.asleep);
        });
      }
    }
    g.fresh = false;
  }
}
