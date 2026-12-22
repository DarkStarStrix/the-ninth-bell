import { loadVale, type FogPaper } from '../world/PreparedVale';
import { fangOf, fangItem } from '../data/fangs';
import { bondFor } from '../progression/Bonds';
import { Updates } from './Updates';
import * as THREE from 'three';
import '../rendering/Uniforms';
import { AssetManager } from './AssetManager'; import { EventBus } from './EventBus'; import { InputManager } from './InputManager'; import { loadSettings, lowPowerLink, QUALITY, type SettingsData, keyLabel } from './Settings'; import type { Ctx } from './Ctx';
import { newGame, WORLD_SEED, type Difficulty, type SaveData } from './GameState';
import { Physics } from '../physics/Physics'; import { World, type Zone } from '../world/World'; import { DUNGEONS, dungeon, dungeonOfBell, isZone } from '../world/dungeons'; import { Pipeline } from '../rendering/Pipeline'; import { CameraController } from '../rendering/CameraController'; import { AudioEngine } from '../audio/AudioEngine';
import { Combat } from '../combat/Combat'; import { Player } from '../entities/Player'; import type { Enemy } from '../entities/Enemy'; import { NPC, Wildlife } from '../entities/NPC'; import { Spawner } from '../game/Spawner'; import { Interactions } from '../game/Interactions'; import { Lessons } from '../game/Lessons'; import { Story } from '../game/Story'; import { Stage } from '../game/Stage'; import type { Beat } from '../data/stage'; import { speaker } from '../data/cast'; import { settle, nextChapter } from '../quests/settle'; import { ENEMIES } from '../data/enemies';
import { QuestLog } from '../quests/QuestLog'; import { SaveStore, type SaveSlot } from '../persistence/SaveStore'; import { derive, gainXp, type Derived } from '../progression/Stats'; import { SEALS, addSeal, sealId, sealsLeft } from '../progression/Seals'; import { pointsLeft } from '../progression/Scroll'; import { live } from '../progression/live'; import * as Inv from '../inventory/Inventory';
import { ITEMS } from '../data/items'; import { BUILT, holds, VOICES, voicesHeld } from '../data/voices'; import { QUEST, QUESTS } from '../data/quests'; import { AFTERWARDS, NPCS, VILLAGERS } from '../data/npcs'; import { viewOf, type DView } from '../data/dialogue'; import { BELLS, BELL_NAMES, HALF, LOC, LOCATIONS } from '../data/locations'; import { clamp, damp, dist2 } from './math';
import { Hud } from '../ui/Hud'; import { CommandMenu } from '../ui/CommandMenu'; import { forgeBlades } from '../rendering/Blades'; import type { Affinity, Element } from '../data/dragon'; import { Screens } from '../ui/Screens'; import { cachedMap, drawFog, drawMap } from '../ui/MapImage'; import { el } from '../ui/dom';

