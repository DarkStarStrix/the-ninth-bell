import { readFileSync } from 'node:fs';
import { WORDS } from '../src/world/dungeons/rootvault.plan';
import { MADE_CLIPS } from '../src/animation/Animator';
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/GameState';
import { ARTS, ART, CONFIGS, DRAGON_XP, ELEMENTS, ELEMENT_IDS, WEAPONS, WEAPON_IDS, WEAPON_XP, artsOf, type Element, type Swing } from '../src/data/dragon';
import { STATUS } from '../src/combat/formulas';
import { DIALOGUE, LORE } from '../src/data/dialogue';
import { ENEMIES, SPAWNS } from '../src/data/enemies';
import icons from '../src/data/icons.json';
import { ITEMS, RECIPES, SHOPS, SLOTS } from '../src/data/items';
import { BELLS, BELL_NAMES, LOC, LOCATIONS } from '../src/data/locations';
import { CHESTS } from '../src/data/loot';
import { NPCS } from '../src/data/npcs';
import { QUEST, QUESTS, chapters, say } from '../src/data/quests';
import { viewOf } from '../src/data/dialogue';
import { SCENES } from '../src/data/scenes';
import { isSpeaker } from '../src/data/cast';
import { derive } from '../src/progression/Stats';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const PLACES = src('world/Places.ts'), INTERIORS = src('world/Interiors.ts'), DLG = src('data/dialogue.ts');
const grab = (text: string, re: RegExp) => [...text.matchAll(re)].map(m => m[1]);
/** Collects every failure before asserting, so one run lists them all. */
const missing = (ids: Iterable<string>, table: object) => [...new Set(ids)].filter(i => !Object.hasOwn(table, i));
const interiorMap = (name: string) => grab(INTERIORS.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`))![1], /'([^']+)'/g);
const cells = (rows: string[], ch: string) => rows.flatMap((row, r) => [...row].flatMap((x, c) => (x === ch ? [[r, c]] : [])));
const MAPS = { undercroft: interiorMap('UNDER'), mine: interiorMap('MINE') };
const interiorSpawns = grab(INTERIORS, /\bsp\(([^,()]*'[^,()]*),/g).flatMap(a => grab(a, /'(\w+)'/g));
const placed = [...(PLACES + INTERIORS).matchAll(/\b(pickup|harvest)\('(\w+)', (?:'(\w+)')?/g)].map(m => ({ kind: m[1], item: m[2], id: m[3] }));
const effects = Object.values(DIALOGUE).flatMap(d => Object.values(d.nodes).flatMap(n => [...(n.do ?? []), ...(n.choices ?? []).flatMap(c => c.do ?? [])]));
const args = (verb: string) => effects.filter(e => e.split(':')[0] === verb).map(e => e.split(':')[1]);
/** Flags raised by the world, the dungeons and the lessons, not by dialogue. */
const WORLD_FLAGS = ['rang_village', 'gate_open', 'inner_gate', 'ending', 'root_open', 'choir_open', 'foundry_open', 'sealed_shift_seen', 'dragon_calm', 'lessons_open', ...SCENES.flatMap(s => Object.keys(s.sets))], SPECIAL_AT = ['keepdoor', 'innergate', 'boss', 'names'];
const npcIds = Object.fromEntries(NPCS.map(n => [n.id, n]));

describe('item and enemy references', () => {
  it('finds the source text these tests rely on', () => { expect(MAPS.undercroft.length).toBeGreaterThan(10); expect(MAPS.mine.length).toBeGreaterThan(10); expect(interiorSpawns).toContain('regent'); expect(placed.length).toBeGreaterThan(10); });
  it('enemy drops are items with sane odds', () => { for (const e of Object.values(ENEMIES)) for (const [id, p, n] of e.drops) { expect(ITEMS[id], `${e.id} drops ${id}`).toBeTruthy(); expect(p > 0 && p <= 1, `${e.id} ${id} chance`).toBe(true); expect(n ?? 1).toBeGreaterThan(0); } });
  it('attack combos point at a move the enemy has', () => { for (const e of Object.values(ENEMIES)) for (const a of e.attacks) if (a.combo) expect(e.attacks.map(x => x.id), `${e.id}/${a.id}`).toContain(a.combo); });
  it('keeps the first pack within the marked sheepfold and preserves all three kill keys', () => {
    const pack=SPAWNS.find(s=>s.id==='fold')!;
    expect(pack.flag).toBe('q_m1');
    expect(pack.members).toEqual(['wolf','wolf','wolf']);
    const {x,z,r}=LOC.fold;
    expect(Math.hypot(pack.x-x,pack.z-z)+pack.r).toBeLessThanOrEqual(r);
  });
  it('spawn groups use known enemies, unique ids and real flags', () => {
    expect(missing([...SPAWNS.flatMap(s => s.members), ...interiorSpawns], ENEMIES)).toEqual([]); expect(new Set(SPAWNS.map(s => s.id)).size).toBe(SPAWNS.length);
    for (const s of SPAWNS) { if (s.unique) expect(s.members, s.id).toContain(s.unique); if (s.flag) expect(QUEST[s.flag.replace(/^q_/, '')], `${s.id} flag ${s.flag}`).toBeTruthy(); if (s.notFlag) expect(args('flag'), `${s.id} notFlag`).toContain(s.notFlag); }
  });
  it('recipes and shops', () => { expect(missing(RECIPES.flatMap(r => [r.out, ...Object.keys(r.needs)]), ITEMS)).toEqual([]); expect(missing(Object.values(SHOPS).flatMap(s => s.stock), ITEMS)).toEqual([]); expect(missing(Object.keys(SHOPS), npcIds)).toEqual([]); });
  it('a new game starts with real things in the right slots', () => { const p = newGame().player; expect(missing([...p.inv.map(i => i.id), ...Object.values(p.equip).map(i => i.id)], ITEMS)).toEqual([]); for (const [slot, i] of Object.entries(p.equip)) { expect(SLOTS as string[]).toContain(slot); expect(ITEMS[i.id].kind).toBe(slot); } });
  it('world pickups and harvests are items with unique ids', () => { expect(missing(placed.map(p => p.item), ITEMS)).toEqual([]); const ids = placed.flatMap(p => p.id ?? []); expect(new Set(ids).size).toBe(ids.length); });
});

describe('chests and lore', () => {
  const inside = Object.entries(MAPS).flatMap(([id, rows]) => cells(rows, 'c').map(([r, c]) => `c_${id}_${r}_${c}`));
  const literal = grab(PLACES + INTERIORS, /\bchest\('(\w+)'/g), made = [...literal, ...inside];
  it('chest contents are items', () => { for (const [id, c] of Object.entries(CHESTS)) { expect(missing(c.items.map(i => i[0]), ITEMS), id).toEqual([]); expect(c.gold).toBeGreaterThanOrEqual(0); expect(c.items.every(i => i[1] > 0), id).toBe(true); } });
  it('chest ids are unique', () => { expect(new Set(made).size).toBe(made.length); expect(cells(MAPS.undercroft, 'p')).toHaveLength(1); });
  it('every chest placed in the world has loot', () => { expect(missing(made, CHESTS)).toEqual([]); });
  it('every loot entry belongs to a chest in the world', () => { expect(Object.keys(CHESTS).filter(c => !made.includes(c) && !/^c_(rv|ch|fo|be)_/.test(c))).toEqual([]); });
  it('lore and readable objects match one to one', () => {
    // Rootvault has a data-driven placement table, checked against the map in dungeons.test.ts.
    const levels = PLACES + INTERIORS + src('world/dungeons/elemental.ts');
    const read = [...WORDS.map(w => w.id), ...grab(levels, /thing\('read', '(\w+)'/g), ...grab(levels, /\.plaque\('(\w+)'/g)];
    expect(missing(read, LORE)).toEqual([]);
    expect(new Set(read).size).toBe(read.length);
    expect(Object.keys(LORE).filter(l => !read.includes(l)), 'readable text nobody can find').toEqual([]);
  });
});

describe('places and people', () => {
  it('location, bell and npc ids are unique, and bells are named', () => {
    for (const l of [LOCATIONS, BELLS, NPCS, QUESTS] as { id: string }[][]) expect(new Set(l.map(x => x.id)).size).toBe(l.length);
    expect(Object.keys(BELL_NAMES).sort()).toEqual([...BELLS.map(b => b.id), 'b_undercroft', 'b_rootvault', 'b_choir', 'b_foundry', 'b_gale', 'b_storm', 'b_belfry'].sort()); expect(LOCATIONS.filter(l => l.bell).map(l => 'b_' + l.id).sort()).toEqual(BELLS.map(b => b.id).sort());
  });
  it('everyone has dialogue and all dialogue has a speaker', () => { expect(missing(Object.keys(npcIds), DIALOGUE)).toEqual([]); expect(Object.keys(DIALOGUE).filter(d => !isSpeaker(d) && !SCENES.some(s => s.talk === d && s.name))).toEqual([]); });
  it('dialogue conditions read real quests, items and flags', () => {
    expect(missing(grab(DLG, /v\.(?:stage|active|done)\('(\w+)'/g), QUEST)).toEqual([]); expect(missing(grab(DLG, /v\.has\('(\w+)'/g), ITEMS)).toEqual([]);
    const set = [...args('flag'), ...WORLD_FLAGS]; expect([...new Set(grab(DLG, /v\.flag\('(\w+)'/g))].filter(f => !set.includes(f))).toEqual([]);
  });
});

describe('quests can be completed', () => {
  const v = viewOf(newGame()), objectives = QUESTS.filter(q => !q.main || chapters().includes(q.id)).flatMap(q => q.stages.flatMap((s, i) => s.objectives.map(o => ({ ...o, target: say(o.target, v), at: o.at && say(o.at, v), where: `${q.id}[${i}] ${o.type} ${say(o.target, v)}` }))));
  const of = (t: string) => objectives.filter(o => o.type === t);
  it('givers, rewards and map markers resolve', () => {
    expect(missing(QUESTS.map(q => q.giver), npcIds)).toEqual([]); expect(missing(QUESTS.flatMap(q => (q.reward.items ?? []).map(i => i[0])), ITEMS)).toEqual([]);
    const at = { ...LOC, ...npcIds, ...Object.fromEntries([...BELLS.map(b => b.id), ...SPECIAL_AT, 'keep_gate', ...grab(INTERIORS, /thing\('portal', '(to_\w+)'/g).map(id => 'mine/' + id), ...placed.flatMap(p => (p.id ? [`mine/${p.id}`] : []))].map(i => [i, 1])) }; expect(objectives.filter(o => !o.at || !Object.hasOwn(at, o.at)).map(o => `${o.where} at ${o.at}`)).toEqual([]);
  });
  it('every collect target can be obtained in sufficient number', () => {
    const renewable = new Set([...Object.values(ENEMIES).flatMap(e => e.drops.map(d => d[0])), ...Object.values(SHOPS).flatMap(s => s.stock), ...RECIPES.map(r => r.out), ...placed.filter(p => p.kind === 'harvest').map(p => p.item)]);
    for (const o of of('collect')) { const fixed = placed.filter(p => p.kind === 'pickup' && p.item === o.target).length + args('give').filter(i => i === o.target).length + Object.values(CHESTS).flatMap(c => c.items).filter(i => i[0] === o.target).reduce((n, i) => n + i[1], 0); expect(ITEMS[o.target], o.where).toBeTruthy(); expect(renewable.has(o.target) || fixed >= (o.count ?? 1), `${o.where}: only ${fixed} placed`).toBe(true); }
  });
  it('every flag target is set somewhere', () => { expect(of('flag').filter(o => !WORLD_FLAGS.includes(o.target) && !args('flag').includes(o.target)).map(o => o.where)).toEqual([]); });
  it('every talk target has a talk effect in their own dialogue', () => { for (const o of of('talk')) expect(JSON.stringify(DIALOGUE[o.target]?.nodes ?? {}), o.where).toContain(`"talk:${o.target}"`); });
  it('every kill target spawns and every reach target exists', () => {
    const spawned = [...SPAWNS.flatMap(s => s.members), ...interiorSpawns]; expect(of('kill').filter(o => !ENEMIES[o.target] || !spawned.includes(o.target)).map(o => o.where)).toEqual([]);
    expect(of('reach').filter(o => !LOC[o.target] && !(o.target in MAPS)).map(o => o.where)).toEqual([]);
  });
  it('every quest is started by dialogue, bar the chapters the game starts itself', () => { expect(QUESTS.map(q => q.id).filter(q => !args('start').includes(q))).toEqual(QUESTS.filter(q => q.main && !q.offered).map(q => q.id)); });
});

/** Clip names in the built animation file, read straight from the header of the GLB. */
const glb = readFileSync(new URL('../public/assets/anims.glb', import.meta.url)), CLIPS = (JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { animations: { name: string }[] }).animations.map(a => a.name);
describe('arms and arts', () => {
  it('there are exactly 24 arts, six to a weapon, all with their own names', () => { expect(ARTS).toHaveLength(24); for (const w of WEAPON_IDS) expect(artsOf(w), w).toHaveLength(6); expect(new Set(ARTS.map(a => a.id)).size).toBe(24); expect(new Set(ARTS.map(a => a.name)).size).toBe(24); expect(Object.keys(ART)).toHaveLength(24); expect(ARTS.every(a => a.desc && a.name)).toBe(true); });
  it('every weapon starts with arts that need no element, and has one at the top', () => { for (const w of WEAPON_IDS) { expect(artsOf(w).filter(a => a.tier === 0 && !a.el).length, w).toBeGreaterThanOrEqual(2); expect(artsOf(w).some(a => a.tier === 2), w).toBe(true); expect(artsOf(w).filter(a => a.el).length, w).toBeGreaterThanOrEqual(2); } for (const e of ELEMENT_IDS) expect(ARTS.some(a => a.el === e), e).toBe(true); });
  it('every clip used by arts, swings and enemies is in the built file or made from it', () => {
    expect(CLIPS.length).toBeGreaterThan(40); const has = (c: string) => CLIPS.includes(c) || MADE_CLIPS.includes(c), swings = WEAPON_IDS.flatMap(w => [...WEAPONS[w].combo, WEAPONS[w].heavy, WEAPONS[w].draw]);
    expect(ARTS.filter(a => !has(a.clip)).map(a => `${a.id}: ${a.clip}`)).toEqual([]); expect(swings.filter(x => !has(x.clip)).map(x => x.clip)).toEqual([]); expect(Object.values(ENEMIES).flatMap(e => [...e.attacks.map(a => a.clip), e.idle, e.walk].flatMap(c => (c && !has(c) ? [`${e.id}: ${c}`] : [])))).toEqual([]); for (const e of Object.values(ENEMIES)) if (e.kind !== 'wolf' && e.kind !== 'dragon') for (const a of e.attacks) expect(a.clip, `${e.id}/${a.id}`).toBeTruthy();
  });
  it('every effect of an art happens before the art ends and does something', () => { for (const a of ARTS) { expect(a.fx.length, a.id).toBeGreaterThan(0); for (const f of a.fx) { expect(f.at, a.id).toBeGreaterThanOrEqual(0); expect(f.at, `${a.id} ${f.k}`).toBeLessThan(a.dur); if ('m' in f) expect(f.m + f.e, a.id).toBeGreaterThan(0); if ('time' in f) expect(f.time, a.id).toBeGreaterThan(0); if (f.k === 'line') expect(f.n * f.step, a.id).toBeGreaterThan(0); } } });
  it('every art can be paid for by someone who has only just learned it', () => { const p = newGame().player, S = derive(p); for (const a of ARTS) { expect(a.atb, a.id).toBeGreaterThanOrEqual(1); expect(a.atb, a.id).toBeLessThanOrEqual(S.maxAtb); expect(a.mind, a.id).toBeLessThan(S.maxMp); expect(a.spend > 0 && a.spend <= 100, a.id).toBe(true); expect(a.tier, a.id).toBeLessThanOrEqual(WEAPON_XP.length - 1); } });
  it('golden can be afforded by the time it is unlocked', () => { const p = newGame().player; p.level = 4; p.dm = DRAGON_XP[1]; const S = derive(p); expect(ELEMENTS.golden.mind * S.mindCost, `cost against ${S.maxMp} Mind`).toBeLessThanOrEqual(S.maxMp); for (const e of ELEMENT_IDS) expect(ELEMENTS[e].mind).toBeLessThan(derive(newGame().player).maxMp); });
  it('swings start, land and recover in order', () => { const ok = (x: Swing, at: string) => { expect(0 < x.from && x.from < x.to && x.to < x.dur, at).toBe(true); for (const k of ['range', 'arc', 'mult', 'posture'] as const) expect(x[k], `${at} ${k}`).toBeGreaterThan(0); }; for (const w of WEAPON_IDS) { const W = WEAPONS[w]; W.combo.forEach((x, i) => ok(x, `${w} ${i}`)); ok(W.heavy, `${w} heavy`); ok(W.draw, `${w} draw`); expect(W.heavy.mult, w).toBeGreaterThan(W.combo[0].mult); expect(W.heavy.sp, w).toBeGreaterThan(0); expect(W.bars.every(b => b >= 1 && b <= 5), w).toBe(true); expect(W.id).toBe(w); } });
  it('every weapon has a configuration of every element', () => { const names: string[] = []; for (const w of WEAPON_IDS) { expect(Object.keys(CONFIGS[w]).sort(), w).toEqual([...ELEMENT_IDS].sort()); for (const e of ELEMENT_IDS) { const c = CONFIGS[w][e as 'fire']; names.push(c.name); expect(c.fn, `${w} ${e}`).toBeTruthy(); for (const k of ['elem', 'posture', 'build'] as const) expect(c[k], `${w} ${e} ${k}`).toBeGreaterThan(0); } } expect(new Set(names).size).toBe(16); });
  it('every element has a chant, a colour and an ailment of its own', () => { const all = [...ELEMENT_IDS, 'golden'] as Element[]; for (const e of all) { const E = ELEMENTS[e]; expect(E.chant.length, e).toBeGreaterThanOrEqual(3); expect(E.color).toMatch(/^#[0-9a-f]{6}$/); expect(STATUS[E.status], e).toBeTruthy(); } expect(new Set(all.map(e => ELEMENTS[e].status)).size).toBe(5); });
  it('every foe but the Listener has a weakness, and names only real elements', () => { for (const e of Object.values(ENEMIES)) { expect(missing(Object.keys(e.aff), ELEMENTS), e.id).toEqual([]); expect(ELEMENT_IDS.some(x => e.aff[x] === 'weak') || e.aff.golden === 'weak', e.id).toBe(e.id !== 'guardian'); expect(e.posture, e.id).toBeGreaterThan(0); expect(e.note, e.id).toBeTruthy(); } });
});

describe('icons', () => {
  /** An icon is good if it is already extracted, or is in the set tools/build-icons.mjs extracts from. */
  const pack = JSON.parse(readFileSync(new URL('../node_modules/@iconify-json/game-icons/icons.json', import.meta.url), 'utf8')) as { icons: object; aliases?: object };
  const known = (i: string) => Object.hasOwn(icons, i) || Object.hasOwn(pack.icons, i) || Object.hasOwn(pack.aliases ?? {}, i);
  it('every icon named in the data exists', () => {
    const must = [...Object.values(ITEMS), ...ARTS, ...Object.values(WEAPONS), ...Object.values(ELEMENTS), ...Object.entries(STATUS).map(([id, x]) => ({ id, icon: x.icon }))].map(x => [x.id, x.icon] as const); for (const [id, i] of must) expect(i, id).toBeTruthy();
    expect([...must, ...LOCATIONS.map(l => [l.id, l.icon] as const)].filter(([, i]) => i && !known(i)).map(([id, i]) => `${id}: ${i}`)).toEqual([]);
  });
});
