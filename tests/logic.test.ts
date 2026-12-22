import { describe, expect, it, beforeEach } from 'vitest';
import { ATTRS, DIFFICULTY, SAVE_VERSION, newGame, type Difficulty, type SaveData } from '../src/core/GameState';
import * as Inv from '../src/inventory/Inventory';
import { MAX_ATTR, MAX_LEVEL, MAX_SHARP, bladeDamage, configName, derive, dragonTier, gainXp, train, weaponTier, xpToNext } from '../src/progression/Stats';
import { QuestLog } from '../src/quests/QuestLog';
import { EventBus } from '../src/core/EventBus';
import { migrations, parseSave, SaveStore } from '../src/persistence/SaveStore';
import { DRAGON_XP, WEAPONS, WEAPON_IDS, WEAPON_XP } from '../src/data/dragon';
import { ITEMS, MAX_UPGRADE, RECIPES, SHOPS, SLOTS, upgradeCost } from '../src/data/items';
import { QUESTS } from '../src/data/quests';
import { sealsLeft } from '../src/progression/Seals';

let s: SaveData; beforeEach(() => { s = newGame(); });
/** Adds an item and puts it on. */
const wear = (id: string, up?: number) => { Inv.add(s.player, id, 1, up); expect(Inv.equip(s.player, s.player.inv.length - 1), id).toBe(true); };

