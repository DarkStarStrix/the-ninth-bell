import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION } from '../src/core/GameState';
import { parseSave } from '../src/persistence/SaveStore';
import { PAGES, PAGE, LESSON, chosen, giveBack, knows, learn, learnBlock, marked, openBlock, openPage, pointsEarned, pointsLeft, pointsSpent, ready, tidyScroll } from '../src/progression/Scroll';
import { SEALS, SEAL_STEPS, addSeal, keeperOf, loose, sealId, sealsAtSmith, sealsLeft } from '../src/progression/Seals';
import { AGAIN, Practice, TEACH, TIER_PACE, limit, worth } from '../src/progression/Mastery';
import { VETERANS, atLevel, foeFor, liftOf, tideOf, veteran, BANDS } from '../src/progression/Foes';
import { MAX_LEVEL, growth, xpToNext } from '../src/progression/Stats';
import { shaped } from '../src/progression/Shape';
import { ART } from '../src/data/dragon';
import { ENEMIES, SPAWNS } from '../src/data/enemies';
import { PATHS } from '../src/data/blades';
import { AtbGauge } from '../src/combat/Atb';
import { Chain } from '../src/combat/Flow';
import icons from '../src/data/icons.json';

const at = (level: number, seals: string[] = []) => { const p = newGame().player; p.level = level; for (const s of seals) addSeal(p, s); return p; };
describe('the Dragon Scroll', () => {
  it('has five pages, forks where it says, and mostly changes how things play', () => {
    expect(PAGES.map(p => p.id)).toEqual(['katana', 'odachi', 'wakizashi', 'tanto', 'elements']); const all = PAGES.flatMap(p => p.steps.flatMap(s => s.pick)); expect(new Set(all.map(l => l.id)).size).toBe(all.length); expect(all.filter(l => l.play).length / all.length).toBeGreaterThan(2 / 3);
    for (const p of PAGES) { expect(p.steps.map(s => s.pick.length)).toEqual([1, 2, 2, 1]); expect(p.steps.map(s => !!s.deep)).toEqual([false, false, true, true]); } for (const l of all) { expect((icons as Record<string, string>)[l.icon], l.icon).toBeTruthy(); for (const t of [l.was, l.now, l.move]) { expect(t.length, l.id).toBeGreaterThan(8); expect(t, l.id).not.toMatch(/[—–]/); } }
  });
  it('gives one point a level, and never enough for everything', () => { expect(pointsEarned(at(1))).toBe(1); expect(pointsEarned(at(40))).toBe(40); expect(PAGES.reduce((n, p) => n + p.steps.reduce((m, s) => m + s.cost, 0), 0)).toBeGreaterThan(MAX_LEVEL); });
  it('offers a first lesson at level 1 and a fork by level 3', () => { const p = at(1); expect(ready(p)).toBe(true); expect(learn(p, 'k_echo')).toBe(true); expect(ready(p)).toBe(false); p.level = 3; expect(learn(p, 'k_pass')).toBe(true); expect(pointsLeft(p)).toBe(0); });
  it('lets only one side of a fork be held, in order, and says why not', () => {
    const p = at(20); expect(learnBlock(p, 'k_pass')).toMatch(/above/); learn(p, 'k_echo'); expect(learn(p, 'k_pass')).toBe(true); expect(learnBlock(p, 'k_answer')).toMatch(/You chose Passing Fang/); expect(learn(p, 'k_answer')).toBe(false); expect(learnBlock(p, 'k_steel')).toMatch(/Seal/); expect(learnBlock(p, 'nothing')).toBeTruthy(); expect(p.scroll).toEqual(['k_echo', 'k_pass']);
  });
  it('is opened deeper by one Seal, whose mark stays with the page', () => {
    const p = at(20, ['alpha']); expect(openBlock(p, 'katana')).toMatch(/above/); learn(p, 'k_echo'); learn(p, 'k_answer'); expect(openPage(p, 'katana', 'marl')).toBe(false); expect(openPage(p, 'katana', 'alpha')).toBe(true); expect(sealsLeft(p)).toBe(0); expect(loose(p)).toEqual([]); expect(learn(p, 'k_steel')).toBe(true); expect(learn(p, 'k_third')).toBe(true); expect(pointsSpent(p, 'katana')).toBe(9);
    p.active = 'katana'; expect(marked(p, 'alpha', false)).toBe(true); p.active = 'tanto'; expect(marked(p, 'alpha', true)).toBe(false); learn(p, 'o_plant'); learn(p, 'o_twice'); expect(openPage(p, 'odachi', 'alpha')).toBe(false);
  });
  it('gives everything back, Seal included, at no cost', () => { const p = at(12, ['marl']); for (const l of ['w_spin', 'w_bite']) learn(p, l); openPage(p, 'wakizashi', 'marl'); learn(p, 'w_shade'); learn(p, 't_dread'); const all = pointsLeft(p) + pointsSpent(p); expect(giveBack(p, 'wakizashi')).toBe(6); expect(p.scroll).toEqual(['t_dread']); expect(p.pages).toEqual({}); expect(sealsLeft(p)).toBe(1); expect(pointsLeft(p) + pointsSpent(p)).toBe(all); expect(learn(p, 'w_spin')).toBe(true); });
  it('the elements page works only while an element is in the blade', () => { const p = at(20, ['kinryu']); learn(p, 'e_carry'); learn(p, 'e_feed'); openPage(p, 'elements', 'kinryu'); expect(marked(p, 'kinryu', false)).toBe(false); expect(marked(p, 'kinryu', true)).toBe(true); });
  it('drops what could not have been learned when a save has been tampered with', () => { const p = at(4); p.scroll = ['k_third', 'k_pass', 'k_answer', 'k_echo', 'rubbish', 'o_plant', 'o_twice']; p.pages = { katana: 'alpha', tanto: 'nobody' } as never; tidyScroll(p); expect(p.scroll).toEqual(['k_echo', 'k_pass', 'o_plant']); expect(p.pages).toEqual({}); expect(pointsLeft(p)).toBeGreaterThanOrEqual(0); });
});
describe('Seals', () => {
  it('come once from each keeper, and again from another road', () => { const p = at(1); expect(addSeal(p, 'alpha')).toBe(true); expect(addSeal(p, 'alpha')).toBe(false); expect(addSeal(p, 'wolf')).toBe(false); expect(addSeal(p, sealId('alpha', 1))).toBe(true); expect(keeperOf('alpha@1')).toBe('alpha'); expect(p.seals).toHaveLength(2); for (const [id, k] of Object.entries(SEALS)) { expect(k.text, id).not.toMatch(/[—–]/); expect(k.mark).toBeTruthy(); } });
  it('are shared between the scroll and the smith', () => { const p = at(20, ['alpha', 'marl', 'regent']); p.blades.katana = 5; expect(sealsAtSmith(p)).toBe(0); p.blades.katana = 6; p.blades.tanto = 9; expect(SEAL_STEPS).toEqual([5, 8]); expect(sealsAtSmith(p)).toBe(3); expect(sealsLeft(p)).toBe(0); });
});
describe('mastery', () => {
  const foe = (level: number, o = {}) => ({ def: { level }, ...o });
  it('pays good fighting far more than swinging', () => { const p = new Practice(), e = foe(5), cuts = [...Array(12)].map(() => p.earn('cut', e, 5, 1, 'katana')); expect(cuts[11]).toBeLessThan(cuts[0] * 0.3); for (const k of ['swap', 'deflect', 'art', 'react', 'execute'] as const) expect(TEACH[k]).toBeGreaterThan(TEACH.cut * 3); });
  it('values a change of art over the same one again', () => { const p = new Practice(); const a = p.earn('art', foe(9), 5, 1, 'katana', 'x'), again = p.earn('art', foe(9), 5, 1, 'katana', 'x'), other = p.earn('art', foe(9), 5, 1, 'katana', 'y'); expect(again).toBeLessThan(a * 0.2); expect(other).toBeCloseTo(a); });
  it('a change of blade wakes the cuts again', () => { const p = new Practice(), e = foe(9); for (let i = 0; i < 9; i++) p.earn('cut', e, 5, 1, 'katana'); const dull = p.earn('cut', e, 5, 1, 'katana'); p.changed(); expect(p.earn('cut', e, 5, 1, 'katana')).toBeGreaterThan(dull * 4); });
  it('one foe can teach only so much, and a beaten one less still', () => { for (const again of [false, true]) { const p = new Practice(), e = foe(1, { again }); let n = 0; for (let i = 0; i < 500; i++) n += p.earn('deflect', e, 1, 0, 'katana'); expect(n).toBeCloseTo(limit(e)); } expect(limit(foe(1, { again: true }))).toBeCloseTo(limit(foe(1)) * AGAIN); });
  it('the weak stop paying and the strong pay more', () => { expect(worth(1, 1)).toBe(1); expect(worth(1, 8)).toBeLessThan(0.1); expect(worth(10, 5)).toBeGreaterThan(1.4); expect(worth(60, 1)).toBe(1.6); expect(TIER_PACE[0]).toBeGreaterThan(TIER_PACE[3]); });
});
describe('levels', () => {
  it('climb to 40 and grow less past 20', () => { expect(MAX_LEVEL).toBe(40); for (let l = 1; l < 39; l++) expect(xpToNext(l + 1), String(l)).toBeGreaterThanOrEqual(xpToNext(l)); expect(growth(20)).toBe(19); expect(growth(40) - growth(20)).toBeCloseTo(8); });
});
describe('foes and the tide', () => {
  const told = (o: { m1?: boolean; voices?: string[]; flags?: Record<string, number> }) => { const s = newGame(); if (o.m1) s.quests.m1 = { stage: 9, done: true } as never; for (const v of o.voices ?? []) s.player.inv.push({ id: v, qty: 1 } as never); Object.assign(s.world.flags, o.flags); return s; };
  it('rises with the story and not with the player', () => { const s = told({}); s.player.level = 40; expect(tideOf(s)).toBe(0); expect(foeFor(s, 'wolf', 'fold', 0)).toBe(ENEMIES.wolf); const t = [told({ m1: true }), told({ m1: true, voices: ['voice_root'] }), told({ m1: true, voices: ['voice_root', 'voice_stone'] }), told({ m1: true, flags: { gate_open: 1 } }), told({ m1: true, voices: ['voice_flame'] }), told({ m1: true, flags: { ending: 1 } })].map(tideOf); expect(t).toEqual([1, 2, 3, 4, 5, 6]); });
  it('never leaves its band and never touches a great foe', () => { const s = told({ m1: true, flags: { ending: 1 } }); for (const g of SPAWNS) g.members.forEach((m, i) => { const d = foeFor(s, m, g.id, i), b = ENEMIES[m]; if (b.boss) return expect(d).toBe(b); expect(d.level).toBeLessThanOrEqual(b.level + (BANDS[g.id] ?? 0) + 1); expect(d.level).toBeGreaterThanOrEqual(b.level); }); expect(liftOf('nowhere', 6)).toBe(0); });
  it('puts at most one old hand in a group outdoors, and none in the first chapter', () => { for (const [s, some] of [[told({}), false], [told({ m1: true }), true]] as const) { let n = 0; for (const g of SPAWNS) { const v = g.members.filter((m, i) => foeFor(s, m, g.id, i).vet).length; expect(v, g.id).toBeLessThanOrEqual(1); n += v; } expect(n > 0).toBe(some); } });
  it('keeps what the blades were measured by, and only uses cuts that exist', () => {
    const own = JSON.stringify(ENEMIES); for (const id of Object.keys(VETERANS)) { const b = ENEMIES[id], v = veteran(atLevel(b, b.level + 3)); expect([v.id, v.radius, v.height, v.scale, v.r]).toEqual([b.id, b.radius, b.height, b.scale, b.r]); expect(v.hp).toBeGreaterThan(b.hp); expect(new Set(v.attacks.map(a => a.id)).size).toBe(v.attacks.length);
      for (const a of v.attacks) { if (a.combo) expect(v.attacks.some(q => q.id === a.combo), `${id} ${a.id}`).toBe(true); if (a.clip && a.kind === 'melee') expect(PATHS[`${id}/${a.clip}` as never] ?? null, `${id}/${a.clip}`).toBeTruthy(); } } expect(JSON.stringify(ENEMIES)).toBe(own);
  });
});
describe('what the scroll does to arts', () => {
  const all = (...ids: string[]) => (id: string) => ids.includes(id);
  it('leaves the list alone and every effect in order', () => { const own = JSON.stringify(ART); for (const l of Object.keys(LESSON)) for (const a of Object.values(ART)) { const s = shaped(a, all(l)); for (let i = 1; i < s.fx.length; i++) expect(s.fx[i].at, `${a.id} ${l}`).toBeGreaterThanOrEqual(s.fx[i - 1].at); expect(s.fx.at(-1)!.at).toBeLessThan(s.dur); } expect(JSON.stringify(ART)).toBe(own); expect(shaped(ART.dragon_sweep, () => false)).toBe(ART.dragon_sweep); });
  it('does what each sentence says', () => { const cuts = (id: string, l: string) => shaped(ART[id], all(l)).fx.filter(f => f.k === 'cut'); expect(cuts('serpent_fang', 'w_bite')).toHaveLength(3); const t = cuts('dragon_sweep', 'o_twice') as { m: number }[]; expect(t).toHaveLength(2); expect(t[1].m).toBeCloseTo(t[0].m / 2); expect((cuts('dragon_sweep', 'o_gather')[0] as { knock?: number }).knock).toBeLessThan(0); expect(shaped(ART.mountain_cleaver, all('o_shock')).fx.some(f => f.k === 'line')).toBe(true); expect(shaped(ART.dragon_crescent, all('k_echo')).fx.some(f => f.k === 'wave' && f.back)).toBe(true); });
  it('links: a fourth art, and a head start after a deflect', () => { const g = new AtbGauge(); expect(['a', 'b', 'c', 'd'].map(x => g.begin(x))).toEqual([0, 1, 2, 2]); g.reset(); expect(['a', 'b', 'c', 'd'].map(x => g.begin(x, 3))).toEqual([0, 1, 2, 3]); g.reset(); g.prime(); expect(g.begin('a')).toBe(1); const c = new Chain(); for (let i = 0; i < 9; i++) c.land('wakizashi'); c.halve(); expect(c.hits).toBe(4); });
});
describe('old saves', () => {
  const old = (version: number, level: number, defeated: string[] = [], full = false) => { const s = JSON.parse(JSON.stringify(newGame())); s.version = version; s.player.level = level; s.world.defeated = defeated; for (const k of ['scroll', 'seals', 'pages', 'tempers', 'trials', 'news']) delete s.player[k]; if (full) { for (const w in s.player.wm) { s.player.wm[w] = 900; s.player.blades[w] = 5; } s.player.dm = 1200; s.player.gold = 5000; for (const a in s.player.attrs) s.player.attrs[a] = 60; } return s; };
  it('a new game starts with nothing to be told', () => { const s = parseSave(JSON.stringify(newGame()))!; expect(s.version).toBe(SAVE_VERSION); expect(s.player.news).toBeUndefined(); expect(pointsLeft(s.player)).toBe(1); expect(s.player.seals).toEqual([]); });
  it.each([4, 5])('version %i, halfway: a point for each level and a Seal for each keeper', v => { const s = parseSave(JSON.stringify(old(v, 8, ['alpha', 'guardian', 'marl'])))!; expect(s.player.level).toBe(8); expect(pointsLeft(s.player)).toBe(8); expect([...s.player.seals].sort()).toEqual(['alpha', 'guardian', 'marl']); expect(s.player.news).toBe(1); });
  it.each([4, 5])('version %i, completely full: nothing is lost', v => {
    const o = old(v, 20, ['alpha', 'guardian', 'marl', 'keysinger', 'regent'], true), s = parseSave(JSON.stringify(o))!, p = s.player; expect(p.level).toBe(20); expect(p.wm).toEqual(o.player.wm); expect(p.dm).toBe(1200); expect(p.blades).toEqual(o.player.blades); expect(p.attrs).toEqual(o.player.attrs); expect(p.gold).toBe(5000); expect(p.equip).toEqual(o.player.equip); expect(pointsLeft(p)).toBe(20); expect(sealsLeft(p)).toBe(5); expect(ready(p)).toBe(true);
    for (const l of ['k_echo', 'k_pass']) learn(p, l); openPage(p, 'katana', 'regent'); learn(p, 'k_wrist'); const again = parseSave(JSON.stringify(s))!.player; expect(again.scroll).toEqual(p.scroll); expect(again.pages).toEqual({ katana: 'regent' }); expect(again.news).toBe(1);
  });
  it('peace with Marl counts as her Seal', () => { const o = old(5, 7); o.world.flags.marl_peace = 1; expect(parseSave(JSON.stringify(o))!.player.seals).toEqual(['marl']); });
  it('chosen() names the side taken', () => { const p = at(3); learn(p, 'o_plant'); learn(p, 'o_gather'); expect(chosen(p, PAGE.odachi, 1)?.id).toBe('o_gather'); expect(knows(p, 'o_twice')).toBe(false); });
});
