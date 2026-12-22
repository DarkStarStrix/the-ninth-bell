import { describe, expect, it } from 'vitest';
import { Host, problem } from './host';
import type { SaveData } from '../src/core/GameState';
import { DIALOGUE, ENDINGS, viewOf } from '../src/data/dialogue';
import { DialogueRunner } from '../src/dialogue/DialogueRunner';
import * as Inv from '../src/inventory/Inventory';

const make = (f: (h: Host) => void) => () => { const h = new Host(); f(h); return h.s; };
const m1 = (h: Host) => { h.q.start('m1'); h.bus.emit('talk', { id: 'maud' }); h.kill('wolf', 3); h.flag('rang_village'); };
const m2 = (h: Host) => { m1(h); h.bus.emit('talk', { id: 'maud' }); h.q.start('m2'); };
const voices = (h: Host) => ['voice_root', 'voice_stone', 'voice_water'].forEach(v => h.collect(v));
const STATES: Record<string, () => SaveData> = {
  fresh: make(() => {}), 'm1 begun': make(h => h.q.start('m1')), 'm1 wolves': make(h => { h.q.start('m1'); h.bus.emit('talk', { id: 'maud' }); }), 'm1 reporting': make(m1), 'm2 begun': make(m2), 'm2 all tongues': make(h => { m2(h); voices(h); }), 'm2 done': make(h => { m2(h); voices(h); h.flag('gate_open'); }),
  'side quests begun': make(h => ['s_wolf', 's_iron', 's_petal', 's_token', 's_ledger', 's_names'].forEach(q => h.q.start(q))),
  'side quests ready to hand in': make(h => { ['s_wolf', 's_iron', 's_petal', 's_token', 's_ledger', 's_names'].forEach(q => h.q.start(q)); h.kill('alpha'); h.collect('iron_ore', 5); h.collect('moonpetal', 4); h.collect('pay_token'); h.collect('toll_ledger'); h.collect('name_stone', 5); }),
  'token and ledger found first, rich': make(h => { h.collect('pay_token'); h.collect('toll_ledger'); h.s.player.gold = 170; }), 'ledger after the gate': make(h => { m2(h); voices(h); h.flag('gate_open'); h.collect('toll_ledger'); }), penniless: make(h => { h.s.player.gold = 0; }),
  'peace bought, ledger still held': make(h => { h.flag('marl_peace'); h.collect('toll_ledger'); }), 'ending reached, ledger still held': make(h => { h.flag('ending', 1); h.collect('toll_ledger'); }),
  'peace with Marl, token told': make(h => ['marl_peace', 'token_told', 'token_truth', 'ledger_given', 'ledger_marl', 'pell_rang'].forEach(f => h.flag(f))), 'after the bell': make(h => h.flag('ending', 1)), 'after the silence': make(h => h.flag('ending', 2)),
};
/** Visits every conversation state reachable from a save, replaying choices from the start each time. */
function explore(id: string, save: () => SaveData) {
  const nodes = DIALOGUE[id].nodes, name = (r: DialogueRunner) => Object.keys(nodes).find(k => nodes[k] === (r as unknown as { node: unknown }).node)!;
  const run = (path: number[]) => { const h = new Host(save()), r = h.talk(id); for (const c of path) c < 0 ? r.next() : r.choose(c); return { r, key: r.over ? 'over' : JSON.stringify([name(r), r.text, h.s.player.gold, h.s.player.inv, h.s.quests, h.s.world.flags]) }; };
  const seen = new Set<string>(), back = new Map<string, Set<string>>(), visited = new Set<string>(), queue: number[][] = [[]]; seen.add(run([]).key);
  while (queue.length) {
    const path = queue.shift()!, { r, key } = run(path); if (r.over) continue; if (seen.size > 5000) throw new Error(`${id}: too many states`); visited.add(name(r)); if (!r.text) throw new Error(`${id}/${name(r)}: empty line`);
    for (const m of r.choices.length ? r.choices.map((_, i) => i) : [-1]) { const to = run([...path, m]).key; if (!back.has(to)) back.set(to, new Set()); back.get(to)!.add(key); if (!seen.has(to)) { seen.add(to); queue.push([...path, m]); } }
  }
  const ends = new Set(['over']), work = ['over']; while (work.length) for (const k of back.get(work.pop()!) ?? []) if (!ends.has(k)) { ends.add(k); work.push(k); }
  return { visited, stuck: [...seen].filter(k => !ends.has(k)) };
}