describe('inventory', () => {
  it('stacks to the limit then overflows', () => { s.player.inv = []; Inv.add(s.player, 'potion_hp', 25); expect(s.player.inv.map(x => x.qty)).toEqual([20, 5]); });
  it('refuses to remove more than held', () => { s.player.inv = []; Inv.add(s.player, 'redroot', 2); expect(Inv.remove(s.player, 'redroot', 3)).toBe(false); expect(Inv.count(s.player, 'redroot')).toBe(2); });
  it('fittings, seals and tsuba each change what they should', () => {
    const b = derive(s.player); wear('marl_knot'); let d = derive(s.player); expect(d.phys - b.phys).toBeCloseTo(6); expect(d.posture - b.posture).toBeCloseTo(0.15); expect(d.elem).toBe(b.elem);
    wear('hush_seal'); d = derive(s.player); expect(d.elem - b.elem).toBeCloseTo(12); expect(d.maxMp - b.maxMp).toBe(40); expect(d.mpRegen - b.mpRegen).toBeCloseTo(2);
    wear('regent_tsuba'); d = derive(s.player); expect(d.guard).toBeGreaterThan(b.guard); expect(d.deflect).toBeGreaterThan(b.deflect); expect(d.defense).toBeGreaterThan(b.defense); expect(d.maxHp - b.maxHp).toBe(25); expect(Inv.count(s.player, 'oak_tsuba')).toBe(1);
  });
  it('equipping swaps with what was worn, and taking off returns it', () => {
    wear('iron_menuki'); wear('clapper'); expect(s.player.equip.fitting!.id).toBe('clapper'); expect(Inv.count(s.player, 'iron_menuki')).toBe(1); expect(Inv.unequip(s.player, 'fitting')).toBe(true); expect(Inv.count(s.player, 'clapper')).toBe(1); expect(Inv.unequip(s.player, 'fitting')).toBe(false);
    const i = s.player.inv.findIndex(x => x.id === 'potion_hp'), n = s.player.inv.length; expect(Inv.equip(s.player, i)).toBe(false); expect(Inv.equip(s.player, 99)).toBe(false); expect(s.player.inv).toHaveLength(n);
  });
  it('every piece of gear fits its own slot and changes something', () => { for (const d of Object.values(ITEMS)) { if (!(SLOTS as string[]).includes(d.kind)) continue; s = newGame(); s.player.equip = {}; const b = JSON.stringify(derive(s.player)); wear(d.id); expect(s.player.equip[d.kind as 'head']!.id).toBe(d.id); expect(JSON.stringify(derive(s.player)), d.id).not.toBe(b); } });
  it('buying and selling conserve items and cannot be exploited', () => {
    s.player.gold = 100; expect(Inv.buy(s.player, 'bettany', 'watch_plate')).toBe(false); expect(Inv.buy(s.player, 'oswin', 'watch_plate')).toBe(false); expect(Inv.buy(s.player, 'bettany', 'potion_hp')).toBe(true); expect(s.player.gold).toBe(80);
    const i = s.player.inv.findIndex(x => x.id === 'potion_hp'); Inv.sell(s.player, i); expect(s.player.gold).toBeLessThan(100);
    for (const k in SHOPS) for (const id of SHOPS[k].stock) expect(Inv.buyPrice(k, id, 0.2)).toBeGreaterThan(Inv.sellPrice({ id, qty: 1 }));
    Inv.add(s.player, 'voice_root'); expect(Inv.sell(s.player, s.player.inv.findIndex(x => x.id === 'voice_root'))).toBe(false);
  });
  it('crafting is atomic', () => { s.player.inv = []; Inv.add(s.player, 'redroot', 1); expect(Inv.craft(s.player, 'r_hp', 'any')).toBe(false); expect(Inv.count(s.player, 'redroot')).toBe(1); Inv.add(s.player, 'redroot', 1); expect(Inv.craft(s.player, 'r_hp', 'any')).toBe(true); expect(Inv.count(s.player, 'potion_hp')).toBe(1); expect(Inv.count(s.player, 'redroot')).toBe(0); });
  it('upgrades raise stats, cost materials, and cap', () => { s.player.gold = 9999; Inv.add(s.player, 'iron_ore', 99); Inv.add(s.player, 'hush_shard', 9); const w = s.player.equip.body!, d = derive(s.player).defense; let n = 0; while (Inv.upgrade(s.player, w)) n++; expect(n).toBe(MAX_UPGRADE); expect(derive(s.player).defense).toBeGreaterThan(d); });
  it('an upgrade is never paid for and then not felt', () => { for (const d of Object.values(ITEMS)) if (['fitting', 'seal', 'tsuba', 'head', 'body'].includes(d.kind)) for (let up = 1; up <= MAX_UPGRADE; up++) expect(JSON.stringify(Inv.itemStats({ id: d.id, qty: 1, up })), `${d.id} +${up}`).not.toBe(JSON.stringify(Inv.itemStats({ id: d.id, qty: 1, up: up - 1 }))); s.player.gold = 9999; Inv.add(s.player, 'iron_ore', 99); expect(Inv.canUpgrade(s.player, { id: 'charm_eye', qty: 1 })).toBe(false); });
  it('sharpening improves one blade, costs exactly its price, and caps', () => {
    const p = s.player; p.gold = 9999; Inv.add(p, 'iron_ore', 99); Inv.add(p, 'hush_shard', 9); let gold = p.gold, ore = 99, shard = 9; expect(MAX_SHARP).toBe(10);
    for (let lv = 0; lv < MAX_UPGRADE; lv++) { const c = upgradeCost(lv), b = bladeDamage(p, 'odachi'); expect(Inv.sharpen(p, 'odachi')).toBe(true); expect(bladeDamage(p, 'odachi')).toBeGreaterThan(b); expect(p.blades).toEqual({ katana: 0, odachi: lv + 1, wakizashi: 0, tanto: 0 }); expect([p.gold, Inv.count(p, 'iron_ore'), Inv.count(p, 'hush_shard')]).toEqual([(gold -= c.gold), (ore -= c.iron_ore), (shard -= c.hush_shard)]); }
    expect(Inv.sharpen(p, 'odachi')).toBe(false); expect(p.gold).toBe(gold); expect(bladeDamage(p, 'odachi')).toBeCloseTo(WEAPONS.odachi.damage * 1.8);
  });
  it('past +5 it takes a Seal at +6 and another at +9, and the original +5 cap remains available', () => {
    const p = s.player; p.gold = 99999; Inv.add(p, 'iron_ore', 99); Inv.add(p, 'iron_ore', 99); Inv.add(p, 'hush_shard', 30); p.blades.katana = 5; const step = () => Inv.sharpen(p, 'katana', MAX_SHARP), held = () => JSON.stringify(p); let was = held();
    expect(step(), 'no Seal').toBe(false); expect(held()).toBe(was); p.seals = ['alpha']; was = held(); expect(Inv.sharpen(p, 'katana'), 'standard cap without a higher smith limit').toBe(false); expect(held()).toBe(was);
    for (const lv of [6, 7, 8]) { const b = bladeDamage(p, 'katana'); expect(step(), `+${lv}`).toBe(true); expect(p.blades.katana).toBe(lv); expect(bladeDamage(p, 'katana')).toBeGreaterThan(b); } expect(sealsLeft(p)).toBe(0); was = held(); expect(step(), 'second Seal missing').toBe(false); expect(held()).toBe(was);
    p.seals.push('marl'); expect([step(), step(), step()]).toEqual([true, true, false]); expect(p.blades.katana).toBe(MAX_SHARP); expect(p.seals).toEqual(['alpha', 'marl']); expect(sealsLeft(p)).toBe(0);
  });
  it('sharpening without the means changes nothing', () => { const p = s.player; for (const [g, ore, shard, lv] of [[0, 9, 9, 0], [999, 1, 9, 0], [999, 99, 0, 3]]) { p.inv = []; p.gold = g; p.blades.tanto = lv; Inv.add(p, 'iron_ore', ore); Inv.add(p, 'hush_shard', shard); const was = JSON.stringify(p); expect(Inv.sharpen(p, 'tanto')).toBe(false); expect(JSON.stringify(p)).toBe(was); } });
});
describe('progression', () => {
  it('levels up across multiple thresholds and keeps the remainder', () => { expect(gainXp(s.player, xpToNext(1) + xpToNext(2) + 5)).toBe(2); expect(s.player).toMatchObject({ level: 3, xp: 5 }); });
  it('caps at max level', () => { gainXp(s.player, 1e7); expect(s.player).toMatchObject({ level: MAX_LEVEL, xp: 0 }); expect(gainXp(s.player, 500)).toBe(0); expect(s.player.xp).toBe(0); });
  it('abilities grow by use, more slowly each time, up to a limit', () => {
    const p = s.player, step = (at: number) => { p.attrs.str = at; train(p, 'str', 1); return p.attrs.str - at; }; expect(step(10)).toBeCloseTo(1); let last = 9; for (const a of [10, 15, 20, 30, 40, 55]) { const g = step(a); expect(g).toBeGreaterThan(0); expect(g, `at ${a}`).toBeLessThan(last); last = g; }
    p.attrs.str = 10.95; expect(train(p, 'str', 0.1)).toBe(1); expect(train(p, 'str', 0.01)).toBe(0); expect(train(p, 'str', 1e6)).toBe(MAX_ATTR - 11); expect(p.attrs.str).toBe(MAX_ATTR); expect(train(p, 'str', 5)).toBe(0); expect(p.attrs.dex).toBe(10);
  });
  it('every ability does something a player can feel', () => { const b = derive(s.player), better: Record<string, (d: typeof b) => boolean> = { str: d => d.phys > b.phys, end: d => d.maxHp > b.maxHp && d.maxSp > b.maxSp && d.maxPosture > b.maxPosture, dex: d => d.crit > b.crit, agi: d => d.speed > b.speed && d.dodgeCost < b.dodgeCost, mag: d => d.maxMp > b.maxMp && d.elem > b.elem }; for (const a of ATTRS) { const q = newGame().player; q.attrs[a.id] += 10; expect(better[a.id](derive(q)), a.id).toBe(true); } });
  it.each(WEAPON_IDS)('%s: numbers stay sane from the first level to the last', w => {
    for (const diff of Object.keys(DIFFICULTY) as Difficulty[]) { let prev = null as ReturnType<typeof derive> | null; for (let lv = 1; lv <= MAX_LEVEL; lv++) { const p = newGame(diff).player, a = Math.min(MAX_ATTR, 10 + lv * 2); p.level = lv; p.wm[w] = lv * 40; p.dm = lv * 45; for (const k of ATTRS) p.attrs[k.id] = a; const d = derive(p, w), at = `${diff} level ${lv}`;
      for (const [k, v] of Object.entries(d)) { expect(Number.isFinite(v), `${at} ${k}`).toBe(true); expect(v, `${at} ${k}`).toBeGreaterThan(k === 'defense' ? -0.001 : 0); } expect(d.guard).toBeLessThanOrEqual(0.96); expect(d.deflect, at).toBeGreaterThanOrEqual(0.1); expect(d.deflect, at).toBeLessThan(0.45); expect(d.crit).toBeLessThan(60); expect(d.dodgeCost).toBeGreaterThanOrEqual(0.5); expect(d.dodgeCost).toBeLessThanOrEqual(1); expect(d.speed).toBeLessThan(1.6); expect(d.maxAtb).toBe(3);
      if (prev) for (const k of ['maxHp', 'maxMp', 'maxSp', 'maxPosture', 'phys', 'elem', 'defense', 'enchant'] as const) expect(d[k], `${at} ${k}`).toBeGreaterThanOrEqual(prev[k]); prev = d; } }
  });
  it('the blades keep their characters', () => { const d = Object.fromEntries(WEAPON_IDS.map(w => [w, derive(s.player, w)])); expect(d.odachi.phys).toBeGreaterThan(d.katana.phys); expect(d.katana.phys).toBeGreaterThan(d.wakizashi.phys); expect(d.wakizashi.phys).toBeGreaterThan(d.tanto.phys); expect(d.wakizashi.deflect).toBe(Math.max(...WEAPON_IDS.map(w => d[w].deflect))); expect(d.tanto.crit).toBe(Math.max(...WEAPON_IDS.map(w => d[w].crit))); expect(derive(s.player)).toEqual(d.katana); });
  it('difficulty changes the deflect window and nothing else here', () => { const [a, b, c] = (['story', 'adventurer', 'legend'] as const).map(x => derive(newGame(x).player)); expect(a.deflect).toBeGreaterThan(b.deflect); expect(b.deflect).toBeGreaterThan(c.deflect); expect({ ...a, deflect: 0 }).toEqual({ ...c, deflect: 0 }); });
  it('Dragon Heart lifts the body at the price of exertion', () => { const p = s.player, a = derive(p), h = derive(p, 'katana', true); expect(h.phys).toBeGreaterThan(a.phys); expect(h.speed).toBeGreaterThan(a.speed); expect(h.maxPosture).toBeGreaterThan(a.maxPosture); expect(h.dodgeCost).toBeGreaterThan(a.dodgeCost); expect(h.maxHp).toBe(a.maxHp); });
  it('mastery is per weapon, and names each enchantment', () => { const p = s.player; p.wm.tanto = WEAPON_XP[2]; p.dm = DRAGON_XP[1]; expect(WEAPON_IDS.map(w => weaponTier(p, w))).toEqual([0, 0, 0, 2]); expect(dragonTier(p)).toBe(1); expect(derive(p).mindCost).toBeLessThan(1); expect(derive(p).enchant).toBeGreaterThan(derive(newGame().player).enchant); expect(configName('katana', 'fire')).toBe('Crimson Fang'); expect(configName('katana', 'golden')).toBe('Sovereign Enchantment'); expect(configName('odachi', null)).toBe('Ōdachi'); });
});
describe('quests', () => {
  it('runs the opening quest start to finish', () => {
    const bus = new EventBus(), q = new QuestLog(s, bus), done: string[] = []; q.onReward = id => done.push(id);
    q.start('m1'); bus.emit('kill', { id: 'wolf' }); expect(q.stage('m1')).toBe(0); bus.emit('talk', { id: 'maud' }); expect(q.stage('m1')).toBe(1);
    bus.emit('flag', { id: 'rang_village' }); for (let i = 0; i < 3; i++) bus.emit('kill', { id: 'wolf' }); expect(q.stage('m1')).toBe(2); bus.emit('talk', { id: 'maud' }); expect(done).toEqual(['m1']);
  });
  it('credits items already held, and order of completion does not matter', () => {
    const bus = new EventBus(), q = new QuestLog(s, bus); Inv.add(s.player, 'iron_ore', 5); q.start('s_iron'); expect(q.stage('s_iron')).toBe(1);
    s.world.defeated.push('alpha'); q.start('s_wolf'); expect(q.stage('s_wolf')).toBe(1);
  });
  it('rewards fire only once', () => { const bus = new EventBus(), q = new QuestLog(s, bus); let n = 0; q.onReward = () => n++; s.world.flags.gate_open = 1; q.start('m2'); ['voice_root', 'voice_stone', 'voice_water'].forEach(i => { Inv.add(s.player, i); bus.emit('collect', { id: i, qty: 1 }); }); bus.emit('flag', { id: 'gate_open' }); expect(n).toBe(1); expect(q.start('m2')).toBe(false); });
});
describe('saves', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  it('refuses a save from another campaign without replacing a Vale slot', () => {
    const ls = mem(), st = new SaveStore(ls);
    expect(st.write('slot1', s)).toBe(true);
    const previous = new Map(ls.m);
    const other = { ...s, world: { ...s.world, watch: { scene: 'another' } } };
    expect(parseSave(JSON.stringify(other))).toBeNull();
    expect(st.write('slot1', other)).toBe(false);
    expect(ls.m).toEqual(previous);
    expect(st.read('slot1')?.player.name).toBe(s.player.name);
  });
  it('round-trips', () => { const ls = mem(), st = new SaveStore(ls); s.world.pos = [1, 2, 3]; s.quests.m1 = { stage: 1, progress: [2, 0] }; s.world.flags.x = 1; Object.assign(s.player, { active: 'tanto', dm: 130.5, blades: { katana: 2, odachi: 0, wakizashi: 5, tanto: 1 }, wm: { katana: 90, odachi: 1.5, wakizashi: 0, tanto: 700 }, bestiary: { wolf: { seen: 4, kills: 3, el: ['fire', 'ice'] } }, attrs: { str: 12.25, end: 10, dex: 11, agi: 10, mag: 60 } }); wear('clapper', 2); st.write('slot1', s); const r = st.read('slot1')!; expect(r.player).toEqual(s.player); expect(r.quests).toEqual(s.quests); expect(r.world).toEqual(s.world); });
  it('rejects garbage, newer versions and drops unknown content', () => {
    for (const bad of ['', '{', 'null', '5', '[]', '"x"', '{"version":3}', '{"version":4,"player":{}}', JSON.stringify({ ...s, version: 99 }), JSON.stringify({ ...s, version: 0 }), JSON.stringify({ ...s, version: '4' })]) expect(parseSave(bad), bad.slice(0, 40)).toBeNull();
    const r = parseSave(JSON.stringify({ ...s, player: { ...s.player, gold: 'lots', active: 'axe', difficulty: 'nightmare', wm: { katana: -5, tanto: 'x' }, blades: { katana: 99 }, dm: null, attrs: { str: 1e9, mag: -3 }, bestiary: { nope: { el: [] }, wolf: 5, alpha: { seen: 'x', kills: 2, el: ['fire'] } }, equip: { head: { id: 'clapper', qty: 1 }, body: { id: 'hide_coat', qty: 1 }, weapon: { id: 'hood', qty: 1 } }, inv: [{ id: 'nope', qty: 1 }, { id: 'stew', qty: 2 }, null, { id: 'stew', qty: -4 }] }, quests: { nope: { stage: 0 }, m1: { stage: 77 } } }))!;
    expect(r.player).toMatchObject({ gold: 0, active: 'katana', difficulty: 'adventurer', dm: 0, wm: { katana: 0, odachi: 0, wakizashi: 0, tanto: 0 }, blades: { katana: MAX_SHARP, odachi: 0, wakizashi: 0, tanto: 0 }, attrs: { str: 60, end: 10, dex: 10, agi: 10, mag: 10 } }); expect(r.player.bestiary).toEqual({ alpha: { seen: 0, kills: 2, el: ['fire'] } }); expect(r.player.equip).toEqual({ body: { id: 'hide_coat', qty: 1 } }); expect(r.player.inv).toEqual([{ id: 'stew', qty: 2 }]); expect(r.quests).toEqual({});
  });
  it('whatever single field is spoiled, the save is refused or still playable', () => {
    const bad: string[] = []; for (const part of ['player', 'world'] as const) for (const k of Object.keys(s[part])) for (const v of [null, 5, 'x', [], {}]) { const c: any = structuredClone(s); c[part][k] = v; try { const r = parseSave(JSON.stringify(c)); if (!r) continue; const d = derive(r.player); if (!Object.values(d).every(Number.isFinite)) throw new Error('NaN stats'); Inv.count(r.player, 'stew'); void r.world.flags.x; void r.world.harvested.x; if (![r.world.hours, r.world.day, r.world.playSeconds, r.world.deaths, r.world.kills].every(Number.isFinite)) throw new Error('NaN world'); } catch (e) { bad.push(`${part}.${k} = ${JSON.stringify(v)}: ${(e as Error).message}`); } } expect(bad).toEqual([]);
  });
  it('falls back to the backup when the newest save is damaged', () => { const ls = mem(), st = new SaveStore(ls); s.player.gold = 77; st.write('auto', s); st.write('auto', s); ls.setItem('ninthbell.save.auto', '{broken'); expect(st.read('auto')!.player.gold).toBe(77); });
});
/** Everything the version 3 game could put in a bag or on a body, with the slot it was worn in. */
const V3: Record<string, string> = { ringers_blade: 'weapon', wood_axe: 'weapon', fennick_sabre: 'weapon', bone_blade: 'weapon', marl_cleaver: 'weapon', cinder_edge: 'weapon', hollow_axe: 'weapon', clapper: 'weapon', birch_staff: 'weapon', hush_staff: 'weapon', hunting_crossbow: 'ranged', corin_bow: 'ranged', bone_arbalest: 'ranged', round_shield: 'shield', square_shield: 'shield', spike_shield: 'shield', regent_shield: 'shield', ringer_garb: 'body', hide_coat: 'body', vale_robe: 'body', watch_plate: 'body', hollow_plate: 'body', hood: 'head', bear_hat: 'head', star_hat: 'head', watch_helm: 'head', charm_wren: 'charm', charm_brother: 'charm', charm_names: 'charm', charm_eye: 'charm', potion_hp: '', potion_hp2: '', potion_mp: '', stew: '', iron_ore: '', redroot: '', moonpetal: '', wolf_pelt: '', bone_dust: '', hush_shard: '', voice_root: '', voice_stone: '', voice_water: '', undercroft_key: '', pay_token: '', toll_ledger: '', name_stone: '' };
/** A save exactly as the version 3 game wrote it. */
const v3 = (player: object = {}, rest: object = {}): any => ({ version: 3, savedAt: 1234, player: { name: 'Wren', look: { head: 'mage', cloth: 0.3, skin: 0.5 }, origin: 'forester', level: 7, xp: 41, skillPoints: 2, attrPoints: 1, attrs: { vit: 9, end: 7, mnd: 6, str: 8, dex: 12, int: 5 }, hp: 88, mp: 30.5, sp: 70, gold: 312, inv: [{ id: 'potion_hp', qty: 4 }, { id: 'voice_root', qty: 1 }], equip: { weapon: { id: 'ringers_blade', qty: 1 }, body: { id: 'hide_coat', qty: 1, up: 2 } }, skills: { heavy_hand: 1, whirl: 1 }, hotbar: ['handbell', 'whirl', null, null, null], ...player }, quests: { m1: { stage: 2, progress: [0], done: true }, m2: { stage: 0, progress: [1, 0, 0] }, s_wolf: { stage: 1, progress: [0] } }, world: { seed: 90210, hours: 13.5, day: 3, pos: [10, 4, -20], yaw: 1.2, zone: 'vale', flags: { rang_village: 1, tip_gear: 1 }, discovered: ['village', 'mine'], bells: ['b_village', 'b_mine'], opened: ['c_village'], harvested: { h1: 2 }, defeated: ['alpha'], seen: [1, 2, 3], lastBell: 'b_mine', playSeconds: 4000, deaths: 2, kills: 31, tracked: 'm2' }, ...rest });
const load = (d: unknown) => parseSave(JSON.stringify(d))!;
describe('saves from the older game', () => {
  it('has a step for every old version', () => { expect(Object.keys(migrations)).toEqual(Array.from({ length: SAVE_VERSION - 1 }, (_, i) => String(i + 1))); });
  it('keeps the world, the quests, the level and the purse untouched', () => { const old = v3(), r = load(old); expect(r.version).toBe(SAVE_VERSION); expect(r.quests).toEqual(old.quests); expect(r.world).toEqual({ ...old.world, flags: { ...old.world.flags, edric: 1, ido: 1 } }); expect(r.savedAt).toBe(1234); expect(r.player).toMatchObject({ level: 7, xp: 41, gold: 312, hp: 88, mp: 30.5, sp: 70 }); });
  it('turns the hero into Alaric, spent points into growth, and level into some mastery', () => {
    const r = load(v3()).player as any; expect(r.name).toBe('Alaric Veyne'); for (const k of ['skills', 'hotbar', 'skillPoints', 'attrPoints', 'origin']) expect(r[k], k).toBeUndefined(); expect(r.look).toEqual(newGame().player.look); expect(r.attrs).toEqual({ str: 16, end: 19, dex: 24, agi: 12, mag: 11.5 }); expect(r.active).toBe('katana'); expect(r.blades).toEqual({ katana: 0, odachi: 0, wakizashi: 0, tanto: 0 }); expect(r.wm.odachi).toBe(154); expect(r.dm).toBe(168); expect(r.difficulty).toBe('adventurer'); expect(r.bestiary).toEqual({});
    const hi = load(v3({ level: 20, attrs: { vit: 40, end: 40, mnd: 40, str: 40, dex: 40, int: 40 } })).player; for (const a of ATTRS) expect(hi.attrs[a.id], a.id).toBeLessThanOrEqual(MAX_ATTR); expect(weaponTier(hi, 'katana')).toBeLessThan(3); const fresh = load(v3({ level: 1, attrs: { vit: 5, end: 5, mnd: 5, str: 5, dex: 5, int: 5 } })).player; expect(fresh.attrs).toEqual(newGame().player.attrs); expect(weaponTier(fresh, 'katana')).toBe(0);
  });
  it('every item carried becomes a real item, keeping its number and upgrades', () => { const bag = Object.keys(V3).map((id, i) => ({ id, qty: 1, up: (i % 4) + 1 })), r = load(v3({ inv: bag })).player.inv; expect(r).toHaveLength(bag.length - 1); expect(r.every(x => ITEMS[x.id])).toBe(true); expect(r.map(x => x.up)).toEqual(bag.filter(b => b.id !== 'ringers_blade').map(b => b.up)); expect(r.map(x => x.id)).toEqual(expect.arrayContaining(['iron_menuki', 'marl_knot', 'birch_seal', 'corin_seal', 'thorn_tsuba', 'voice_water'])); });
  it('every item worn is still owned afterwards', () => { const lost: string[] = []; for (const [id, slot] of Object.entries(V3)) { if (!slot || id === 'ringers_blade') continue; const as = load(v3({ inv: [{ id, qty: 1 }], equip: {} })).player.inv[0].id, p = load(v3({ inv: [], equip: { [slot]: { id, qty: 1, up: 1 } } })).player, held = [...p.inv, ...Object.values(p.equip)]; if (!held.some(x => x.id === as && x.up === 1)) lost.push(`${id} in ${slot} (now ${as}, a ${ITEMS[as].kind})`); } expect(lost).toEqual([]); });
  it('puts worn gear in its new slot, and drops the plain blade', () => { const e = load(v3({ equip: { weapon: { id: 'marl_cleaver', qty: 1, up: 3 }, ranged: { id: 'corin_bow', qty: 1 }, shield: { id: 'regent_shield', qty: 1 }, head: { id: 'watch_helm', qty: 1 }, charm: { id: 'charm_eye', qty: 1 } } })).player.equip; expect(e).toEqual({ fitting: { id: 'marl_knot', qty: 1, up: 3 }, seal: { id: 'corin_seal', qty: 1 }, tsuba: { id: 'regent_tsuba', qty: 1 }, head: { id: 'watch_helm', qty: 1 }, charm: { id: 'charm_eye', qty: 1 } }); expect(load(v3()).player.equip).toEqual({ body: { id: 'hide_coat', qty: 1, up: 2 } }); });
  it('comes through the whole chain from versions 1 and 2', () => { const one = v3(); one.version = 1; delete one.world.bells; delete one.world.harvested; delete one.world.tracked; delete one.player.origin; const r = load(one); expect(r.version).toBe(SAVE_VERSION); expect(r.world).toMatchObject({ bells: [], harvested: {}, tracked: null, discovered: ['village', 'mine'] }); expect(r.quests).toEqual(v3().quests); expect(r.player.attrs.dex).toBe(24); const two = v3(); two.version = 2; delete two.world.tracked; expect(load(two).world).toMatchObject({ tracked: null, bells: ['b_village', 'b_mine'] }); });
  it('survives junk in an old save', () => { for (const p of [{ attrs: null }, { attrs: { str: 'x', dex: null } }, { inv: null }, { inv: [null, 5, {}, { id: 'wood_axe' }, { id: 'corin_bow', qty: 1 }] }, { equip: null }, { equip: { weapon: null, ranged: 7, zzz: { id: 'hood', qty: 1 } } }, { level: 'x' }, { level: null, skills: 3 }]) { const r = load(v3(p)); expect(r, JSON.stringify(p)).not.toBeNull(); expect(Object.values(derive(r.player)).every(Number.isFinite), JSON.stringify(p)).toBe(true); expect(r.player.inv.every(x => ITEMS[x.id] && x.qty > 0)).toBe(true); expect(r.quests.m1.done).toBe(true); } });
  it('is written back as the new version and read again unchanged', () => { const m = new Map<string, string>(), st = new SaveStore({ getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) }), r = load(v3()); st.write('slot2', r); const again = st.read('slot2')!; expect(again.player).toEqual(r.player); expect(again.world).toEqual(r.world); });
});
describe('content integrity', () => {
  it('data references resolve', () => {
    for (const r of RECIPES) { expect(ITEMS[r.out]).toBeTruthy(); Object.keys(r.needs).forEach(k => expect(ITEMS[k], k).toBeTruthy()); }
    for (const q of QUESTS) { q.reward.items?.forEach(([i]) => expect(ITEMS[i], i).toBeTruthy()); q.stages.forEach(st => st.objectives.forEach(o => { if (o.type === 'collect') expect(ITEMS[o.target as string]).toBeTruthy(); })); }
  });
});
