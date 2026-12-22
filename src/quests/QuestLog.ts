import { QUEST, QUESTS, say, type Objective } from '../data/quests';
import { viewOf } from '../data/dialogue';
import type { SaveData } from '../core/GameState';
import { count } from '../inventory/Inventory';
import type { EventBus } from '../core/EventBus';

/** Quest state machine. Consumes gameplay events, advances stages, reports completion. Rewards are applied by the caller via onReward. */
export class QuestLog {
  onReward: (id: string) => void = () => {};
  constructor(private s: SaveData, private bus: EventBus) {
    bus.on('kill', e => this.event('kill', e.id, 1)); bus.on('reach', e => { this.s.world.flags['been_' + e.id] = 1; this.event('reach', e.id, 1); });
    bus.on('talk', e => this.event('talk', e.id, 1)); bus.on('flag', e => this.event('flag', e.id, 1)); bus.on('collect', () => this.recount());
  }
  setState(s: SaveData) { this.s = s; for (const id in s.quests) if (QUEST[id]) this.name(id); }
  /** Keeps the stage's own name beside its number, so that a later build can find it again. */
  private name(id: string) { const q = this.s.quests[id], at = q.done ? undefined : QUEST[id].stages[q.stage]?.id; if (at) q.at = at; else delete q.at; }
  isActive(id: string) {
    const q = this.s.quests[id];
    if (id === 'm3' && this.s.quests.m_flame && !this.s.quests.m_flame.done) return false;
    return !!q && !q.done;
  }
  isDone(id: string) { return !!this.s.quests[id]?.done; }
  stage(id: string) { return this.s.quests[id]?.stage ?? -1; }
  active() { return Object.keys(this.s.quests).filter(id => QUEST[id] && this.isActive(id)); }
  objectives(id: string): (Objective & { have: number; need: number; ok: boolean })[] {
    const q = this.s.quests[id]; if (!q || q.done) return [];
    return this.aims(id).map((o, i) => { const need = o.count ?? 1, have = Math.min(need, q.progress[i] ?? 0); return { ...o, need, have, ok: have >= need }; });
  }
  /** The compass and compact tracker point at the same unfinished step. An
   * optional route takes priority once the player has gone inside its door. */
  nextAim(id: string, zone: string) {
    const pending = this.objectives(id).filter(o => !o.ok);
    if (zone === 'vale') return pending[0];
    const local = zone === 'mine' ? 'storm' : zone === 'rootvault' ? 'gale' : zone;
    return pending.find(o => o.at?.startsWith(zone + '/') || o.at?.startsWith(local + '/')) ?? pending[0];
  }
  /** This stage's objectives as they read at the moment. */
  private aims(id: string): Objective[] { const v = viewOf(this.s); return QUEST[id].stages[this.s.quests[id].stage].objectives.map(o => ({ ...o, target: say(o.target, v), text: say(o.text, v), at: o.at && say(o.at, v) })); }
  /** A chapter nobody has offered yet although its turn has come: the player must go and ask for it. */
  waiting() { return this.s.world.flags.ending ? null : QUESTS.find((q, i, L) => q.offered && !this.s.quests[q.id] && L.slice(0, i).filter(x => x.main).every(x => this.isDone(x.id))) ?? null; }
  start(id: string) {
    if (this.s.quests[id] || !QUEST[id]) return false;
    this.s.quests[id] = { stage: 0, progress: QUEST[id].stages[0].objectives.map(() => 0) };
    if (!this.s.world.tracked || QUEST[id].main || this.isDone(this.s.world.tracked)) this.s.world.tracked = id;
    this.name(id); this.bus.emit('questStarted', { id }); this.prime(id); return true;
  }
  /** Items already held and world flags already set count immediately. */
  private prime(id: string) {
    const q = this.s.quests[id]; if (!q || q.done) return;
    this.aims(id).forEach((o, i) => {
      if (o.type === 'collect') q.progress[i] = count(this.s.player, o.target);
      if (o.type === 'flag' && this.s.world.flags[o.target]) q.progress[i] = 1;
      if (o.type === 'kill' && this.s.world.defeated.includes(o.target)) q.progress[i] = o.count ?? 1;
      if (o.type === 'reach' && (this.s.world.discovered.includes(o.target) || this.s.world.flags['been_' + o.target])) q.progress[i] = 1;
    });
    this.check(id);
  }
  private recount() { for (const id of this.active()) { const q = this.s.quests[id]; let ch = false; this.aims(id).forEach((o, i) => { if (o.type === 'collect') { const n = count(this.s.player, o.target); if (n !== q.progress[i]) { q.progress[i] = n; ch = true; } } }); if (ch) this.check(id); } }
  private event(type: Objective['type'], target: string, n: number) {
    for (const id of this.active()) {
      const q = this.s.quests[id]; let hit = false;
      this.aims(id).forEach((o, i) => { if (o.type === type && o.target === target && (q.progress[i] ?? 0) < (o.count ?? 1)) { q.progress[i] = (q.progress[i] ?? 0) + n; hit = true; } });
      if (hit) this.check(id);
    }
  }
  private check(id: string) {
    const q = this.s.quests[id], def = QUEST[id];
    if (!this.objectives(id).every(o => o.ok)) { this.bus.emit('playerChanged', {}); return; }
    if (q.stage + 1 < def.stages.length) { q.stage++; q.progress = def.stages[q.stage].objectives.map(() => 0); this.name(id); this.bus.emit('questStage', { id }); this.prime(id); }
    else { q.done = true; q.progress = []; this.name(id); if (this.s.world.tracked === id) this.s.world.tracked = this.active().find(x => QUEST[x].main) ?? this.active()[0] ?? null; this.onReward(id); this.bus.emit('questDone', { id }); }
  }
}