const STEP = 1 / 60, HOUR_SECONDS = 60;
// Follow the road to its first bend when leaving Pell with W.
const START = { x: -60.5, z: 206.5, yaw: 2.3 };
type Mode = 'load' | 'menu' | 'create' | 'play' | 'ending';
/** Owns the session: wires systems together, runs the loop and applies story effects. */
export class Game implements Ctx {
  private paper?: FogPaper;
  world!: World; phys!: Physics; readonly assets = new AssetManager(); readonly bus = new EventBus(); save: SaveData = newGame(); stats: Derived = derive(this.save.player); readonly settings: SettingsData = loadSettings(); readonly audio = new AudioEngine(() => this.settings); readonly combat = new Combat(this); player!: Player; readonly enemies: Enemy[] = []; time = 0;
  readonly camera = new CameraController(); readonly input: InputManager;
  readonly store = new SaveStore();
  private readonly loadKey = 'nb.load';
  readonly quests = new QuestLog(this.save, this.bus); readonly npcs: NPC[] = []; pipeline!: Pipeline; hud!: Hud; screens!: Screens; command!: CommandMenu; spawner = new Spawner(this); things = new Interactions(this); readonly lessons = new Lessons(this); readonly stage = new Stage(this); readonly story = new Story(this); mapImage!: HTMLCanvasElement; private life!: Wildlife;
  /** Test aid: simulated seconds per real second. */ speed = 1; /** Test aid: with nothing drawn, prepare the picture (bones, leaves, HUD) only every nth frame. Rules and camera still run on every one. */ lean = 1; private owed = [0, 0, 0]; mode: Mode = 'load'; fresh = true; private acc = 0; private last = 0; private slowT = 0; private fader: HTMLElement; private busy = false; private scanT = 0; private saveT = 90; private hurt = 0; private dying = 0; private after: (() => void) | null = null; private barks = new Map<NPC, { lines: (v: DView) => string[]; i: number }>(); private dev: HTMLElement | null = null; readonly perf = { n: 0, sum: 0, max: 0, fps: 0, ms: 0, worst: 0, cpu: 0, cpuSum: 0, t: 0, frames: [] as number[] }; private wantLock = false;
  constructor(private canvas: HTMLCanvasElement, private ui: HTMLElement) { this.input = new InputManager(canvas, () => this.settings); this.fader = el('<div class="fade on"></div>'); }
  // ---------- lifecycle
  async start() {
    const box = el('<div class="load"><h1>The Ninth Bell</h1><p>Dragon Arms</p><div class="l"><i></i></div><p>Waking the Vale</p></div>', this.ui), bar = box.querySelector('i') as HTMLElement; const [, phys, , cache] = await Promise.all([this.assets.load(f => (bar.style.width = f * 80 + '%')), Physics.create(), document.fonts.ready, loadVale(WORLD_SEED)]); this.phys = phys; await new Promise(r => setTimeout(r, 30));
    for (const z of Object.keys(DUNGEONS)) if (z !== 'belfry' || ENEMIES.kinryu) BUILT.add(z);
    forgeBlades(this.assets); this.world = new World(new THREE.Scene(), this.assets, phys, WORLD_SEED, cache); bar.style.width = '92%'; this.pipeline = new Pipeline(this.canvas); this.mapImage = cache ? cachedMap(cache) : drawMap(this.world.gen);
    if (cache) {
      // Retain only the three fog arrays, not the entire transfer buffer.
      const { blank, ink, rag } = cache.paper;
      this.paper = { blank: blank.slice(), ink: ink.slice(), rag: rag.slice() };
    }
    this.player = new Player(this); this.life = new Wildlife(this);
    this.combat.onSwing = (x, z, h, s) => this.things.swing(x, z, h, s); this.combat.onResult = (t, r) => { if (t.kills > 1 || t.staggers || t.time > 12) this.hud.result(t, r); }; this.command = new CommandMenu(this); this.hud = new Hud(this, this.ui); this.ui.appendChild(this.fader); this.screens = new Screens(this, this.ui); this.quests.onReward = id => this.reward(id); this.events(); this.applyQuality(); addEventListener('resize', () => this.pipeline.resize()); addEventListener('beforeunload', e => { if (this.mode === 'play' && this.input.ctrl) e.preventDefault(); if (this.mode === 'play' && !this.player.dead && !this.screens.kind.startsWith('dialogue')) this.saveTo('auto'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play' && !this.uiOpen) this.screens.pause(); }); this.input.onUnlock = () => { if (this.mode === 'play' && !this.uiOpen && !this.player.dead) this.screens.pause(); }; this.input.onKey = c => this.key(c);
    const slot = sessionStorage.getItem(this.loadKey) as SaveSlot | null; sessionStorage.removeItem(this.loadKey); const d = slot && this.store.read(slot), news = Updates.news(); if (d) this.enter(d); else this.title(); if (news) setTimeout(() => this.hud.notice(`Updated: ${news}`), 1500); this.pipeline.renderer.compile(this.world.scene, this.camera.cam); requestAnimationFrame(t => { this.last = t; this.frame(t); }); bar.style.width = '100%'; setTimeout(() => { box.style.opacity = '0'; this.fader.classList.remove('on'); setTimeout(() => box.remove(), 800); this.audio.warm(); }, 250);
  }
  private title() { this.mode = 'menu'; const y = this.phys.groundAt(START.x, START.z); this.player.teleport(START.x, y, START.z, START.yaw); this.save.world.hours = 6.9; this.screens.menu(); }
  preview(on: boolean) { if (!on) { this.mode = 'menu'; this.camera.cine = null; return; } this.mode = 'create'; this.save = newGame(); this.save.world.hours = 7.4; this.refreshStats(); this.player.dress(); }
  begin(difficulty: Difficulty) {
    const s = newGame(difficulty);
    this.enter(s); const p = this.player; p.anim!.play('Lie_Idle', { loop: true, fade: 0.01 }); p.state = 'sleep'; this.audio.play('bellshrine');
    // The opening shot faces the hero. Blending to the opposite shoulder
    // takes the lens through their head just as Pell offers the lesson.
    this.camera.cut({ pos: new THREE.Vector3(p.x + 3.4, p.y + 1.1, p.z - 2.6), look: new THREE.Vector3(p.x, p.y + 0.4, p.z), k: 1 });
    setTimeout(() => { p.anim!.play('Lie_StandUp', { dur: 2.6, fade: 0.2 }); }, 2200);
    setTimeout(() => {
      this.camera.cut(null); p.state = 'move'; this.saveTo('auto');
      if (!this.lessons.offer()) this.firstHint();
    }, 4700);
  }
  get training() { return this.lessons.training; }
  firstHint() { const b = this.settings.binds, { x, z } = this.player; this.hud.hint(`Move with <span class="key">${keyLabel(b.forward)}</span><span class="key">${keyLabel(b.left)}</span><span class="key">${keyLabel(b.back)}</span><span class="key">${keyLabel(b.right)}</span> and the mouse. Hold <span class="key">${keyLabel(b.sprint)}</span> to run. Follow the road down to the village.`, 12, () => dist2(this.player.x, this.player.z, x, z) > 9); }
  /** A newer build goes in without leaving the tab: save, load it, and come back to the same spot. */
  readonly updates = new Updates(text => this.hud.notice(text), () => { if (this.mode !== 'play') { location.reload(); return; } if (this.saveTo('auto')) this.loadSlot('auto'); else this.warn('The update is waiting: the game could not be saved'); });
  get calm() { const p = this.player; return this.mode === 'menu' ? !this.input.locked : this.mode === 'play' && !this.uiOpen && !this.busy && !this.command.open && !this.camera.cine && this.combat.inCombat <= 0 && p.atEase; }
  loadSlot(slot: SaveSlot) { const d = this.store.read(slot); if (!d) return this.warn('That save cannot be read'); if (this.mode === 'play') { this.mode = 'load'; sessionStorage.setItem(this.loadKey, slot); location.reload(); return; } this.screens.close(); this.enter(d); }
  /** Applies a save to a freshly built world and hands control to the player. */
  private enter(d: SaveData) {
    const hp = d.player.hp, mp = d.player.mp, sp = d.player.sp; this.save = d; const due = settle(d); this.quests.setState(d); this.refreshStats(); const w = d.world, p = this.player; p.dress(); this.world.restore(w.flags); this.things.restore();
    // New interiors apply saved barriers before building their own navigation.
    // Keep the original rebuild when an interior already existed before restore.
    if (this.world.built.size && (w.flags.gate_open || w.flags.root_open || w.flags.inner_gate || w.flags.crack)) this.world.refreshNav();
    this.mode = 'play'; this.camera.cut(null); const zone = isZone(w.zone) ? w.zone : 'vale'; this.world.setZone(zone); this.makeNpcs();
    p.maxHp = this.stats.maxHp; p.hp = Math.min(hp, this.stats.maxHp); p.mp = Math.min(mp, this.stats.maxMp); p.sp = Math.min(sp, this.stats.maxSp); if (zone !== w.zone) this.toBell(w.lastBell); else if (Number.isFinite(w.pos[0])) this.place(w.pos[0], w.pos[2], w.yaw, w.pos[1]); else this.place(START.x, START.z, START.yaw); this.fresh = true; if (zone !== 'vale') this.spawner.enterInterior(zone); this.story.reset(); if (zone !== 'vale') w.flags['been_' + zone] = 1; if (!d.quests.m1) this.quests.start('m1'); this.tellNews(); this.lessons.enter(); for (const q of due) this.quests.start(q); this.uiChanged();
  }
  /** A save from before the scroll is told of it once. */
  private tellNews() { const P = this.save.player; if (!P.news || !live('scroll')) return; delete P.news; const n = pointsLeft(P), s = sealsLeft(P); setTimeout(() => this.hud.notice(`New: the Dragon Scroll changes how your moves behave. You have ${n} Dragon Point${n === 1 ? '' : 's'}${s ? ` and ${s} Seal${s === 1 ? '' : 's'}` : ''} for the road already walked. ${keyLabel(this.settings.binds.arms)} opens it.`), 4000); }
  private makeNpcs() { const w = this.save.world; for (const n of NPCS) { const o = new NPC(this, n.id, n.name, n.body, n.scale ?? 1, n); o.hidden = (n.id === 'marl' && (w.defeated.includes('marl'))) || (n.id === 'wilmot' && w.flags.ending === 1) || !!n.posts || (n.id === 'anselm' && (!BUILT.has('foundry') || w.flags.ending === 1)); this.npcs.push(o); } VILLAGERS.forEach((v, i) => { const o = new NPC(this, 'v' + i, v.name, v.body, 1, { day: [...v.walk[0], 0, 'Idle'], night: [...v.walk[1], 2, 'Idle'], walk: v.walk }); this.npcs.push(o); this.barks.set(o, { lines: v.line, i: 0 }); }); }
  place(x: number, z: number, yaw: number, y?: number) { const g = this.phys.groundAt(x, z); this.player.teleport(x, y === undefined ? g : Math.max(g, y), z, yaw); this.player.resetFall(); this.camera.snap(x, this.player.y, z, yaw); }
  // ---------- saving
  /** Last solid ground stood on, so a save made in mid-air never loads inside a building. */
  private footing = { x: 0, y: 0, z: 0 };
  private gather() { const p = this.player, w = this.save.world, P = this.save.player; P.hp = Math.max(1, Math.round(p.hp)); P.mp = p.mp; P.sp = p.sp; const f = this.footing; w.pos = p.swimming || p.body.grounded || dist2(f.x, f.z, p.x, p.z) > 40 ? [p.x, p.y, p.z] : [f.x, f.y, f.z]; w.yaw = p.yaw; w.zone = this.world.zone; }
  saveTo(slot: SaveSlot) { if (this.mode === 'menu' || this.mode === 'create' || this.player.dead) return false; this.gather(); return this.store.write(slot, this.save); }
  beginJourney(slot: SaveSlot) {
    if (this.mode !== 'play' || this.player.dead || this.combat.inCombat > 0 || this.training || !this.save.world.flags.ending)
      return this.warn('Finish the ending and leave combat before setting out again.');
    this.gather();
    if (!this.store.beginJourney(slot, this.save)) return this.warn('Could not verify both saves. Your present journey is still open.');
    this.loadSlot('auto');
  }
  autosave() { if (this.mode === 'play' && !this.dialogueOpen && !this.player.dead) { this.saveTo('auto'); this.saveT = 90; } }
  // ---------- story helpers
  warn(text: string) { this.bus.emit('toast', { text, kind: 'warn' }); this.audio.play('deny'); }
  give(id: string, n: number) { Inv.add(this.save.player, id, n); const d = ITEMS[id]; this.bus.emit('toast', { text: d.name + (n > 1 ? ` ×${n}` : ''), kind: 'loot', icon: d.icon, rarity: d.rarity }); this.bus.emit('collect', { id, qty: n }); if (['fitting', 'seal', 'tsuba', 'head', 'body', 'charm'].includes(d.kind)) this.lessons.teach('gear'); }
  gold(n: number) { this.save.player.gold = Math.max(0, this.save.player.gold + n); this.bus.emit('toast', { text: n > 0 ? `${n} gold` : `${-n} gold paid`, kind: 'loot', icon: 'two-coins' }); this.audio.play('coin'); }
  xp(n: number) { if (this.combat.tally) this.combat.tally.xp += Math.round(n); const lv = gainXp(this.save.player, n); if (n >= 10) this.number(this.player.x, this.player.y + 2.2, this.player.z, `+${Math.round(n)} xp`, 'xp'); if (lv) { this.refreshStats(); const p = this.player; p.hp = this.stats.maxHp; p.mp = this.stats.maxMp; p.sp = this.stats.maxSp; this.audio.play('level'); this.world.particles.emit({ x: p.x, y: p.y + 0.3, z: p.z, n: 70, spread: 0.6, up: 3.4, life: 1.6, size: 0.16, color: 0xffd27a, glow: 1 }); this.bus.emit('banner', { title: `Level ${this.save.player.level}`, sub: live('scroll') ? `One Dragon Point for the scroll. ${keyLabel(this.settings.binds.arms)} opens it` : 'You feel the note settle a little deeper' }); this.bus.emit('levelUp', { level: this.save.player.level }); if (this.combat.tally) this.combat.tally.maxHp = this.stats.maxHp; } }
  flag(id: string, v = 1) { this.save.world.flags[id] = v; this.bus.emit('flag', { id }); }
  refreshStats() { const P = this.save.player; this.stats = derive(P, P.active, this.player?.heart ?? false); }
  /** A great or named foe leaves its Seal, once. */
  private seal(foe: string) { const P = this.save.player; if (!SEALS[foe] || !addSeal(P, sealId(foe, this.save.world.journey)) || !live('scroll')) return; this.bus.emit('toast', { text: `The Seal of ${SEALS[foe].name}, for the Dragon Scroll`, kind: 'quest', icon: 'wax-seal' }); }
  private foe(id: string) { return (this.save.player.bestiary[id] ??= { seen: 0, kills: 0, el: [] }); }
  know(id: string, el: Element, _aff: Affinity) { const k = this.foe(id); if (k.el.includes(el)) return false; k.el.push(el); return true; }
  equipped() { this.refreshStats(); this.player.dress(); this.audio.play('equip'); }
  number(x: number, y: number, z: number, text: string, cls: string, color?: number, big?: boolean) { if (text) this.hud?.number(x, y, z, text, cls, color, big); }
  shake(k: number) { this.camera.shake(k); } slow(t: number) { this.slowT = Math.max(this.slowT, t); }
  discount() { return (this.save.world.flags.village_sleeps ? 0.1 : 0) + (this.quests.isDone('s_iron') ? 0.05 : 0); }
  private reward(id: string) {
    const bond = bondFor(id);
    if (bond) this.bus.emit('toast', { text: `Bond with ${bond.name} unlocked in Dragon Arms`, kind: 'quest' });
    const r = QUEST[id].reward; this.xp(r.xp); if (r.gold) this.gold(r.gold); for (const [i, n] of r.items ?? []) this.give(i, n); if (id === 'm1') delete this.save.world.flags.q_m1; const next = QUEST[id].main ? nextChapter(id) : null; if (next && !QUEST[next].offered && !this.save.quests[next]) this.quests.start(next); }
  effect(e: string) {
    const [k, a, b] = e.split(':'), P = this.save.player; switch (k) {
      case 'start': this.quests.start(a); break; case 'talk': this.bus.emit('talk', { id: a }); break; case 'flag': this.flag(a); if (a === 'marl_peace') { this.seal('marl'); for (const x of this.enemies) if (x.def.id === 'bandit' || x.def.id === 'archer') { x.hostile = false; x.brain.calm(); } this.things.restore(); this.bus.emit('toast', { text: "Marl's people lower their weapons", kind: 'quest' }); } break; case 'give': this.give(a, Number(b)); break; case 'take': Inv.remove(P, a, Number(b)); this.bus.emit('inventoryChanged', {}); break; case 'gold': this.gold(Number(a)); break; case 'xp': this.xp(Number(a)); break; case 'tongue': this.give(BUILT.has('choir') ? 'dry_tongue' : 'voice_water', 1); break;
      case 'wake': this.shake(0.9); this.audio.play('ninth'); this.world.particles.emit({ x: this.player.x, y: this.player.y + 4, z: this.player.z, n: 90, spread: 5, vy: -1.2, life: 3, size: 0.12, color: 0xffcf80, glow: 1 }); break;
      case 'shop': this.after = () => this.screens.shop(a); break; case 'rest': this.after = () => void this.sleep(); break; case 'fight': this.after = () => this.fight(a); break; case 'lessons': this.after = () => void this.lessons.start(); break; case 'ending': this.after = () => this.finish(Number(a)); break; }
  }
  private async sleep() { await this.fade(async () => { const w = this.save.world; if (w.hours > 7) w.day++; w.hours = 7; const p = this.player; p.hp = this.stats.maxHp; p.mp = this.stats.maxMp; p.sp = this.stats.maxSp; p.fed = 300; this.spawner.reset(); for (const n of this.npcs) n.place(7); }); this.bus.emit('banner', { title: 'Morning', sub: 'You slept, or something close to it' }); this.autosave(); }
  private fight(id: string) {
    if (id === 'marl') { const n = this.npcs.find(x => x.id === 'marl')!; n.hidden = true; const e = this.spawner.spawnMarl(n.x, n.z, n.yaw); e.brain.alert(true); } else { const e = this.enemies.find(x => x.def.id === 'regent'); if (e) { e.hostile = true; e.brain.alert(true); this.audio.play('toll', e); this.shake(0.5); } }
  }
  regentPhase(e: Enemy, p: number) { this.slow(0.5); this.shake(0.9); this.audio.play('toll', e); this.world.particles.emit({ x: e.x, y: e.y + 1.5, z: e.z, n: 90, vel: 6, life: 1.4, size: 0.4, color: 0xa07aff, glow: 1 }); this.combat.ring(e.x, e.y, e.z, 9, 12, 12, true, 0xa07aff); e.reel(0.9, ''); this.hud.speak(p === 2 ? '<i>“She was nine. You cannot know how small a coffin is.”</i>' : '<i>“If the bell moves, she goes. She GOES.”</i>', 5); }
  onKill(e: Enemy, summoned: boolean) {
    const d = e.def, w = this.save.world; w.kills++; this.foe(d.id).kills++; this.player.practise('kill', e); this.combat.tele.add({ k: 'state', foe: d.id, to: 'dead' }); const tally = this.combat.tally; if (tally) tally.kills++; if (e.unique && !w.defeated.includes(e.unique)) w.defeated.push(e.unique); if (e.unique) this.seal(e.unique); this.xp(d.xp * (summoned && !e.unique ? 0.3 : e.again ? 0.4 : 1)); const items: [string, number][] = []; if (!summoned || e.unique) for (const [id, ch, mx] of d.drops) if (Math.random() < ch) items.push([id, 1 + Math.floor(Math.random() * (mx ?? 1))]); const gold = summoned && !e.unique ? 0 : d.gold[0] + Math.floor(Math.random() * (d.gold[1] - d.gold[0] + 1));
    const fang = e.unique && fangOf(e.unique);
    if (fang) {
      const item = fangItem(fang), key = 'p_' + item.slice(6);
      if (!w.opened.includes(key)) w.opened.push(key);
      if (holds(this.save.player, item)) {
        const duplicate = items.findIndex(([id]) => id === item);
        if (duplicate >= 0) items.splice(duplicate, 1);
      }
    }
    if (e.unique === 'keysinger') this.give('undercroft_key', 1);
    if (e.unique) {
      for (const [id, n] of items) this.give(id, n);
      if (gold) this.gold(gold);
      if (tally) tally.gold += gold;
    } else if (items.length || gold) {
      this.things.drop(e.x, e.y, e.z, items, gold);
    }
    if (d.kind === 'dragon') setTimeout(() => this.autosave(), 1500); /* It lies down in silence. */ else if (d.boss) { this.slow(1.1); this.shake(0.8); this.bus.emit('banner', { title: d.name, sub: d.id === 'marl' ? 'Has nothing left to argue with' : 'Laid to rest' }); this.audio.play('bellshrine'); setTimeout(() => this.autosave(), 1500); }
    if (fang) this.bus.emit('banner', { title: fang.label + ' Fang', sub: voicesHeld(this.save.player) + ' of 4 · Bell Trials open at the dais' });
    this.bus.emit('kill', { id: d.id, unique: e.unique }); if (d.id === 'regent') this.hud.hint(BUILT.has('belfry') ? 'The hall is very quiet. Somebody small has come in from the next room.' : 'The bell hangs above you. Whatever happens next is yours to choose.', 10);
  }
  openGate() { this.flag('gate_open'); const m = this.world.marks; if (m.portCol) { const c = m.portCol.translation(); this.phys.remove(m.portCol); m.portCol = null; this.phys.step(); this.world.refreshNav(c.x, c.z); } this.audio.play('gate', this.player); this.audio.play('ninth'); this.shake(0.8); const p = this.player; this.camera.cine = { pos: new THREE.Vector3(p.x + 5, p.y + 2.2, p.z + 9), look: new THREE.Vector3(14, p.y + 9, -200), k: 1 }; setTimeout(() => (this.camera.cine = null), 4200); this.bus.emit('toast', { text: 'Three voices, one note. The gate rises.', kind: 'quest', icon: 'ringing-bell' }); this.autosave(); }
  openInner() { this.flag('inner_gate'); const u = this.world.interior('undercroft'); if (u.cols.gate) { const c = u.cols.gate.translation(); this.phys.remove(u.cols.gate); u.cols.gate = null; this.phys.step(); this.world.refreshNav(c.x, c.z); } this.audio.play('gate', this.player); this.shake(0.4); this.autosave(); }
  private finish(n: number) {
    const p = this.player, top = this.world.zone === 'belfry', hall = this.world.interior(top ? 'belfry' : 'undercroft'), b = hall.boss, y = top ? p.y : 0, bell = hall.parts.ninth; this.flag('ending', n); settle(this.save); this.audio.mood('ending'); p.talk(true); this.mode = 'ending';
    this.camera.cine = { pos: new THREE.Vector3(b[0] + 9, y + 2, b[1] + 10), look: new THREE.Vector3(b[0], y + 9, b[1]), k: 1 };
    // The bell is given a moment of real silence before it speaks. In the other ending the sword is hung, and nothing speaks at all.
    if (n === 1) setTimeout(() => { if (hall.parts.scarf) hall.parts.scarf.visible = false; this.shake(1); this.audio.play('ninth'); const t0 = performance.now(), sw = () => { const t = (performance.now() - t0) / 1000; if (bell) bell.rotation.z = Math.sin(t * 1.6) * 0.35 * Math.min(1, t); if (this.mode === 'ending') requestAnimationFrame(sw); }; sw(); }, 1400);
    setTimeout(() => this.fader.classList.add('on'), 5200);
    setTimeout(() => {
      this.spawner.clear();
      this.fader.classList.remove('on');
      this.screens.ending(n, quit => this.afterCredits(n, quit));
    }, 6400);
  }
  private afterCredits(ending: number, quit: boolean) {
    if (this.mode !== 'ending') return;
    const w = this.save.world;
    this.camera.cine = null;
    if (ending === 1) for (const npc of this.npcs) {
      if (npc.id === 'wilmot' || npc.id === 'anselm') npc.hidden = true;
    }
    if (w.hours > 7.5) w.day++;
    w.hours = 7.5;
    // The courtyard is still hostile in the quiet ending. Both choices must
    // reach safe ground before a title reload can take the player away.
    this.toBell('b_village');
    if (w.bells.includes('b_village')) w.lastBell = 'b_village';
    this.player.status.length = 0;
    this.player.talk(false);
    this.mode = 'play';
    this.gather();
    const saved = this.store.writeVerified('auto', this.save);
    if (saved && quit) { location.reload(); return; }
    this.uiChanged();
    if (saved) this.saveT = 90;
    else this.warn('Your ending could not be saved. Stay here and try a manual save.');
  }
  // ---------- travel
  private entering = false;
  async fade(f: () => void | Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.player.talk(true);
    this.fader.classList.add('on');
    try {
      await new Promise(r => setTimeout(r, 400));
      await f();
      await new Promise(r => setTimeout(r, 180));
    } finally {
      this.player.talk(false);
      this.fader.classList.remove('on');
      this.busy = false;
    }
  }
  /** Walks through a portal. A cold door borrows the opaque part of the fade.
   * The old scene remains intact until the new room can accept the player. */
  async goto(z: Zone) {
    if (this.busy) return;
    if (this.combat.inCombat > 0 && this.enemies.some(e => e.engaged && e.def.boss)) return this.warn('There is no leaving now');
    const from = this.world.zone;
    this.audio.play('door');
    await this.fade(async () => {
      if (z !== 'vale' && !this.world.built.has(z)) {
        this.entering = true;
        this.fader.textContent = dungeon(z)!.name;
        try { await this.world.finishEntrance(z); }
        finally { this.fader.textContent = ''; this.entering = false; }
      }
      this.combat.clear();
      this.things.clearDrops();
      this.spawner.clear();
      this.world.setZone(z);
      const t = z === 'vale' ? this.doorTo(from) : this.world.things.find(x => x.id === 'to_' + from);
      if (z === 'vale') {
        this.place(t!.x,t!.z+3.2,0,t!.y-1.4);
        this.fresh = true;
      } else {
        const e = this.world.interior(z).entry;
        if (t) this.place(t.x,t.z+3.2,0);
        else this.place(e[0],e[1],e[2]);
        this.spawner.enterInterior(z);
      }
    });
    if (z !== 'vale') {
      this.bus.emit('reach',{ id:z });
      const d = dungeon(z)!;
      this.bus.emit('banner',{ title:d.name, sub:d.sub });
    }
    this.autosave();
  }
  /** After a fall: back to firm ground, a little the worse for it. */
  async slip(x: number, z: number, yaw: number) { if (this.busy) return; this.audio.play('blink'); await this.fade(() => { const p = this.player; this.combat.lock = null; this.place(x, z, yaw); p.hp = Math.max(1, p.hp - p.maxHp * 0.12); }); }
  canTravel(): true | string { return this.world.zone !== 'vale' ? 'You cannot hear the bells from down here.' : this.combat.inCombat > 0 ? 'Not while something is hunting you.' : !this.save.world.bells.length ? 'Ring a bell to be able to return to it from anywhere.' : true; }
  travel(id: string) { this.audio.play('bellshrine'); void this.fade(() => { this.toBell(id); const w = this.save.world; w.hours += 0.5; if (w.hours >= 24) { w.hours -= 24; w.day++; } }).then(() => { this.bus.emit('banner', { title: BELL_NAMES[id] }); this.autosave(); }); }
  private toBell(id: string) {
    const out = this.world.out.things.find(t => t.id === id && t.kind === 'bell');
    const under = dungeonOfBell(id);
    const inn = under && this.world.interior(under.id).b.things.find(t => t.id === id && t.kind === 'bell');
    this.combat.clear();
    this.things.clearDrops();
    this.spawner.clear();
    if (inn) {
      this.world.setZone(under!.id);
      const nav = this.world.here!.nav;
      const s = [[-3, 0], [0, 3], [3, 0], [0, -3], [-2.2, 2.2], [2.2, 2.2]]
        .find(([x, z]) => !nav.blocked(inn.x + x, inn.z + z)) ?? [-3, 0];
      this.place(inn.x + s[0], inn.z + s[1], Math.PI);
      this.spawner.enterInterior(under!.id);
      return;
    }
    this.world.setZone('vale');
    if (out) {
      const b = BELLS.find(x => x.id === id) ?? out, nav = this.world.nav;
      // Approach the edge of the interaction circle. Wrenhollow's raised
      // stone base is larger than the normal arrival radius by itself.
      const near = out.r - 0.3;
      // Deepdelve sits on a shelf. Arrive beside its bell, facing the mine.
      // Looking downhill pushes the camera into the slope and hides the hero.
      const mine = id === 'b_mine' ? this.doorTo('mine') : undefined;
      let s: [number, number] = [b.x, b.z + near];
      for (let i = 0; i < 16; i++) {
        const a = (i + (mine ? 1 : 0)) * 0.785, r = i < 8 ? near : near + 1.2;
        const x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
        if (!nav.blocked(x, z)) { s = [x, z]; break; }
      }
      const yaw = mine ? Math.atan2(mine.x - s[0], mine.z - s[1]) : Math.atan2(s[0] - b.x, s[1] - b.z);
      this.place(s[0], s[1], yaw);
    } else this.place(START.x, START.z, START.yaw);
    this.fresh = true;
  }
  respawn() {
    void this.fade(() => { const lost = Math.floor(this.save.player.gold * 0.1); this.save.player.gold -= lost; this.player.revive(); this.toBell(this.save.world.lastBell); this.npcs.forEach(n => { if (n.id === 'marl' && !this.save.world.defeated.includes('marl')) n.hidden = false; }); this.dying = 0; if (lost) this.bus.emit('toast', { text: `${lost} gold lost along the way`, icon: 'two-coins' }); }).then(() => { this.player.state = 'move'; this.uiChanged(); this.autosave(); }); }
  // ---------- conversation
  talkNpc(n: NPC) { const b = this.barks.get(n); if (b) { n.faceTo(this.player.x, this.player.z, 99, 1); this.audio.play('talk', n, 0.9 + n.name.length * 0.05); const L = AFTERWARDS[this.save.world.flags.ending] ?? b.lines(viewOf(this.save)); this.hud.hint(`<b>${n.name}</b><br>${L[b.i++ % L.length]}`, 6); return; } if (!this.story.meet(n)) this.talk(n.id, n); }
  /** `skip` lets Escape leave the scene; `then` runs once it has closed. */
  talk(id: string, n?: NPC, o: { name?: string; title?: string; pitch?: number; skip?: boolean; open?: Beat; then?: () => void } = {}) {
    const p = this.player, e = this.enemies.find(x => x.def.id === id), who = n ?? e ?? null, h = n ? n.headY : e ? 2.9 : 1.6; this.after = null; if (n) n.talking = true; p.talk(true, who ?? undefined); if (who) { const dx = p.x - who.x, dz = p.z - who.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, big = e ? 1.8 : 1; let side = 1; const mk = (s: number) => new THREE.Vector3(who.x + ux * 2.5 * big + uz * 1.15 * s, who.y + h * 0.95, who.z + uz * 2.5 * big - ux * 1.15 * s); const free = (v: THREE.Vector3) => this.phys.los(who.x, who.y + h * 0.9, who.z, v.x, v.y, v.z); if (!free(mk(1)) && free(mk(-1))) side = -1; const pos = mk(side); if (!free(pos)) pos.lerp(new THREE.Vector3(who.x, who.y + h, who.z), 0.35); this.camera.cine = { pos, look: new THREE.Vector3(who.x - uz * 0.25 * side, who.y + h * 0.84, who.z + ux * 0.25 * side), k: 1 }; }
    this.screens.onClose = () => { if (n) n.talking = false; this.stage.clear(); p.talk(false); this.camera.cine = null; const f = this.after; this.after = null; f?.(); o.then?.(); this.autosave(); }; const hold = this.stage.beat(o.open), as = speaker(id); const cb = this.screens.onClose; this.screens.talk(id, o.name ?? as.name, o.title ?? as.title, o.pitch ?? as.pitch, o.skip, hold); this.screens.onClose = cb;
  }
  get dialogueOpen() { return this.screens.kind === 'dialogue'; }
  get uiOpen() { return this.screens?.open ?? false; }
  get hudVisible() { return this.mode === 'play' && (!this.uiOpen || this.dialogueOpen) && !this.player.dead; }
  get prompt() { return this.things.target?.label ?? null; }
  questMark(id: string): string { for (const q of this.quests.active()) if (this.quests.objectives(q).some(o => !o.ok && ((o.type === 'talk' && o.target === id) || (o.type === 'flag' && o.at === id)))) return '?'; const v = this.quests.isDone('m1'); if (id === 'maud') return v && !this.save.quests.m2 ? '!' : ''; return QUESTS.some(q => !q.main && q.giver === id && !this.save.quests[q.id]) && !this.save.world.flags.ending ? '!' : ''; }
  /** The door in the Vale that leads, in the end, to a dungeon. */
  private doorTo(z: Zone) { for (let f = dungeon(z)?.from; f && f !== 'vale'; f = dungeon(z)?.from) z = f; return this.world.out.things.find(t => t.id === 'to_' + z); }
  overworldPos() { if (this.world.zone === 'vale') return { x: this.player.x, z: this.player.z }; const t = this.doorTo(this.world.zone)!; return { x: t.x, z: t.z }; }
  /** Where the tracked objective is. With `map`, always in overworld coordinates. */
  marker(map = false): { x: number; y: number; z: number } | null {
    const id = this.save.world.tracked, next = this.quests.waiting(); if (!next && (!id || !this.quests.isActive(id))) return null; const o = next ? { at: next.giver } : this.quests.nextAim(id!, this.world.zone); if (!o?.at) return null; const W = this.world, zone = W.zone, thing = (L: typeof W.things, i: string) => { const t = L.find(q => q.id === i); return t ? { x: t.x, y: t.y, z: t.z } : null; }; let pos: { x: number; y: number; z: number } | null = null, where: Zone = 'vale';
    if (o.at === 'keepdoor') pos = thing(W.out.things, 'to_undercroft'); else if (o.at === 'innergate') { where = 'undercroft'; const s = this.enemies.find(e => e.unique === 'keysinger' && !e.dead); pos = s && !Inv.count(this.save.player, 'undercroft_key') ? { x: s.x, y: s.y + 1.5, z: s.z } : thing(W.things, 'inner_gate'); } else if (o.at === 'boss') { where = 'undercroft'; const b = W.built.get('undercroft')?.boss; pos = b ? { x: b[0], y: 1.5, z: b[1] } : null; } else if (o.at === 'names') { const L = W.out.things.filter(t => t.data === 'name_stone' && !this.things.gone(t)).sort((a, b) => dist2(a.x, a.z, this.player.x, this.player.z) - dist2(b.x, b.z, this.player.x, this.player.z))[0]; if (L) { const l = [...LOCATIONS].sort((a, b) => dist2(a.x, a.z, L.x, L.z) - dist2(b.x, b.z, L.x, L.z))[0]; pos = { x: l.x, y: this.phys.groundAt(l.x, l.z), z: l.z }; } }
    else if (o.at.includes('/')) { const [z, i] = o.at.split('/'); where = z as Zone; if (z === zone) pos = thing(W.things, i); } else { const n = this.npcs.find(q => q.id === o.at); const post = NPCS.find(q => q.id === o.at)?.posts?.find(q => q.if(viewOf(this.save))); if (post && post.zone !== zone) where = post.zone as Zone; else if (n) { where = n.zone as Zone; pos = { x: n.x, y: n.y + 1, z: n.z }; } else if (LOC[o.at]) pos = { x: LOC[o.at].x, y: this.phys.groundAt(LOC[o.at].x, LOC[o.at].z), z: LOC[o.at].z }; else pos = thing(W.out.things, o.at); }
    if (where !== 'vale' && where !== zone && zone === 'vale' || where !== 'vale' && map) return this.doorTo(where) ?? null; if (where === zone) return pos; for (let f: Zone | undefined = where, down: Zone = where; f; down = f, f = dungeon(f)?.from) if (f === zone) return thing(W.things, 'to_' + down); return map ? pos : thing(W.things, 'exit_' + zone);
  }
  fogMask() { return drawFog(this.save.world.seen, this.save.world.discovered, this.paper); }
  // ---------- input and events
  uiChanged() {
    const play = this.mode === 'play' && !this.uiOpen && !this.player?.dead;
    if (this.input.enabled !== play) {
      if (this.lowPower) this.last = performance.now();
      this.input.reset();
    }
    this.input.enabled = play;
    if (play) {
      if (this.wantLock || matchMedia('(pointer:fine)').matches) this.input.lock();
    } else {
      this.player?.letGo();
      this.input.release();
    }
    this.wantLock = play;
  }
  private key(c: string): boolean {
    this.lessons.pressed(c);
    if (c === 'F4') { this.hud.toggleTelemetry(); return true; } if (c === 'F6' && 'game' in window) { this.combat.showHits(); return true; } if (c === 'F3') { this.dev = this.dev ? (this.dev.remove(), null) : el('<div class="dev"></div>', this.ui); return true; } if (this.uiOpen) return this.screens.key(c); if (this.mode !== 'play' || this.player.dead || this.busy) return false; const b = this.settings.binds; if (this.command.open) return this.command.key(c); if (c === b.command) { if (this.player.state !== 'sleep' && this.player.state !== 'talk') { this.command.toggle(); this.player.letGo(); } return true; }
    if (c === 'Escape') { this.screens.pause(); return true; } if (this.player.state === 'sleep') return false; if (this.lessons.key(c)) return true; if (c === b.inventory) { this.screens.panel('inventory'); return true; } if (c === b.arms) { this.screens.panel('arms'); return true; } if (c === b.journal) { this.screens.panel('journal'); return true; } if (c === b.map) { this.screens.panel('map'); return true; } if (c === b.save) { this.bus.emit('toast', this.saveTo('auto') ? { text: 'Saved to the autosave slot' } : { text: 'Could not save: browser storage is full or blocked', kind: 'warn' }); return true; } return false;
  }
  private events() {
    this.bus.on('flag', e => { if (e.id === 'hummed') this.audio.sheath(this.player); }); this.bus.on('playerDied', () => { this.save.world.deaths++; this.dying = 2.6; this.combat.lock = null; if (this.command.open) this.command.toggle(); this.input.enabled = false; }); this.bus.on('questStage', e => { if (e.id === 'm1' && this.quests.stage('m1') === 1) { this.save.world.flags.q_m1 = 1; this.lessons.teach('fight'); } if (this.mode === 'play') setTimeout(() => this.autosave(), 50); }); this.bus.on('questDone', () => { if (this.mode === 'play') setTimeout(() => this.autosave(), 50); }); this.bus.on('inventoryChanged', () => this.bus.emit('collect', { id: '', qty: 0 }));
  }
  applyQuality() { const q = QUALITY[this.settings.quality]; this.pipeline.setQuality(q); this.world.setQuality(q); }
  // ---------- simulation
  private step(dt: number) {
    const p = this.player, w = this.save.world, inp = this.input; this.time += dt; w.hours += dt / HOUR_SECONDS; if (w.hours >= 24) { w.hours -= 24; w.day++; } w.playSeconds += dt;
    if (!this.dialogueOpen && !p.dead && p.state !== 'sleep' && !this.busy) { if (inp.hit('lock')) this.combat.cycleLock(this.camera.yaw); if (inp.hit('interact') && !this.command.open) { const x = this.combat.executable(); if (x) p.executeFoe(x); else this.things.target?.go(); } }
    const hp = p.hp; p.update(dt, inp, this.camera.yaw, this.combat.lock, this.command.open); for (const n of this.npcs) if (!n.hidden && n.zone === this.world.zone) n.update(dt, w.hours); for (const e of this.enemies) if (e.active) e.update(dt); this.separate(); this.combat.update(dt); if (p.hp < hp - 0.5) this.hurt = Math.min(1, this.hurt + (hp - p.hp) / p.maxHp * 3);
    else { this.things.update(dt); this.spawner.update(dt); this.lessons.update(dt); }
    inp.endStep();
    p.body.pos.x = p.x > 700 ? p.x : clamp(p.x, -HALF + 6, HALF - 6); p.body.pos.z = p.x > 700 ? p.z : clamp(p.z, -HALF + 6, HALF - 6);
    if (p.body.grounded && !p.dead) { this.footing.x = p.x; this.footing.y = p.y; this.footing.z = p.z; } this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.25; this.scan(); this.story.tick(0.25); } this.saveT -= dt; if (this.saveT <= 0 && this.combat.inCombat <= 0 && !p.dead && !this.dialogueOpen) this.autosave(); if (p.dead && this.dying > 0 && (this.dying -= dt) <= 0) { const b = w.lastBell; this.screens.death(b ? BELL_NAMES[b] : "Ringer's Rest"); }
  }
  /** Keeps bodies from standing inside one another. */
  private separate() { const p = this.player; if (p.dead) return; const push = (o: { x: number; z: number; radius: number; push: (x: number, z: number) => void }, heavy: number) => { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), r = p.radius + o.radius; if (d >= r || d < 0.001) return; const k = (r - d) * 1.3; if (p.state !== 'dodge') p.push((dx / d) * k * heavy, (dz / d) * k * heavy); o.push((-dx / d) * k * (1.2 - heavy), (-dz / d) * k * (1.2 - heavy)); }; for (const e of this.enemies) if (e.active && !e.dead && !e.asleep && e.def.kind !== 'dragon' && Math.abs(e.y - p.y) < 2) push(e, e.def.boss ? 1 : 0.6); for (const n of this.npcs) if (!n.hidden && Math.abs(n.y - p.y) < 2) push(n, 1); }
  private scan() {
    const p = this.player, w = this.save.world, Z = this.world.zone; if (p.dead) return; if (Z === 'vale') { const c = Math.floor((p.x + HALF) / 32), r = Math.floor((p.z + HALF) / 32); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const x = c + a, y = r + b, k = y * 20 + x; if (x >= 0 && y >= 0 && x < 20 && y < 20 && !w.seen.includes(k)) w.seen.push(k); } const l = this.world.locationAt(p.x, p.z); if (l && !w.discovered.includes(l.id)) { w.discovered.push(l.id); this.bus.emit('banner', { title: l.name, sub: l.sub }); this.audio.play('quest'); this.xp(l.hidden ? 40 : 15); this.bus.emit('reach', { id: l.id }); this.autosave(); } }
    if (Z === 'undercroft' && !this.uiOpen && !this.busy) { const r = this.enemies.find(e => e.def.id === 'regent' && !e.dead && !e.hostile); if (r && r.distTo(p) < 13) this.talk('regent'); }
    const foe = this.enemies.find(e => e.active && !e.dead && e.distTo(p) < 24); if (foe) for (const e of this.enemies) if (e.active && !e.dead && !e.asleep && e.distTo(p) < 24) { const k = this.foe(e.def.id); if (!k.seen) k.seen = 1; }
    const boss = this.enemies.some(e => e.engaged && e.def.boss && !e.dead), bl = this.world.blightAt(p.x, p.z); if (this.mode === 'play') this.audio.mood(boss ? 'boss' : this.combat.inCombat > 0 && this.lessons.cues ? 'combat' : this.world.here ? this.world.here.def.mood : bl > 0.5 ? 'hush' : dist2(p.x, p.z, 0, 108) < 50 ? 'village' : this.world.sky.dayness < 0.4 ? 'night' : 'explore');
  }
  private soundT = 0;
  /** What the music needs to know of the story and the fight. */
  private tune() { const w = this.save.world, p = this.player, k = this.combat.inCombat > 0 ? clamp(p.gauge.tempo * 0.55 + p.chain.hits / 24) : 0; return { zone: this.world.zone, hours: w.hours, bells: w.bells, voices: VOICES.map(v => holds(this.save.player, v)), mend: (this.world as { mend?: number }).mend ?? voicesHeld(this.save.player) / 4, heat: k, hushed: this.world.zone === 'undercroft' ? !w.defeated.includes('regent') : this.world.zone === 'vale' && !w.flags.ending, pace: this.mode !== 'play' || (this.uiOpen && !this.dialogueOpen) ? 0 : (this.command.open ? 0.05 : this.slowT > 0 ? 0.28 : 1) * this.speed, busy: this.combat.inCombat > 0 }; }
  private sound(dt: number) { this.soundT -= dt; const c = this.camera.cam.position, z = this.world.zone, f = this.camera.cam.getWorldDirection(new THREE.Vector3()), g = this.world.gen; if (this.soundT <= 0) { this.soundT = 0.3; let near = 0; if (z === 'vale') for (const r of [0, 8, 18, 30]) { let hit = false; for (let i = 0; i < (r ? 6 : 1); i++) { const a = i * 1.047; if (g.water(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) > g.height(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r)) hit = true; } if (hit) { near = 1 - r / 40; break; } } this.amb.water = near; this.amb.falls = z === 'vale' ? clamp(1 - Math.hypot(c.x + 102, c.z + 97) / 75) ** 2 : 0; let fire = 1e9; for (const l of this.world.lightSpecs) if (l.fire) fire = Math.min(fire, Math.hypot(l.x - c.x, l.z - c.z, l.y - c.y)); this.amb.fire = clamp(1 - fire / 11); this.amb.roof = this.world.weather.rain > 0.02 && this.world.covered(c) ? 1 : 0; this.amb.forest = z === 'vale' ? g.splatAt(clamp(c.x, -319, 319), clamp(c.z, -319, 319)).forest : 0; } this.audio.update(dt, { position: c }, f, { ...this.amb, underwater: this.world.underwater, day: this.world.sky.dayness, rain: this.world.weather.rain, wind: this.world.weather.wind ?? 0.6 + this.world.sky.overcast * 0.6, blight: this.world.blightAt(this.player.x, this.player.z), inside: !!this.world.here?.def.air, ...this.tune() }); }
  private amb = { water: 0, falls: 0, fire: 0, forest: 0, roof: 0 };
  uncapped = false;
  private readonly lowPower = lowPowerLink();
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    // Menus are DOM based. No need to keep rendering the frozen world at
    // combat speed. Preserve the clock for the first frame after returning.
    // Simulation must not continue behind a cold portal while a save, timer
    // or enemy can still refer to the departure zone.
    if (this.entering || (!this.uncapped && document.hidden)) { this.last = now; return; }
    const idle = this.mode === 'play' && this.uiOpen && !this.dialogueOpen;
    const still = this.lowPower;
    const budget = idle ? (still ? 190 : 81) :
      this.mode === 'menu' ? (still ? 94 : 48) : this.settings.fpsCap === 30 ? 31 : 15;
    if (!this.uncapped && now - this.last < budget) return;
    const raw = (now - this.last) / 1000, dt = Math.min(0.1, Math.max(0.0001, raw)), t0 = performance.now(); this.last = now;
    this.updates.tick(idle ? Math.min(.25,raw) : dt, this.calm);
    const p = this.player, paused = this.uiOpen && !this.dialogueOpen && this.mode !== 'menu' && this.mode !== 'create'; let sdt = 0, alpha = 1;
    if (this.mode === 'play' && !paused) { let s = 1; if (this.slowT > 0) { this.slowT -= dt; s = 0.28; } if (this.command.open) s = 0.05; sdt = dt * s * this.speed; this.acc = Math.min(this.acc + sdt, STEP * 12); if (!this.dialogueOpen) { if (this.command.open) { this.input.look(); if (this.input.mouseHit(0)) { this.command.click(); this.input.endStep(); } } const l = this.input.look(); this.camera.look(l.x, l.y, l.w, this); } while (this.acc >= STEP) { this.acc -= STEP; this.step(STEP); } alpha = this.acc / STEP; } else if (this.mode === 'play') alpha = 1; else { this.time += dt; sdt = dt; p.beginStep(); p.anim?.loco({ Idle: 1 }, 0); }
    let ddt = dt; if (this.lean > 1 && this.mode === 'play' && !paused) { const O = this.owed; O[0] += sdt; O[1] += dt; if (++O[2] % this.lean) { this.camera.update(dt, this, p.root.position); return; } sdt = O[0]; ddt = O[1]; O[0] = O[1] = 0; }
    p.render(alpha, sdt); for (const n of this.npcs) { if (n.zone !== this.world.zone) n.root.visible = false; else n.render(alpha, sdt); } for (const e of this.enemies) if (e.active) e.render(alpha, sdt); if (sdt) this.life.update(sdt);
    if (this.mode === 'menu') { const a = this.time * 0.02, y = this.phys.groundAt(START.x, START.z); this.camera.snap(START.x, y, START.z, Math.PI * 0.8); this.camera.cine = { pos: new THREE.Vector3(START.x - 4.2 + Math.sin(a) * 1.2, y + 2.3 + Math.sin(a * 1.7) * 0.25, START.z + 6.6), look: new THREE.Vector3(START.x + 6 + Math.sin(a) * 3, y + 0.4, START.z - 30), k: 1 }; } else if (this.mode === 'create') { const y = p.y, f = p.yaw; this.camera.cine = { pos: new THREE.Vector3(p.x + Math.sin(f + 0.25) * 3.6, y + 1.45, p.z + Math.cos(f + 0.25) * 3.6), look: new THREE.Vector3(p.x - Math.cos(f) * 1.1, y + 1.0, p.z + Math.sin(f) * 1.1), k: 1 }; }
    this.camera.update(this.mode === 'play' && paused ? 0.0001 : dt, this, p.root.position); this.world.voices = voicesHeld(this.save.player); this.world.update(sdt, this.time, this.save.world.hours, this.camera.cam, p.root.position, this.save.world.flags, innerHeight * this.pipeline.renderer.getPixelRatio()); this.sound(ddt); this.hud.update(ddt);
    const fx = this.pipeline.fx; this.hurt = Math.max(0, this.hurt - dt * 1.8); fx.hurt = this.hurt; const lf = p.hp / Math.max(1, p.maxHp); fx.lowHp = this.mode === 'play' && !p.dead ? clamp((0.32 - lf) / 0.32) : 0; fx.hush = damp(fx.hush, this.mode === 'play' ? this.world.blightAt(p.x, p.z) * (this.save.world.flags.ending ? 0 : 0.28) : 0, 2, dt); fx.desat = damp(fx.desat, p.dead ? 0.85 : 0, 2.2, dt);
    this.pipeline.render(this.world.scene, this.camera.cam, () => this.world.prepare(this.pipeline.renderer, this.camera.cam)); this.measure(raw * 1000, performance.now() - t0);
  };
  private measure(ms: number, cpu: number) { const f = this.perf; f.n++; f.sum += ms; f.cpuSum += cpu; f.max = Math.max(f.max, ms); f.frames.push(ms); if (f.frames.length > 7200) f.frames.shift(); if (f.sum < 500) return; f.ms = f.sum / f.n; f.fps = 1000 / f.ms; f.worst = f.max; f.cpu = f.cpuSum / f.n; f.n = f.sum = f.max = f.cpuSum = 0; if (this.dev) this.dev.textContent = `${f.fps.toFixed(0)} fps   ${f.ms.toFixed(1)} ms (worst ${f.worst.toFixed(1)})\ncpu ${f.cpu.toFixed(1)} ms   ${this.settings.quality}\n${this.pipeline.drawCalls} draws   ${(this.pipeline.triangles / 1e6).toFixed(2)} M tris\n${this.enemies.filter(e => e.active && !e.dead).length} foes / ${this.enemies.length}   ${this.npcs.filter(n => n.root.visible).length} folk\n${this.world.zone} ${this.player.x.toFixed(1)}, ${this.player.y.toFixed(1)}, ${this.player.z.toFixed(1)}`; }
}