/** Every reply has a condition, but one of them always holds. */
const CLOSED = ['idony/stay', 'idony/where'];
describe('dialogue graphs', () => {
  const all = Object.entries(DIALOGUE).flatMap(([d, g]) => Object.entries(g.nodes).map(([n, node]) => ({ d, n, g, node, at: `${d}/${n}` })));
  it('every link leads to a node, and there is always an opening line', () => { for (const [d, g] of Object.entries(DIALOGUE)) { g.start.forEach(s => expect(g.nodes[s.to], `${d} start ${s.to}`).toBeTruthy()); expect(g.start.at(-1)!.if, d).toBeUndefined(); } for (const { node, g, at } of all) [node.to, ...(node.choices ?? []).map(c => c.to)].forEach(t => { if (t) expect(g.nodes[t], `${at} -> ${t}`).toBeTruthy(); }); });
  it('every node is linked from an opening', () => { for (const [d, g] of Object.entries(DIALOGUE)) { const seen = new Set(g.start.map(s => s.to)); for (const n of seen) for (const t of [g.nodes[n].to, ...(g.nodes[n].choices ?? []).map(c => c.to)]) if (t) seen.add(t); expect(Object.keys(g.nodes).filter(n => !seen.has(n)), d).toEqual([]); } });
  it('no node is a dead end or can hide all its replies', () => { expect(all.filter(({ node }) => !node.to && !node.choices?.some(c => !c.if)).map(x => x.at).filter(a => !CLOSED.includes(a))).toEqual([]); expect(all.filter(({ node }) => node.to && node.choices).map(x => x.at)).toEqual([]); });
  it('every effect is a known verb with valid ids', () => { expect(all.flatMap(({ node, at }) => [...(node.do ?? []), ...(node.choices ?? []).flatMap(c => c.do ?? [])].flatMap(e => { const p = problem(e); return p ? [`${at} ${e}: ${p}`] : []; }))).toEqual([]); });
  it('rejects malformed effects', () => { for (const e of ['craft', 'start:nope', 'give:stew', 'give:stew:0', 'take:nope:1', 'gold:x', 'shop:hob', 'rest:1', 'ending:3', 'flag:']) expect(problem(e), e).toBeTruthy(); });
});
describe('conversations', () => {
  it.each(Object.keys(DIALOGUE))('%s: every path in every save state can be ended, and none throw', id => {
    for (const [name, save] of Object.entries(STATES)) { const r = explore(id, save); expect(r.stuck, `${id} in "${name}"`).toEqual([]); }
  });
});
describe('main quest', () => {
  const opening = () => { const h = new Host(); h.q.start('m1'); h.say('maud', 'Where is Anselm', 'go up after him', 'see to it'); expect(h.q.stage('m1')).toBe(1); h.kill('wolf', 3); h.flag('rang_village'); expect(h.q.stage('m1')).toBe(2); h.say('maud', 'into the Keep', 'find them'); expect(h.rewarded).toEqual(['m1']); expect(h.q.isActive('m2')).toBe(true); return h; };
  const marl: Record<string, (h: Host) => void> = {
    'ledger peace': h => { h.say('ansgar', 'Red Marl', 'find the ledger', 'Goodbye'); h.collect('toll_ledger'); expect(h.q.stage('s_ledger')).toBe(1); h.say('marl', 'toll ledger', 'What will you do', 'Goodbye'); expect(h.q.isDone('s_ledger')).toBe(true); expect(Inv.count(h.s.player, 'toll_ledger')).toBe(0); expect(h.s.world.flags.marl_peace).toBe(1); },
    'paid peace': h => { h.s.player.gold = 200; h.say('marl', 'pay you', 'Goodbye'); expect(h.s.player.gold).toBe(50); expect(h.s.world.flags.marl_peace).toBe(1); },
    fight: h => { h.say('marl', 'or I take it', 'Draw your weapon'); expect(h.log.at(-1)).toBe('fight:marl'); expect(h.s.world.flags.marl_peace).toBeUndefined(); h.kill('marl'); h.collect('voice_water'); },
  };
  for (const [how, resolve] of Object.entries(marl)) for (const [n, picks] of [[1, ['Untie', 'Ring the Ninth']], [2, ['Leave it bound', 'Take up the watch']]] as [number, string[]][]) it(`runs from waking to ending ${n} with Marl resolved by ${how}`, () => {
    const h = opening(); h.collect('voice_root'); h.collect('voice_stone'); expect(h.q.stage('m2')).toBe(0); resolve(h); expect(Inv.count(h.s.player, 'voice_water')).toBe(1); expect(h.q.stage('m2')).toBe(1);
    h.say('maud', 'bring him home', 'Goodbye'); h.flag('gate_open'); expect(h.q.isDone('m2')).toBe(true); expect(h.q.isActive('m3')).toBe(true); h.bus.emit('reach', { id: 'undercroft' }); expect(h.q.stage('m3')).toBe(1); h.flag('inner_gate'); expect(h.q.stage('m3')).toBe(2);
    h.say('regent', 'Idony', 'Raise your weapon'); expect(h.log.at(-1)).toBe('fight:regent'); h.kill('regent'); expect(h.q.stage('m3')).toBe(3); h.say('ninth', ...picks); expect(h.s.world.flags.ending).toBe(n); expect(h.q.isDone('m3')).toBe(true);
    expect(h.rewarded.filter(q => q.startsWith('m'))).toEqual(['m1', 'm2', 'm3']); const text = ENDINGS[n].text(viewOf(h.s)); expect(text.length).toBeGreaterThan(3); expect(text.every(t => typeof t === 'string' && t.length > 0)).toBe(true); h.say('maud', 'How is the village', 'Goodbye');
  });
});
describe('side quests', () => {
  it('each can be taken, finished and rewarded through dialogue', () => {
    const h = new Host();
    h.say('corin', 'hunting', 'end it', 'Goodbye'); h.kill('alpha'); h.say('corin', 'clean', 'Goodbye'); h.say('oswin', 'short of iron', 'fetch it', 'Goodbye'); h.collect('iron_ore', 5); h.say('oswin', 'Thank you'); h.say('bettany', 'exhausted', 'find some', 'Goodbye'); h.collect('moonpetal', 4); h.say('bettany', 'Sleep well');
    h.say('ysolt', 'Who?', 'find their names', 'Goodbye'); h.collect('name_stone', 5); h.say('ysolt', 'called home', 'Goodbye'); h.say('wilmot', 'do anything for you', 'tell him'); h.collect('pay_token'); h.say('hob', 'still down there', 'Goodbye'); h.say('ansgar', 'Red Marl', 'find the ledger', 'Goodbye'); h.collect('toll_ledger'); h.say('maud', 'toll ledger', 'Burn it', 'Goodbye');
    expect(h.rewarded).toEqual(['s_wolf', 's_iron', 's_petal', 's_names', 's_token', 's_ledger']);
  });
  it("finding Wilmot's token before meeting him still lets the quest be finished", () => { const h = new Host(); h.collect('pay_token'); h.say('wilmot', 'Goodbye'); expect(h.q.stage('s_token'), 'Wilmot never starts s_token once the token is held').toBe(1); h.say('hob', 'still down there', 'Goodbye'); expect(h.q.isDone('s_token')).toBe(true); });
  it.each([['Maud', 'maud', ['toll ledger', 'Burn it', 'Goodbye']], ['Marl', 'marl', ['toll ledger', 'What will you do', 'Goodbye']]] as [string, string, string[]][])('giving the ledger to %s before meeting Ansgar does not strand the quest', (_n, npc, picks) => {
    const h = new Host(); h.collect('toll_ledger'); h.say(npc, ...picks); const r = h.talk('ansgar'), i = r.choices.findIndex(c => c.t.includes('Red Marl')); if (i >= 0) { r.choose(i); while (!r.choices.length) r.next(); r.choose(0); }
    expect(h.q.isActive('s_ledger') && h.q.stage('s_ledger') === 0, 's_ledger asks for a ledger that no longer exists').toBe(false);
  });
  it.each([['oswin', 's_iron', 'iron_ore', 5], ['bettany', 's_petal', 'moonpetal', 4]] as [string, string, string, number][])('%s does not pay out when the goods were spent on the way back', (npc, quest, item, n) => {
    const h = new Host(); h.q.start(quest); h.collect(item, n); expect(h.q.stage(quest)).toBe(1); Inv.remove(h.s.player, item, n); h.bus.emit('collect', { id: item, qty: -n });
    const r = new DialogueRunner(npc, () => h.s, e => { if (!e.startsWith('take:')) h.effect(e); }); while (!r.over && !r.choices.length) r.next(); expect(h.rewarded, `${quest} rewarded without the ${item}`).toEqual([]);
  });
});
