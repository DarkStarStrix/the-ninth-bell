import type { PreparedVale } from './PreparedVale';
import { Shoals } from './Shoals';
import * as THREE from 'three';
import type { AssetManager } from '../core/AssetManager';
import type { Physics } from '../physics/Physics';
import type { QualityProfile } from '../core/Settings';
import { HALF, LOCATIONS, type Loc } from '../data/locations';
import { WorldGen } from './WorldGen'; import { Terrain } from './Terrain'; import { Grass } from './Grass'; import { Vegetation } from './Vegetation'; import { Water } from './Water';
import { Builder, LightPool, type Interactable } from './Builder'; import { buildPlaces, type Landmarks } from './Places'; import { dungeon, dungeonAt, type Built, type DungeonId, type Interior, type Zone } from './dungeons';
import { NavGrid } from '../ai/NavGrid'; import { Ambience, Weather } from './Ambience'; import { Sky } from '../rendering/Sky'; import { Particles } from '../rendering/Particles'; import { clamp, damp, dist2, smoothstep } from '../core/math'; import { G } from '../rendering/Uniforms';

export type { Zone } from './dungeons';
const within = (i: Built, x: number, z: number) => { const [a, b, w, d] = i.area; return x >= a && z >= b && x < a + w && z < b + d; };
/** Owns everything in the environment and keeps it in step with time, weather and the player's position. */
export class World {
  readonly gen: WorldGen; readonly terrain: Terrain; readonly grass: Grass; readonly veg: Vegetation; readonly water: Water; readonly out: Builder; readonly marks: Landmarks; /** Dungeons built so far. Each is made on the first visit and kept. */ readonly built = new Map<DungeonId, Interior>(); /** The dungeon the player is in. */ here: Interior | null = null; private flags: Record<string, number> = {};
  readonly shoals: Shoals;
  underwater = false;
  readonly sky: Sky; readonly weather: Weather; readonly amb = new Ambience(); readonly particles = new Particles(); readonly lights = new LightPool(); nav!: NavGrid; private vale = new THREE.Group(); private inside = new THREE.Group(); zone: Zone = 'vale';
  /** How far the Vale has mended, 0 to 1: a fifth for each voice held and the rest at the end of the story. It moves only while the player is outdoors to see it. */ mend = 0; /** Voices held, set by the game. */ voices = 0; private fresh = true;
  private chimneys: [number, number, number][] = []; private hero: THREE.Object3D;
  constructor(readonly scene: THREE.Scene, private assets: AssetManager, readonly phys: Physics, seed: number, cache?: PreparedVale) {
    const gen = (this.gen = new WorldGen(seed, cache)); phys.groundAt = (x, z) => { const h = this.here; return h?.def.vista && within(h, x, z) ? h.floor!(x, z) : x > 700 ? this.at(x)?.floor?.(x, z) ?? 0 : gen.height(x, z); };
    this.sky = new Sky(scene); this.weather = new Weather(this.sky); this.terrain = new Terrain(gen); this.grass = new Grass(this.terrain); this.water = new Water(this.terrain, gen);
    this.shoals = new Shoals(gen);
    this.out = new Builder(assets, phys, (x, z) => gen.height(x, z)); this.marks = buildPlaces(this.out, gen, () => this.veg); const clear = this.out.zonesClear; for (const f of this.out.floors) gen.clearGrass(...f);
    this.veg = new Vegetation(gen, phys, (x, z, r) => clear.some(c => dist2(c[0], c[1], x, z) < c[2] + r)); this.hero = this.veg.hero(2.35); this.hero.position.set(214, 14.6, 2); this.vale.add(this.hero);
    this.vale.add(this.terrain.group, this.grass.group, this.veg.group, this.water.group, this.shoals.group, this.out.build(), this.amb.group); scene.add(this.vale, this.inside, this.particles.points, this.weather.fall.group, this.lights.group);
    this.weather.fall.occlude({ solids: this.out.solids, canopies: [...this.veg.canopies, this.hero.children[1] as THREE.Mesh], heightTex: this.terrain.heightTex, gen });
    for (const t of this.out.doors) if (['inn', 'maud', 'shop', 'h1', 'h3', 'farm', 'ferry'].includes(t.id)) { const p = t.pivot.position, a = t.pivot.rotation.y; this.chimneys.push([p.x + Math.cos(a) * 2.6 - Math.sin(a) * 6.5, p.y + (t.id === 'inn' ? 12 : 7.8), p.z - Math.sin(a) * 2.6 - Math.cos(a) * 6.5]); }
    phys.step(); this.buildNav();
  }
  private probe(x: number, z: number, y: number, q = 0.75) { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.phys.ray(x, y + 0.9, z, dx, 0, dz, q) < q) return true; return false; }
  private navOf(i: Built, later = false) { const [x, z, w, d] = i.area; return new NavGrid(x, z, w, d, 1, (x, z) => i.solid(x, z) || this.probe(x, z, i.floor?.(x, z) ?? 0), later); }
  /** The dungeon with this id, built if nobody has been there yet. */
  interior(id: DungeonId): Interior {
    const was = this.built.get(id); if (was) return was; const w = this.making.get(id) ?? this.make(id); let n = w.next(); while (!n.done) n = w.next(); return n.value;
  }
  private making = new Map<DungeonId, Generator<void, Interior>>(); private soon = 0;
  private *make(id: DungeonId): Generator<void, Interior> {
    const def = dungeon(id)!, b = new Builder(this.assets, this.phys, (x, z) => made?.floor?.(x, z) ?? 0, 30); let made: Built | null = null; const w = def.build({ def, b, phys: this.phys, assets: this.assets }); made = 'next' in w ? yield* w : w; yield* b.assemble();
    const i = Object.assign(made, { group: b.group }) as Interior; i.logic?.restore?.(this.flags); this.phys.step(); yield; i.nav = this.navOf(i, true); yield* i.nav.fill(); i.group.visible = false; this.inside.add(i.group); this.built.set(id, i); this.making.delete(id); return i;
  }
  private advanceBuild(w: Generator<void, Interior>, ms: number) {
    const until = performance.now() + ms;
    do { if (w.next().done) return true; } while (performance.now() < until);
    return false;
  }
  /** A save at the threshold may leave no time to warm the room. Keep the
   * same generator and yield to the browser until navigation is ready. */
  async finishEntrance(id: DungeonId) {
    if (this.built.has(id)) return;
    const w = this.making.get(id) ?? this.make(id);
    this.making.set(id,w);
    try {
      // Arm the next task before doing work. This overlaps the timer delay
      // with our slice and leaves input, painting and other timers a turn.
      while (!this.built.has(id)) {
        const next = new Promise<void>(resolve => setTimeout(resolve, 0));
        if (this.advanceBuild(w, 10)) break;
        await next;
      }
    } finally {
      if (this.making.get(id) === w) this.making.delete(id);
    }
  }
  /** Prepares the dungeon behind a door the player is walking towards, a few milliseconds a frame. */
  private warm(dt: number, at: THREE.Vector3) {
    for (const w of this.making.values()) { this.advanceBuild(w, 3); return; }
    this.soon -= dt; if (this.soon > 0) return; this.soon = 0.5; for (const t of this.things) if (t.kind === 'portal' && t.data && t.data !== 'vale' && Math.hypot(t.x - at.x, t.z - at.z) < 70 && dungeon(t.data) && !this.built.has(t.data as DungeonId)) { this.making.set(t.data as DungeonId, this.make(t.data as DungeonId)); return; }
  }
  /** The built dungeon that owns this stretch of the world. */
  private at(x: number) { const h = this.here; if (h && Math.abs(x - h.ox) < 200) return h; const d = dungeonAt(x); return d && this.built.get(d.id); }
  private buildNav() {
    const { gen } = this;
    this.nav = new NavGrid(-HALF, -HALF, HALF, HALF, 2, (x, z) => { const y = gen.height(x, z), bridge = (Math.abs(z - 112) < 1.4 && x < -128 && x > -170) || (Math.abs(x - 14) < 2.4 && z < -138 && z > -190); if (bridge) return false; if (y < -0.4 || gen.water(x, z) > y + 0.6 || gen.slope(x, z) > 1.05) return true; return this.probe(x, z, y, 1.02); }); for (const i of this.built.values()) i.nav = this.navOf(i);
  }
  navFor(x: number) { return ((x > 700 || this.here?.def.vista) && this.at(x)?.nav) || this.nav; }
  get things(): Interactable[] { return (this.here?.b ?? this.out).things; }
  get lightSpecs() { return (this.here?.b ?? this.out).lights; }
  waterAt(x: number, z: number) { return this.here ? this.here.water?.(x, z) ?? -Infinity : this.gen.water(x, z); }
  setZone(z: Zone) { this.here = z === 'vale' ? null : this.interior(z); this.zone = z; this.vale.visible = !this.here || !!this.here.def.vista; for (const i of this.built.values()) i.group.visible = i === this.here; this.weather.fall.shelter(this.here?.def.vista ? this.here.b.solids : []); this.weather.gust = 0; this.sky.interior = this.here?.def.air ?? null; }
  setQuality(q: QualityProfile) { this.sky.setQuality(q); this.weather.fall.setQuality(q); this.grass.setQuality(q.grass, q.grassRange); this.water.setQuality(q.reflections); this.veg.near = q.treeNear; this.lights.setCount(q.lights); }
  locationAt(x: number, z: number): Loc | null { if (this.zone !== 'vale') return null; let b: Loc | null = null; for (const l of LOCATIONS) if (dist2(l.x, l.z, x, z) < l.r && (!b || l.r < b.r)) b = l; return b; }
  blightAt(x: number, z: number) { return this.here ? this.here.def.blight : smoothstep(-105, -190, z) * smoothstep(170, 60, Math.abs(x - 14)); }
  /** Sets landmark state from saved flags. */
  restore(flags: Record<string, number>) {
    this.fresh = true;
    Object.assign(this.flags, flags);
    const opened: { x: number; z: number }[] = [];
    const free = (c: ReturnType<Physics['box']>) => {
      opened.push(c.translation());
      this.phys.remove(c);
    };
    if (flags.gate_open) {
      this.marks.portcullis.position.y = 51;
      if (this.marks.portCol) free(this.marks.portCol);
      this.marks.portCol = null;
    }
    if (flags.root_open) {
      this.marks.cage.position.y = 11;
      this.marks.cageCol.forEach(free);
      this.marks.cageCol.length = 0;
    }
    for (const i of this.built.values()) i.logic?.restore?.(this.flags);
    this.phys.step();
    // Use the same footprint as opening a gate during play, after Rapier has
    // updated its queries. These two landmarks always belong to the Vale.
    for (const { x, z } of opened) this.nav.resample(x, z, 9);
  }
  private navDirty = 0;
  update(dt: number, t: number, hours: number, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, flags: Record<string, number>, screenH: number) {
    const inside = !this.vale.visible, roofed = !!this.here?.def.air; G.time[0] = t; const whole = flags.ending ? 1 : this.voices * 0.2; if (this.fresh) { this.mend = whole; this.fresh = false; } else if (!this.here) this.mend += clamp(whole - this.mend, -dt / 100, dt / 100); G.mend[0] = this.sky.mend = this.weather.mend = this.mend; const dir = cam.getWorldDirection(new THREE.Vector3()); this.weather.update(dt, roofed); this.sky.blight = damp(this.sky.blight, roofed ? 0 : this.blightAt(focus.x, focus.z) * (flags.ending ? 0.1 : 1), 1.2, dt);
    this.underwater = !this.here && cam.position.y < this.waterAt(cam.position.x, cam.position.z) - 0.03;
    this.sky.update(this.here?.logic?.sky?.()?.hours ?? hours, focus, this.underwater);
    this.shoals.update(t,cam.position,focus,this.underwater);
    if (!inside) {
      focus.toArray(G.player);
      this.terrain.update(cam.position); this.veg.update(cam.position); this.grass.update(cam.position, dir);
    }
    const night = 1 - this.sky.dayness; this.lights.update(this.lightSpecs, focus, roofed ? 1 : clamp(night + this.sky.overcast * 0.25), t, dt); this.out.windowMat.color.setScalar(0.16 + night * 2.4 + this.sky.overcast * 0.3); this.out.glowMat.color.setScalar(1.7); this.here?.b.glowMat.color.setScalar(1.9);
    const s = inside ? { forest: 0, blight: 0 } : this.gen.splatAt(focus.x, focus.z); this.amb.update(dt, t, cam.position, this.particles, { day: this.sky.dayness, forest: s.forest, blight: s.blight, inside, rain: this.weather.rain, mend: this.mend, ground: (x, z) => this.phys.groundAt(x, z), lights: this.lightSpecs, chimneys: this.chimneys });
    this.particles.update(dt, screenH); if (dt > 0) this.warm(dt, focus);
    for (const d of (this.here?.b ?? this.out).doors) { d.open = damp(d.open, d.target, 7, dt); d.pivot.rotation.y += 0; d.pivot.children[0].rotation.y = -d.open * 1.75; }
    if (this.here) this.here.logic?.tick?.(dt, t, flags);
    else { const m = this.marks; if (flags.gate_open && m.portcullis.position.y < 51) m.portcullis.position.y = Math.min(51, m.portcullis.position.y + dt * 1.2); if (flags.root_open && m.cage.position.y > 11) m.cage.position.y -= dt * 1.1; m.boat.position.y = 0.05 + Math.sin(t * 1.1) * 0.06; m.boat.rotation.z = Math.sin(t * 0.9) * 0.04; m.ninth.rotation.z = flags.ending === 1 ? Math.sin(t * 1.5) * 0.4 : Math.sin(t * 0.3) * 0.015; m.sheep.forEach((g, i) => { const k = Math.sin(t * 0.25 + i * 2.1); g.children[0].rotation.x = k > 0.2 ? 0.12 : 0; g.children[0].position.y = Math.max(0, Math.sin(t * 5 + i)) * (Math.sin(t * 0.17 + i * 1.7) > 0.8 ? 0.09 : 0); g.rotation.y += Math.sin(t * 0.1 + i * 5) * 0.0012; }); }
    if (this.navDirty > 0 && --this.navDirty === 0) this.buildNav();
  }
  /** Offscreen work for the coming frame: the lake's mirror image and the map of where rain can fall. */
  prepare(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera) { if (this.vale.visible) this.weather.fall.prepare(r, cam, this.lights.group.children); this.water.reflect(r, this.scene, cam, this.sky.fogColor); }
  /** True when something solid keeps the rain off this point. */
  covered(p: THREE.Vector3) { return !!this.here?.def.air || this.phys.ray(p.x, p.y, p.z, 0, 1, 0, 14) < 14; }
  /** Re-samples walkability after a gate or wall is removed. */
  refreshNav(x?: number, z = 0) { if (x === undefined) this.navDirty = 3; else this.navFor(x).resample(x, z, 9); }
}
