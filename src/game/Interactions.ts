import * as THREE from 'three';
import type { BattleTally } from '../combat/Battle';
import type { Game } from '../core/Game';
import type { Interactable } from '../world/Builder';
import type { NPC } from '../entities/NPC';
import { ITEMS, RARITY_ORDER } from '../data/items';
import { CHESTS } from '../data/loot';
import { BELL_NAMES } from '../data/locations';
import { LORE } from '../data/dialogue';
import { stairShown } from '../world/Interiors';
import { dungeon, type Zone } from '../world/dungeons';
import { BUILT } from '../data/voices';
import { undercroftShut, wantsFlame } from '../quests/settle';
import * as Inv from '../inventory/Inventory';

const REGROW_H = 40, VOICES = ['voice_root', 'voice_stone', 'voice_water'];
/** Ways that are not there yet. The stair to the belfry stays out of sight until its fight is done. */
const SHUT: Record<string, (f: Record<string, number>) => boolean> = { rootvault: f => !f.root_open, belfry: f => !stairShown(f) };
interface Drop { battle: BattleTally | null; x: number; y: number; z: number; items: [string, number][]; gold: number; obj: THREE.Object3D; t: number }
export type Target = { label: string; x: number; z: number; go: () => void };
/** Everything the interact key can do, plus things struck by weapons and loot on the ground. */
export class Interactions {
  readonly drops: Drop[] = []; private chime: number[] = []; private swings = new Map<string, number>(); target: Target | null = null; private shine = 0; private bagGeo = new THREE.IcosahedronGeometry(0.2, 1); private bagMat = new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 0.9, flatShading: true });
  constructor(private g: Game) {}
  private get w() { return this.g.save.world; }
  private get now() { return this.w.day * 24 + this.w.hours; }
  private all() { return [...this.g.world.out.things, ...[...this.g.world.built.values()].flatMap(i => i.b.things)]; }
  private lid(t: Interactable, k: number) { const l = t.obj!.getObjectByName('chest_lid') ?? t.obj!.getObjectByName('chest_gold_lid'); if (l) l.rotation.x = -1.9 * k; }
  /** Marl's glass tongue and the voice in the Choir are two things once the Choir exists. */
  private marls(t: Interactable) { return t.id === 'p_water' && t.x < 700; }
  private key(t: Interactable) { return this.marls(t) && BUILT.has('choir') ? 'p_tongue' : t.id; }
  gone(t: Interactable) { return this.w.opened.includes(this.key(t)) || (this.marls(t) && (!!this.w.flags.marl_peace || Inv.count(this.g.save.player, 'voice_water') > 0)); }
  private grown(t: Interactable) { const h = this.w.harvested[t.id]; return h === undefined || this.now - h > REGROW_H; }
  /** Puts chests, pickups and plants into their saved state. */
  restore() { for (const t of this.all()) { if (t.kind === 'chest') this.lid(t, this.gone(t) ? 1 : 0); if (t.kind === 'pickup') t.obj!.visible = !this.gone(t); if (t.kind === 'harvest') t.obj!.visible = this.grown(t); } }
  private reachable(x: number, y: number, z: number, auto: boolean) {
    const g = this.g, p = g.player;
    if (p.dead) return false;
    const distance = Math.hypot(x - p.x, z - p.z), height = Math.abs(y - p.y);
    const near = auto ? g.settings.autoLoot && distance < 4 && height < 1.8 : distance <= 2.4 && height <= 2.3;
    return near && g.phys.los(p.x, p.y + 1, p.z, x, y + 0.5, z);
  }
  private collect(items: Drop['items'], gold: number, battle: BattleTally | null) {
    const g = this.g;
    for (const [id, n] of items) g.give(id, n);
    if (gold) {
      g.gold(gold);
      if (battle && battle === g.combat.tally) battle.gold += gold;
    }
    g.audio.play('pickup');
  }
  drop(x: number, y: number, z: number, items: Drop['items'], gold: number) {
    const battle = this.g.combat.tally;
    // A running player can already be out of range when the death animation finishes.
    if (this.reachable(x, y, z, true)) return this.collect(items, gold, battle);
    const obj = new THREE.Mesh(this.bagGeo, this.bagMat);
    obj.scale.set(1, 1.15, 1);
    obj.castShadow = true;
    obj.position.set(x, y + 0.2, z);
    this.g.world.scene.add(obj);
    this.drops.push({ x, y, z, items, gold, obj, battle, t: 0 });
  }
  clearDrops() { for (const d of this.drops) d.obj.removeFromParent(); this.drops.length = 0; }
  private take(d: Drop) {
    const i = this.drops.indexOf(d);
    if (i < 0) return;
    this.drops.splice(i, 1);
    d.obj.removeFromParent();
    this.collect(d.items, d.gold, d.battle);
  }
  private purse(d: Drop): Target | null {
    const near = () => this.reachable(d.x, d.y, d.z, false);
    if (!near()) return null;
    const contents = d.items.length ? d.items.map(i => ITEMS[i[0]].name.toLowerCase()).join(', ') : 'coins';
    return { label: 'Pick up ' + contents, x: d.x, z: d.z, go: () => { if (near()) this.take(d); } };
  }
  private act(t: Interactable): Target | null {
    const g = this.g, w = this.w, p = g.player, at = (label: string, go: () => void): Target => ({ label, x: t.x, z: t.z, go });
    switch (t.kind) {
      case 'use': { const l = t.label!(); return l ? at(l, () => t.use!()) : null; }
      case 'door': return at(t.label!()!, () => { g.audio.play('door', t); t.use!(); g.phys.step(); });
      case 'chest': return this.gone(t) ? null : at('Open chest', () => { w.opened.push(t.id); p.gesture('Interact', 0.7); g.audio.play('chest', t); this.lids.push({ t, k: 0 }); const c = CHESTS[t.id]; for (const [id, n] of [...(c?.items ?? [])].sort((a, b) => RARITY_ORDER.indexOf(ITEMS[a[0]].rarity) - RARITY_ORDER.indexOf(ITEMS[b[0]].rarity))) g.give(id, n); if (c?.gold) g.gold(c.gold); g.autosave(); setTimeout(() => { g.world.particles.emit({ x: t.x, y: t.y + 0.5, z: t.z, n: 26, spread: 0.4, up: 2, life: 1.2, size: 0.12, color: 0xffd27a, glow: 1 }); }, 450); });
      case 'bell': return at(w.bells.includes(t.id) ? 'Ring the bell and rest' : `Ring the bell at ${BELL_NAMES[t.id].replace(/^The /, 'the ')}`, () => this.ring(t));
      case 'harvest': return !this.grown(t) ? null : at(`${t.data === 'iron_ore' ? 'Mine' : 'Gather'} ${ITEMS[t.data!].name.toLowerCase()}`, () => { w.harvested[t.id] = this.now; const ore = t.data === 'iron_ore'; p.gesture(ore ? '1H_Melee_Attack_Chop' : 'PickUp', 0.75); g.give(t.data!, ore ? 2 : 1); setTimeout(() => { g.audio.play(ore ? 'mine' : 'pickup', t); t.obj!.visible = false; g.world.particles.emit({ x: t.x, y: t.y + 0.3, z: t.z, n: 14, vel: 2.4, up: 1, life: 0.7, size: 0.13, color: ore ? 0xa05a48 : 0xaef0d8, gravity: ore ? 8 : 0, glow: ore ? 0 : 1 }); }, 380); });
      case 'pickup': return this.gone(t) || !t.obj!.visible ? null : at(`Take the ${(this.key(t) === 'p_tongue' ? ITEMS.dry_tongue : ITEMS[t.data!]).name.replace(/^The /, '')}`, () => { if (t.id === 'p_root' && !w.flags.root_open) return g.warn('Roots have closed over it. Something here must open them.'); if (this.marls(t) && !w.defeated.includes('marl')) return g.warn('Not while Red Marl stands. Settle it with her first.'); if (t.id === 'p_stone' && !w.defeated.includes('guardian')) return g.warn('The Listener will not let it go while it stands.'); w.opened.push(this.key(t)); t.obj!.visible = false; p.gesture('PickUp', 0.6); g.audio.play(ITEMS[t.data!].kind === 'quest' ? 'bellshrine' : 'pickup', t); if (this.marls(t)) g.effect('tongue'); else g.give(t.data!, 1); g.autosave(); });
      case 'chime': return w.flags.root_open ? null : at('Strike the chime stone', () => { p.gesture('Interact', 0.4); this.strike(t); });
      case 'read': return LORE[t.id] ? at('Read', () => g.screens.read(t.id)) : null;
      case 'portal': return SHUT[t.data!]?.(w.flags) ? null : at(t.label?.() ?? dungeon(t.data!)?.enter ?? 'Return to the Vale', () => { if (t.data === 'gale' && !w.flags.rv_keeper && !Inv.count(g.save.player, 'voice_root')) return g.warn('Silence the Antlered Warden to open the boughs.');
        if (t.data === 'storm' && !w.defeated.includes('guardian') && !Inv.count(g.save.player, 'voice_stone')) return g.warn('The Stone Listener bars the way.');
        if (t.data === 'foundry' && !w.flags.gate_open) return g.warn('The lift moves only once the gate has opened.');
        if (t.data === 'choir' && !w.flags.choir_open) {
          if (!Inv.count(g.save.player, 'voice_water') && !Inv.count(g.save.player, 'dry_tongue')) return g.warn('The font needs the glass tongue. Ask Red Marl at the stockade.');
          Inv.remove(g.save.player, 'dry_tongue', 1); g.flag('choir_open'); g.audio.play('bellshrine', t);
        }
        if (t.data === 'vale' && g.combat.lock?.def.id === 'regent') return; if (t.data === 'undercroft' && g.world.zone === 'vale' && undercroftShut(g.save)) return g.warn(Inv.count(g.save.player, 'voice_flame') ? 'It knows the fourth voice, and still it waits. Anselm is down in the foundry, and you have not said a word to him.' : 'Dead metal. It has heard Root, Stone and Water, and it is waiting for one more. There is heat coming up from under the courtyard.'); void g.goto(t.data as Zone); });
      case 'gate': return w.flags.gate_open ? null : at('Speak to the gate', () => { const n = VOICES.filter(v => Inv.count(g.save.player, v)).length; if (n < 3) return g.warn(n ? `The gate hums, and stops. It has heard ${n} of three voices.` : 'Three mouths are carved in the gate, and all of them are silent.'); g.openGate(); });
      case 'innergate': return w.flags.inner_gate ? null : at('Unlock the inner gate', () => { if (wantsFlame(g.save)) return g.warn('The key turns, and the gate does not. It wants a fourth voice.'); if (!Inv.count(g.save.player, 'undercroft_key')) return g.warn('Locked. The key is still down here with someone.'); g.openInner(); });
      case 'crack': return w.flags.crack ? null : at('Examine the wall', () => g.hud.hint('The mortar has gone soft. One heavy blow might bring it down.', 5));
      case 'ninth': if (!w.defeated.includes('regent') || w.flags.ending) return null; if (BUILT.has('belfry') && t.id !== 'ninth_belfry') return at('Listen to the Ninth Bell', () => g.hud.hint('Something very large turns over inside it, and is quiet again.', 5)); return BUILT.has('belfry') && !w.flags.dragon_calm ? null : at('Stand beneath the Ninth Bell', () => (BUILT.has('belfry') && !w.flags.idony_asked ? g.warn('Not before somebody has asked Idony.') : g.talk('ninth')));
    } return null;
  }
  private ring(t: Interactable) {
    const g = this.g, w = this.w, first = !w.bells.includes(t.id); if (g.combat.inCombat > 0) return g.warn('Not while something is hunting you'); this.swings.set(t.id, 2.4); g.player.gesture('Interact', 0.8); g.audio.shrine(t.id, t); g.world.particles.emit({ x: t.x, y: t.y + 0.4, z: t.z, n: 60, vel: 3, life: 1.8, size: 0.16, color: 0xffcf80, glow: 1 });
    w.lastBell = t.id; const p = g.player; p.hp = g.stats.maxHp; p.mp = g.stats.maxMp; p.sp = g.stats.maxSp; p.status.length = 0; if (first) { w.bells.push(t.id); g.xp(20); g.bus.emit('toast', { text: t.id === 'b_undercroft' ? 'If you fall, you will wake here' : `${BELL_NAMES[t.id]} will carry you here again`, kind: 'quest', icon: 'ringing-bell' }); } else g.bus.emit('toast', { text: 'Rested. The Vale stirs again.', icon: 'ringing-bell' });
    if (t.id === 'b_village' && (g.quests.stage('m1') === 1)) g.flag('rang_village'); g.spawner.reset(); g.saveTo('auto');
  }
  private strike(t: Interactable) {
    if (this.w.flags.root_open) return; const g = this.g, i = Number(t.data); g.audio.play('chime' + i, t); g.world.particles.emit({ x: t.x, y: t.y + 0.6, z: t.z, n: 22, spread: 0.5, up: 1.6, life: 1.2, size: 0.15, color: 0x8ff0e0, glow: 1 }); this.glow(t, 1); this.chime.push(i); const k = this.chime.length - 1;
    if (this.chime[k] !== k) { this.chime = []; setTimeout(() => { g.audio.play('deny'); for (const o of g.world.out.things) if (o.kind === 'chime') this.glow(o, 0); }, 500); g.hud.hint('The notes fall apart. The order matters.', 4); }
    else if (this.chime.length === 4) { this.chime = []; g.flag('root_open'); const at = g.world.marks.cageCol[0]?.translation(); for (const c of g.world.marks.cageCol) g.phys.remove(c); g.world.marks.cageCol.length = 0; g.phys.step(); g.audio.play('gate', t); g.shake(0.6); g.bus.emit('toast', { text: 'The roots let go', kind: 'quest', icon: 'ancient-columns' }); if (at) g.world.refreshNav(at.x, at.z); g.autosave(); }
  }
  private glow(t: Interactable, k: number) { const m = (t.obj as THREE.Mesh)?.material as THREE.MeshStandardMaterial | undefined; if (m?.emissive) m.emissiveIntensity = k; }
  /** Weapon arcs passing through scenery. */
  swing(x: number, z: number, heavy: boolean, set: Set<object>) { const g = this.g; for (const t of g.world.things) { if (set.has(t) || Math.hypot(t.x - x, t.z - z) > 1.9) continue; if (t.struck) { set.add(t); t.struck(heavy); } if (t.kind === 'chime') { set.add(t); this.strike(t); } if (t.kind === 'crack' && !this.w.flags.crack) { set.add(t); if (!heavy) { g.audio.play('hit_stone', t); g.hud.hint('It shifted. Hit it harder.', 3); } else { g.flag('crack'); g.world.restore({ crack: 1 }); g.world.refreshNav(t.x, t.z); g.audio.play('slam', t); g.shake(0.8); g.world.particles.emit({ x: t.x, y: t.y, z: t.z, n: 60, spread: 1.4, vel: 4, up: 2, life: 1.3, size: 0.5, grow: 1.6, kind: 2, color: 0x8a8590, alpha: 0.6 }); } } } }
  private lids: { t: Interactable; k: number }[] = [];
  update(dt: number) {
    const g = this.g, p = g.player; g.world.here?.logic?.update?.(dt, g); for (const l of this.lids) { l.k = Math.min(1, l.k + dt * 2.2); this.lid(l.t, 1 - (1 - l.k) ** 3); } this.lids = this.lids.filter(l => l.k < 1);
    for (const [id, a] of this.swings) { const t = g.world.things.find(q => q.id === id), n = a - dt * 0.7; if (t?.obj) t.obj.rotation.z = n > 0 ? Math.sin(g.time * 6) * 0.22 * n : 0; if (n <= 0) this.swings.delete(id); else this.swings.set(id, n); }
    this.shine -= dt;
    const glint = this.shine <= 0;
    if (glint) this.shine = 0.9;
    for (const d of [...this.drops]) {
      if (this.reachable(d.x, d.y, d.z, true)) { this.take(d); continue; }
      d.t += dt;
      d.obj.rotation.y += dt;
      if (glint) g.world.particles.emit({ x: d.x, y: d.y + 0.35, z: d.z, n: 3, spread: 0.15, vy: 1.3, life: 1.3, size: 0.13, color: d.items.some(i => ITEMS[i[0]].rarity !== 'common') ? 0x8fb8ff : 0xffd27a, glow: 1 });
      if (d.t > 240) { this.drops.splice(this.drops.indexOf(d), 1); d.obj.removeFromParent(); }
    }
    if (glint) for (const t of g.world.things) if (t.kind === 'harvest' && !t.obj!.visible && this.grown(t) && Math.hypot(t.x - p.x, t.z - p.z) > 30) t.obj!.visible = true;
    // Choose the best thing in reach, favouring what the player faces.
    this.target = null; if (p.dead || p.state !== 'move' || p.busy > 0 || g.uiOpen) return; let best = 1e9; const consider = (x: number, y: number, z: number, r: number, f: () => Target | null) => { const d = Math.hypot(x - p.x, z - p.z); if (d > r || Math.abs(y - (p.y + 1)) > 2.3) return; const s = d - p.facing({ x, z }) * 0.9; if (s >= best) return; const t = f(); if (t) { best = s; this.target = t; } };
    for (const t of g.world.things) consider(t.x, t.y, t.z, t.r, () => this.act(t));
    for (const d of this.drops) consider(d.x, d.y + 1, d.z, 2.4, () => this.purse(d));
    for (const n of g.npcs) if (!n.hidden && g.combat.inCombat <= 0) consider(n.x, n.y + 1, n.z, 2.7, () => ({ label: `Talk to ${n.name}`, x: n.x, z: n.z, go: () => g.talkNpc(n as NPC) }));
  }
}
