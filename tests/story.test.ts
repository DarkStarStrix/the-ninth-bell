import { afterEach, describe, expect, it } from 'vitest';
import { newGame, type SaveData } from '../src/core/GameState';
import { renameSave } from '../src/data/aliases';
import { isSpeaker } from '../src/data/cast';
import { DIALOGUE, ENDINGS, soFar, viewOf } from '../src/data/dialogue';
import { NPCS } from '../src/data/npcs';
import { QUEST, QUESTS, chapters, say } from '../src/data/quests';
import { SCENES } from '../src/data/scenes';
import { BUILT } from '../src/data/voices';
import * as Inv from '../src/inventory/Inventory';
import { parseSave } from '../src/persistence/SaveStore';
import { settle, undercroftShut, wantsFlame } from '../src/quests/settle';
import { Host } from './host';

/** What the world hands out, and when. A new pickup, foe or place that the story leans on needs one line here. */
interface Give { id: string; if(h: Host): boolean; do(h: Host): void }
const flag = (h: Host, f: string) => !!h.s.world.flags[f], has = (h: Host, i: string) => Inv.count(h.s.player, i) > 0, dead = (h: Host, e: string) => h.s.world.defeated.includes(e), B = (z: string) => BUILT.has(z), fought = (h: Host, e: string) => h.log.includes('fight:' + e), three = (h: Host) => ['voice_root', 'voice_stone', 'voice_water'].every(v => has(h, v));
const item = (id: string, ok: (h: Host) => boolean = () => true, n = 1): Give => ({ id, if: ok, do: h => h.collect(id, n) });
const mark = (id: string, ok: (h: Host) => boolean): Give => ({ id, if: h => !flag(h, id) && ok(h), do: h => h.flag(id) });
const foe = (id: string, ok: (h: Host) => boolean = () => true, then: (h: Host) => void = () => {}): Give => ({ id: 'kill ' + id, if: h => !dead(h, id) && ok(h), do: h => { h.kill(id); then(h); } });
const goes = (z: string, ok: (h: Host) => boolean): Give => ({ id: 'enter ' + z, if: h => B(z) && ok(h), do: h => h.bus.emit('reach', { id: z }) });
const been = (h: Host, z: string) => flag(h, 'been_' + z);
const WORLD: Give[] = [
  { id: 'kill wolves', if: h => h.q.stage('m1') === 1 && !h.q.isDone('m1'), do: h => h.kill('wolf') }, mark('rang_village', h => h.q.stage('m1') === 1),
  { id: 'coins', if: h => h.s.player.gold < 300, do: h => { h.s.player.gold += 60; } }, item('iron_ore', undefined, 2), item('moonpetal'), item('pay_token', h => been(h, 'mine')), item('toll_ledger'), item('name_stone', h => Inv.count(h.s.player, 'name_stone') < 5 && !flag(h, 'stones')), foe('alpha'), goes('mine', () => true), mark('sealed_shift_seen', h => been(h, 'mine')),
  mark('root_open', () => true), goes('rootvault', h => flag(h, 'root_open')), item('voice_root', h => (B('rootvault') ? been(h, 'rootvault') : flag(h, 'root_open'))), foe('guardian', h => been(h, 'mine')), item('voice_stone', h => dead(h, 'guardian')),
  foe('marl', h => fought(h, 'marl')), { id: 'tongue', if: h => dead(h, 'marl'), do: h => h.effect('tongue') }, mark('choir_open', h => B('choir') && has(h, 'dry_tongue')), goes('choir', h => flag(h, 'choir_open')), item('voice_water', h => been(h, 'choir')),
  mark('gate_open', three), goes('foundry', h => flag(h, 'gate_open')), item('voice_flame', h => been(h, 'foundry')), goes('undercroft', h => flag(h, 'gate_open') && !undercroftShut(h.s)), item('undercroft_key', h => been(h, 'undercroft')), mark('inner_gate', h => has(h, 'undercroft_key') && !wantsFlame(h.s)),
  foe('regent', h => fought(h, 'regent')), goes('belfry', h => dead(h, 'regent')), mark('dragon_calm', h => been(h, 'belfry')),
];
/** Things found once are found once. */
const ONCE = new Set(['pay_token', 'toll_ledger', 'voice_root', 'voice_stone', 'voice_water', 'voice_flame', 'undercroft_key', 'tongue']);
const ZONES: Record<string, string[]> = { 'as first shipped': [], 'with the Rootvault': ['rootvault'], 'with the Choir': ['choir'], 'with both': ['rootvault', 'choir'], 'with the Foundry': ['rootvault', 'choir', 'foundry'], 'with the Belfry alone': ['belfry'], 'with Rootvault and Belfry': ['rootvault', 'belfry'], complete: ['rootvault', 'choir', 'foundry', 'belfry'] };
const build = (z: string[]) => { BUILT.clear(); for (const x of ['vale', 'mine', 'undercroft', ...z]) BUILT.add(x); };
afterEach(() => build([]));
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SIDE = QUESTS.filter(q => !q.main).map(q => q.id), told = new Map<string, Set<string>>(), played = new Set<string>();
const saw = (h: Host, id: string, rnd: () => number, ending: number) => {
  const r = h.talk(id), nodes = DIALOGUE[id].nodes, set = told.get(id) ?? told.set(id, new Set()).get(id)!; for (let i = 0; !r.over; i++) {
    if (i > 400) throw new Error(`${id}: no way out of the conversation`); set.add(Object.keys(nodes).find(k => nodes[k] === r.node)!); if (!r.text) throw new Error(`${id}: an empty line`); if (!r.choices.length) { r.next(); continue; }
    let c = Math.floor(rnd() * r.choices.length); if (id === 'ninth') { const want = r.choices.findIndex(x => x.do?.includes('ending:' + ending)); if (want >= 0) c = want; } r.choose(c);
  }
};
/** Whether someone can be met now, and where. */
const present = (h: Host, id: string) => { const n = NPCS.find(x => x.id === id)!, v = viewOf(h.s); if (n.posts) return !flag(h, 'ending') && n.posts.some(p => p.if(v) && BUILT.has(p.zone) && (p.zone === 'vale' || been(h, p.zone))); if (id === 'marl') return !dead(h, 'marl'); if (id === 'anselm') return been(h, 'foundry') && h.s.world.flags.ending !== 1; if (id === 'wilmot') return been(h, 'mine') && h.s.world.flags.ending !== 1; return true; };
/** Plays the whole story in a random order. With `all`, the last choice waits until every side quest is done. */
function rehearse(seed: number, all: boolean, start?: SaveData) {
  const rnd = rng(seed), h = new Host(start ?? newGame()), got = new Set<string>(), ending = seed % 2 ? 1 : 2; if (start) for (const id of settle(h.s)) h.q.start(id); if (!h.s.quests.m1) h.q.start('m1'); if (start) for (const i of ONCE) if (has(h, i) || (i === 'voice_water' && h.s.quests.m2?.done)) got.add(i);
  const markers = /^(?:\w+|(\w+)\/\w+)$/; let steps = 0, linger = 60; const finished = () => flag(h, 'ending') && h.q.active().every(q => QUEST[q].main !== true) && (!all || SIDE.every(q => h.q.isDone(q)));
  for (; steps < 6000 && (!finished() || (!all && !start && linger-- > 0)); steps++) {
    const v = viewOf(h.s), over = flag(h, 'ending'), acts: (() => void)[] = []; for (const g of WORLD) if (!got.has(g.id) && g.if(h)) acts.push(() => { if (ONCE.has(g.id)) got.add(g.id); g.do(h); });
    for (const n of NPCS) if (present(h, n.id)) acts.push(() => saw(h, n.id, rnd, ending)); if (flag(h, 'inner_gate') && !dead(h, 'regent') && !fought(h, 'regent')) acts.push(() => saw(h, 'regent', rnd, ending));
    if (!over && (B('belfry') ? flag(h, 'dragon_calm') && flag(h, 'idony_asked') : dead(h, 'regent')) && (!all || SIDE.every(q => h.q.isDone(q)))) acts.push(() => saw(h, 'ninth', rnd, ending));
    if (!over) for (const s of SCENES) if (s.when(v) && (!s.zone || s.zone === 'vale' || been(h, s.zone))) acts.push(() => { for (const f in s.sets) h.flag(f, s.sets[f]); if (s.when(viewOf(h.s))) throw new Error(`${s.id} would play again`); played.add(s.id); if (rnd() < 0.8) saw(h, s.talk, rnd, ending); });
    acts[Math.floor(rnd() * acts.length)](); for (const q of h.q.active()) { const w = viewOf(h.s); if (!say(QUEST[q].summary, w) || !say(QUEST[q].stages[h.q.stage(q)].log, w)) throw new Error(`${q}: blank journal`); for (const o of h.q.objectives(q)) { const m = markers.exec(o.at ?? ''); if (!m || (m[1] && !BUILT.has(m[1]))) throw new Error(`${q} ${o.target}: marker at ${o.at}`); if (/undefined|NaN|\[object/.test(o.text)) throw new Error(`${q}: ${o.text}`); } } for (const c of soFar(viewOf(h.s))) if (!c.text || !c.title) throw new Error('blank story so far');
  }
  const f = h.s.world.flags.ending; if (f) for (const t of ENDINGS[f].text(viewOf(h.s))) expect(t.length).toBeGreaterThan(0); return { h, steps, ok: finished(), open: h.q.active().map(q => `${q}[${h.q.stage(q)}]`) };
}
const RUNS = 24;
describe('the story, played in random orders', () => {
  it.each(Object.entries(ZONES))('%s: every quest can be started and finished, and every run reaches an ending', (_n, z) => {
    build(z); for (let i = 1; i <= RUNS; i++) { const r = rehearse(i, true); expect(r.open, `run ${i}: unfinished after ${r.steps} steps`).toEqual([]); expect(chapters().filter(c => !r.h.q.isDone(c)), `run ${i}`).toEqual([]); expect(r.ok, `run ${i}`).toBe(true); }
  });
  it.each(Object.entries(ZONES))('%s: whoever hurries to the end gets there too', (_n, z) => { build(z); for (let i = 101; i <= 100 + RUNS; i++) { const r = rehearse(i, false); expect(r.ok, `run ${i}: open ${r.open}`).toBe(true); } });
  it('between them the runs hear every line and every scene', () => {
    const quiet = Object.entries(DIALOGUE).flatMap(([d, g]) => Object.keys(g.nodes).filter(n => !told.get(d)?.has(n)).map(n => `${d}/${n}`)); expect(quiet.filter(n => !SECOND.includes(n))).toEqual([]); expect(SCENES.map(s => s.id).filter(s => !played.has(s))).toEqual([]);
  });
});
/** Heard only in a second journey. */
const SECOND = ['idony/lake4'];
describe('old saves', () => {
  /** How far each save had got when it was made, before the story had more than three chapters. */
  const MADE: Record<string, (d: any) => void> = {
    'just begun': d => { d.quests = { m1: { stage: 0, progress: [0] } }; }, 'gathering, two held': d => { d.quests = { m1: done(2), m2: { stage: 0, progress: [1, 1, 0] } }; bag(d, 'voice_root', 'voice_stone'); d.world.opened = ['p_root', 'p_stone']; d.world.flags = { rang_village: 1, root_open: 1 }; d.world.defeated = ['guardian']; },
    'at the gate': d => { d.quests = { m1: done(2), m2: { stage: 1, progress: [0] } }; bag(d, 'voice_root', 'voice_stone', 'voice_water'); d.world.flags = { rang_village: 1, root_open: 1, marl_peace: 1 }; }, 'gate open': d => { MADE['at the gate'](d); d.quests.m2 = done(1); d.quests.m3 = { stage: 0, progress: [0] }; d.world.flags.gate_open = 1; },
    'in the Undercroft': d => { MADE['gate open'](d); d.quests.m3 = { stage: 1, progress: [0] }; d.world.bells = ['b_undercroft']; }, 'past the inner gate': d => { MADE['gate open'](d); d.quests.m3 = { stage: 2, progress: [0] }; d.world.flags.inner_gate = 1; bag(d, 'undercroft_key'); },
    'Regent fallen': d => { MADE['past the inner gate'](d); d.quests.m3 = { stage: 3, progress: [0] }; d.world.defeated = ['regent', 'guardian']; }, finished: d => { MADE['Regent fallen'](d); d.quests.m3 = done(3); d.world.flags.ending = 2; },
  };
  const done = (stage: number) => ({ stage, progress: [], done: true }), bag = (d: any, ...v: string[]) => d.player.inv.push(...v.map(id => ({ id, qty: 1 })));
  const old = (n: number, f: (d: any) => void) => { const d: any = structuredClone(newGame()); d.version = n; for (const k of ['scroll', 'seals', 'pages', 'tempers', 'trials']) delete d.player[k]; if (n < 4) { d.player.name = 'Wren'; delete d.player.wm; delete d.player.dm; delete d.player.blades; d.player.equip = {}; } f(d); return d; };
  for (const [when, z] of Object.entries(ZONES)) it(`load at every point of the story, ${when}`, () => {
    build(z); for (const n of [1, 2, 3, 4, 5]) for (const [name, f] of Object.entries(MADE)) for (const seed of [1, 2]) {
      const raw = old(n, f), s = parseSave(JSON.stringify(raw)); expect(s, `v${n} ${name}`).not.toBeNull(); const before = raw.world.flags.ending; const twice = structuredClone(s!); settle(twice); const again = structuredClone(twice); settle(again); expect(again.quests).toEqual(twice.quests); if (Object.values(twice.quests).some(x => !x.done)) expect(twice.quests[twice.world.tracked!]?.done, `v${n} ${name}: nothing to follow`).toBeFalsy(); if (Object.values(twice.quests).some(x => !x.done)) expect(twice.world.tracked, `v${n} ${name}`).toBeTruthy();
      const r = rehearse(seed, false, s!); expect(r.ok, `v${n} ${name}, run ${seed}: open ${r.open}`).toBe(true); if (before) expect(r.h.s.world.flags.ending).toBe(before);
    }
  });
  it('a save keeps its place when a named stage moves', () => { const def = QUEST.m2, was = def.stages.map(s => s.id); def.stages[1].id = 'to_the_gate'; const extra = { ...def.stages[0], id: 'new' }; def.stages.unshift(extra); try { const s = newGame(); s.quests.m2 = { stage: 1, progress: [0], at: 'to_the_gate' }; expect(parseSave(JSON.stringify(s))!.quests.m2.stage).toBe(2); } finally { def.stages.shift(); def.stages.forEach((x, i) => { if (was[i]) x.id = was[i]; else delete x.id; }); } });
  it('renamed ids carry over', () => { const s: any = newGame(); s.quests = { m2: { stage: 0, progress: [1] } }; s.world.flags = { a: 3 }; s.world.tracked = 'm2'; s.world.defeated = ['regent']; s.player.inv = [{ id: 'stew', qty: 2 }]; const none = { quests: {}, flags: {}, items: {}, foes: {}, places: {}, bells: {}, things: {}, zones: {} }, r = renameSave(s, { ...none, quests: { m2: 'three' }, flags: { a: 'b' }, items: { stew: 'pie' }, foes: { regent: 'king' } }); expect(r.quests).toEqual({ three: { stage: 0, progress: [1] } }); expect(r.world).toMatchObject({ tracked: 'three', flags: { b: 3 }, defeated: ['king'] }); expect(r.player.inv).toEqual([{ id: 'pie', qty: 2 }]); });
});
describe('scenes', () => {
  it('have a dialogue, a way to stop playing, and speakers who exist', () => { expect(new Set(SCENES.map(s => s.id)).size).toBe(SCENES.length); for (const s of SCENES) { expect(DIALOGUE[s.talk], s.id).toBeTruthy(); expect(Object.keys(s.sets).length, s.id).toBeGreaterThan(0); } for (const [d, g] of Object.entries(DIALOGUE)) for (const [n, x] of Object.entries(g.nodes)) { if (x.by) expect(isSpeaker(x.by), `${d}/${n} by ${x.by}`).toBe(true); for (const c in x.stage?.cast ?? {}) expect(NPCS.some(p => p.id === c), `${d}/${n} casts ${c}`).toBe(true); } });
});
