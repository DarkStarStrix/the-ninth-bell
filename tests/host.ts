import { expect } from 'vitest';
import { settle } from '../src/quests/settle';
import { EventBus } from '../src/core/EventBus';
import { newGame, type SaveData } from '../src/core/GameState';
import { ENDINGS } from '../src/data/dialogue';
import { ENEMIES } from '../src/data/enemies';
import { ITEMS, SHOPS } from '../src/data/items';
import { NPCS } from '../src/data/npcs';
import { QUEST, nextChapter } from '../src/data/quests';
import { BUILT } from '../src/data/voices';
import { DialogueRunner } from '../src/dialogue/DialogueRunner';
import * as Inv from '../src/inventory/Inventory';
import { gainXp } from '../src/progression/Stats';
import { QuestLog } from '../src/quests/QuestLog';

/** Returns a complaint about an effect string, or null when it is well formed. */
export function problem(e: string): string | null {
  const [verb, a, b, ...rest] = e.split(':'), int = (s?: string) => /^-?\d+$/.test(s ?? '') && Number(s) !== 0, n = e.split(':').length - 1; if (rest.length) return 'too many parts';
  switch (verb) {
    case 'start': return n === 1 && QUEST[a] ? null : 'unknown quest';
    case 'talk': return n === 1 && NPCS.some(x => x.id === a) ? null : 'unknown npc';
    case 'flag': return n === 1 && /^\w+$/.test(a) ? null : 'bad flag';
    case 'give': case 'take': return ITEMS[a] && int(b) && Number(b) > 0 ? null : 'bad item or quantity';
    case 'gold': return n === 1 && int(a) ? null : 'bad amount';
    case 'xp': return n === 1 && int(a) && Number(a) > 0 ? null : 'bad amount';
    case 'shop': return n === 1 && SHOPS[a] ? null : 'unknown shop';
    case 'fight': return n === 1 && ENEMIES[a] ? null : 'unknown enemy';
    case 'rest': case 'tongue': case 'wake': case 'lessons': return n === 0 ? null : 'takes no argument';
    case 'ending': return n === 1 && ENDINGS[Number(a)] ? null : 'unknown ending';
    default: return 'unknown verb';
  }
}
/** The smallest host that honours dialogue effects: a save, a bus and the real quest log. */
export class Host {
  bus = new EventBus(); q: QuestLog; rewarded: string[] = []; log: string[] = [];
  constructor(readonly s: SaveData = newGame()) { this.q = new QuestLog(s, this.bus); this.q.onReward = id => { this.rewarded.push(id); const r = QUEST[id].reward; gainXp(s.player, r.xp); s.player.gold += r.gold ?? 0; r.items?.forEach(([i, n]) => Inv.add(s.player, i, n)); const next = QUEST[id].main ? nextChapter(id) : null; if (next && !QUEST[next].offered) this.q.start(next); }; }
  effect = (e: string) => {
    const bad = problem(e); if (bad) throw new Error(`${e}: ${bad}`); const [verb, a, b] = e.split(':'), p = this.s.player; this.log.push(e);
    if (verb === 'start') this.q.start(a); else if (verb === 'talk') this.bus.emit('talk', { id: a }); else if (verb === 'flag') this.flag(a); else if (verb === 'give') this.collect(a, Number(b));
    else if (verb === 'take') { if (!Inv.remove(p, a, Number(b))) throw new Error(`${e}: player does not have it`); this.bus.emit('collect', { id: a, qty: -Number(b) }); }
    else if (verb === 'gold') { p.gold += Number(a); if (p.gold < 0) throw new Error(`${e}: gold went negative`); } else if (verb === 'xp') gainXp(p, Number(a)); else if (verb === 'tongue') this.collect(BUILT.has('choir') ? 'dry_tongue' : 'voice_water'); else if (verb === 'ending') { this.flag('ending', Number(a)); settle(this.s); }
  };
  flag(f: string, v = 1) { this.s.world.flags[f] = v; this.bus.emit('flag', { id: f }); }
  collect(id: string, n = 1) { Inv.add(this.s.player, id, n); this.bus.emit('collect', { id, qty: n }); }
  kill(id: string, n = 1) { for (let i = 0; i < n; i++) this.bus.emit('kill', { id }); if (ENEMIES[id].boss) this.s.world.defeated.push(id); }
  talk(id: string) { return new DialogueRunner(id, () => this.s, this.effect); }
  /** Holds a whole conversation, choosing replies by a fragment of their text. */
  say(id: string, ...picks: string[]) {
    const r = this.talk(id), left = [...picks]; let guard = 0;
    while (!r.over) { if (guard++ > 200) throw new Error(`${id}: conversation did not end`); if (!r.choices.length) { r.next(); continue; } const want = left.shift(), i = r.choices.findIndex(c => want !== undefined && c.t.includes(want)); if (i < 0) throw new Error(`${id}: wanted "${want}" at "${r.text}", offered ${r.choices.map(c => c.t).join(' | ')}`); r.choose(i); }
    expect(left, `${id}: replies never offered`).toEqual([]);
  }
}
