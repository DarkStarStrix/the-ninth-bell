import { describe, expect, it } from 'vitest';
import { battleRank, emptyTally, type BattleTally } from '../src/combat/Battle';
import { DragonArms, type ArmsEvent } from '../src/combat/DragonArms';
import { AFFINITY, BLOW, STATUS, applyStatus, exposed, inArc, mitigate, postureDamage, postureRecovery, resolveDefence, resolveStrike, tickStatus, type Blow, type DefenceInput, type StatusInst, type StrikeInput } from '../src/combat/formulas';
import { Telemetry } from '../src/combat/Telemetry';
import { CHANT, DRAGON_XP, ELEMENTS, ELEMENT_IDS, GOLDEN_CHANT, GOLDEN_HOLD, GOLDEN_TIER, REACTIONS, WEAPON_IDS, WEAPON_XP, reactionFor, tierOf, type Affinity, type Element, type MasteryTier } from '../src/data/dragon';
import { ENEMIES, affinityOf, blowOf } from '../src/data/enemies';

const TIER: MasteryTier[] = [0, 1, 2, 3], DT = 1 / 60;
const arms = () => { const log: string[] = [], a = new DragonArms((e: ArmsEvent) => log.push(`${e.k}:${e.el}`)); return { a, log }; };
/** Runs the real fixed step and returns the seconds until `stop` holds. */
const run = (a: DragonArms, tier: MasteryTier, stop: () => boolean, max = 400) => { let t = 0; while (!stop() && t < max) { a.tick(DT, tier); t += DT; } return t; };
const enchant = (a: DragonArms, el: Element = 'fire', tier: MasteryTier = 0) => { a.begin(el, tier); run(a, tier, () => !a.chant); };

describe('Dragon Arms: chanting', () => {
  it.each(TIER)('tier %i chants and holds for the time its rules say', tier => {
    const { a, log } = arms(); a.begin('ice', tier); expect(a.element).toBeNull(); expect(a.lines).toEqual(ELEMENTS.ice.chant);
    expect(run(a, tier, () => !!a.element)).toBeCloseTo(CHANT[tier].time, 1); expect(a).toMatchObject({ element: 'ice', energy: 100, chant: null, left: CHANT[tier].hold, max: CHANT[tier].hold }); expect(a.lines).toEqual([]);
    expect(run(a, tier, () => !a.element)).toBeCloseTo(CHANT[tier].hold, 0); expect(log).toEqual(['begin:ice', 'enchanted:ice', 'faded:ice']);
  });
  it('each tier is quicker, lasts longer and gives up no freedom', () => { for (let i = 1; i < 4; i++) { const p = CHANT[i - 1], c = CHANT[i]; expect(c.time).toBeLessThan(p.time); expect(c.hold).toBeGreaterThan(p.hold); expect(c.move).toBeGreaterThanOrEqual(p.move); for (const k of ['dodge', 'guard', 'attack'] as const) expect(+c[k]).toBeGreaterThanOrEqual(+p[k]); } });
  it('allows what the tier allows, and anything when not chanting', () => {
    const { a } = arms(), acts = ['still', 'move', 'dodge', 'guard', 'attack'] as const; for (const t of TIER) { expect(acts.every(x => a.allows(x, t))).toBe(true); expect(a.pace(t)).toBe(1); }
    a.begin('wind', 0); expect(TIER.map(t => acts.filter(x => a.allows(x, t)).length)).toEqual([2, 3, 4, 5]); expect(TIER.map(t => a.pace(t))).toEqual(CHANT.map(c => c.move));
  });
  it('is broken when interrupted early and backfires when interrupted late', () => {
    for (const [share, want] of [[0, 'broken'], [0.3, 'broken'], [0.59, 'broken'], [0.61, 'fatuus'], [0.99, 'fatuus']] as const) { const { a, log } = arms(); a.begin('fire', 0); a.tick(CHANT[0].time * share, 0); expect(a.interrupt(), `at ${share}`).toBe(want); expect(a).toMatchObject({ chant: null, element: null, energy: 0 }); expect(log.at(-1)).toBe(`${want}:fire`); }
    const v = arms(); v.a.begin('fire', 0); v.a.tick(CHANT[0].time * 0.95, 0); expect(v.a.interrupt(false), 'given up by choice').toBe('broken');
    const { a, log } = arms(); expect(a.interrupt()).toBe('none'); enchant(a); expect(a.interrupt()).toBe('none'); expect(a.element).toBe('fire'); expect(log).toEqual(['begin:fire', 'enchanted:fire']);
  });
  it('a glancing hit sets the chant back but never below nothing', () => { const { a } = arms(); a.jolt(1); a.begin('fire', 0); a.tick(2, 0); a.jolt(0.5); expect(a.chant!.t).toBeCloseTo(1.5); a.jolt(9); expect(a.chant!.t).toBe(0); expect(a.interrupt()).toBe('broken'); });
});
describe('Dragon Arms: the enchantment', () => {
  it('is lost the moment another element is begun', () => { const { a, log } = arms(); enchant(a, 'fire'); a.begin('ice', 0); expect(a.element).toBeNull(); expect(a.energy).toBe(0); expect(log.slice(-2)).toEqual(['released:fire', 'begin:ice']); expect(a.interrupt()).toBe('broken'); expect(a.element).toBeNull(); });
  it('is lost on release, which is what drawing another blade does', () => { const { a, log } = arms(); a.release(); expect(log).toEqual([]); enchant(a, 'thunder'); a.release(); expect(a).toMatchObject({ element: null, energy: 0, left: 0 }); expect(log.at(-1)).toBe('released:thunder'); a.release(); expect(log.filter(x => x.startsWith('released'))).toHaveLength(1); });
  it('spends energy, returns what was really released, and ends when empty', () => {
    const { a, log } = arms(); expect(a.spend(10)).toBe(0); enchant(a, 'wind'); expect(a.spend(30)).toBe(30); expect(a.energy).toBe(70); expect(a.element).toBe('wind'); expect(a.spend(100)).toBe(70); expect(a).toMatchObject({ element: null, energy: 0 }); expect(log.at(-1)).toBe('released:wind'); expect(a.spend(5)).toBe(0);
  });
  it('a full release gives all of it and time does not run while a new chant is under way', () => { const { a } = arms(); enchant(a); expect(a.spend(100)).toBe(100); expect(a.element).toBeNull(); a.begin('ice', 0); const left = a.left; a.tick(1, 0); expect(a.left).toBe(left); });
  it('reset clears everything without announcing it', () => { const { a, log } = arms(); enchant(a); a.begin('ice', 0); const n = log.length; a.reset(); expect(a).toMatchObject({ element: null, chant: null, energy: 0, left: 0 }); expect(log).toHaveLength(n); });
});
describe('Dragon Arms: golden', () => {
  const o = { weapon: 'katana' as const, tier: 1 as MasteryTier, mind: 200, cost: 110 };
  it('answers only to the katana, to mastery and to enough Mind', () => {
    const { a } = arms(); expect(a.blocked('golden', o)).toBeNull(); for (const w of WEAPON_IDS.slice(1)) { expect(a.blocked('golden', { ...o, weapon: w, tier: 3 }), w).toMatch(/Kinryū/); expect(a.blocked('fire', { ...o, weapon: w })).toBeNull(); }
    expect(a.blocked('golden', { ...o, tier: 0 })).toMatch(/Intermediate/); expect(a.blocked('fire', { ...o, tier: 0 })).toBeNull(); expect(a.blocked('golden', { ...o, mind: 109 })).toMatch(/Mind/); expect(a.blocked('ice', { ...o, mind: 25, cost: 26 })).toMatch(/Mind/); expect(a.blocked('ice', { ...o, mind: 26, cost: 26 })).toBeNull(); expect(GOLDEN_TIER).toBe(1);
    a.begin('fire', 1); expect(a.blocked('golden', o)).toMatch(/Already/);
  });
  it('is one full, stationary incantation whatever the mastery', () => {
    for (const t of TIER) { const { a, log } = arms(); a.begin('golden', t); expect(a.pace(t)).toBe(0); expect((['move', 'dodge', 'guard', 'attack'] as const).filter(x => a.allows(x, t))).toEqual([]); expect(a.allows('still', t)).toBe(true); expect(run(a, t, () => !!a.element)).toBeCloseTo(GOLDEN_CHANT, 1); expect(a.left).toBe(GOLDEN_HOLD); expect(log.at(-1)).toBe('enchanted:golden'); }
  });
  it('costs far more than any single element', () => { for (const e of ELEMENT_IDS) expect(ELEMENTS.golden.mind).toBeGreaterThan(ELEMENTS[e].mind * 3); expect(GOLDEN_CHANT).toBeGreaterThan(CHANT[0].time); });
});

const hit: StrikeInput = { ap: 20, ae: 10, mw: 1, me: 1, tp: 1, te: 2, defense: 0, phys: 1, affinity: 'neutral', stagger: 1, roll: 0.99, crit: 5, critDmg: 2, variance: 0.5 };
describe('damage', () => {
  it('defense mitigates with diminishing returns', () => { expect(mitigate(100, 0)).toBe(100); expect(mitigate(100, 60)).toBe(50); expect(mitigate(100, 1e6)).toBeGreaterThan(0); expect(mitigate(100, -50)).toBe(100); });
  it('physical and elemental damage are separate chains', () => {
    const b = resolveStrike(hit); expect(b).toEqual({ phys: 20, elem: 20, total: 40, crit: false, reflected: 0 });
    for (const o of [{ ap: 40 }, { mw: 2 }, { tp: 2 }, { defense: 60 }, { phys: 0.5 }]) { const r = resolveStrike({ ...hit, ...o }); expect(r.elem, JSON.stringify(o)).toBe(b.elem); expect(r.phys).not.toBe(b.phys); }
    for (const o of [{ ae: 20 }, { me: 2 }, { te: 1 }, { affinity: 'weak' as const }]) { const r = resolveStrike({ ...hit, ...o }); expect(r.phys, JSON.stringify(o)).toBe(b.phys); expect(r.elem).not.toBe(b.elem); }
  });
  it.each([['weak', 32, 0], ['neutral', 20, 0], ['resist', 10, 0], ['null', 0, 0], ['repel', 0, 7], ['drain', -10, 0]] as [Affinity, number, number][])('%s: elemental %i, reflected %i, steel unchanged', (affinity, elem, reflected) => { expect(resolveStrike({ ...hit, affinity })).toEqual({ phys: 20, elem, reflected, crit: false, total: 20 + elem }); });
  it('either half can be absent, and steel that lands always tells', () => { expect(resolveStrike({ ...hit, tp: 0 })).toMatchObject({ phys: 0, elem: 20 }); expect(resolveStrike({ ...hit, te: 0, affinity: 'drain' }).elem).toBeCloseTo(0); expect(resolveStrike({ ...hit, ap: 0.01, te: 0 }).phys).toBe(1); });
  it('crits and staggers raise both halves', () => { expect(resolveStrike({ ...hit, roll: 0.049 })).toMatchObject({ phys: 40, elem: 40, crit: true }); expect(resolveStrike({ ...hit, roll: 0.05 }).crit).toBe(false); expect(resolveStrike({ ...hit, forceCrit: true }).crit).toBe(true); expect(resolveStrike({ ...hit, stagger: 1.5 })).toMatchObject({ phys: 30, elem: 30 }); });
  it('varies by seven percent either way', () => { expect(resolveStrike({ ...hit, ap: 1000, variance: 0 }).phys).toBe(930); expect(resolveStrike({ ...hit, ap: 1000, variance: 1 }).phys).toBe(1070); });
});
describe('affinities and reactions', () => {
  it('a created weakness lifts every affinity: immunities to resistance, the rest to weak', () => { expect(Object.fromEntries((Object.keys(AFFINITY) as Affinity[]).map(a => [a, exposed(a)]))).toEqual({ weak: 'weak', neutral: 'weak', resist: 'weak', null: 'resist', repel: 'resist', drain: 'resist' }); for (const a of Object.keys(AFFINITY) as Affinity[]) expect(AFFINITY[exposed(a)].mult).toBeGreaterThanOrEqual(AFFINITY[a].mult); });
  it('only what hurts lets an ailment build', () => { for (const a of Object.values(AFFINITY)) expect(a.build > 0).toBe(a.mult > 0); });
  it('make a weakness on a foe that has none', () => {
    const g = ENEMIES.guardian, all = [...ELEMENT_IDS, 'golden'] as Element[]; expect(all.map(e => affinityOf(g, e)).every(a => a === 'neutral')).toBe(true);
    for (const r of REACTIONS) { expect(reactionFor([{ id: r.from }], r.by), r.name).toBe(r); expect(r.expose.length, r.name).toBeGreaterThan(0); for (const e of r.expose) expect(exposed(affinityOf(g, e)), `${r.name} opens ${e}`).toBe('weak'); }
    expect([...new Set(REACTIONS.flatMap(r => r.expose))].sort()).toEqual([...ELEMENT_IDS].sort());
  });
  it('need two different elements', () => { expect(reactionFor([], 'fire')).toBeNull(); expect(reactionFor([{ id: 'burn' }], null)).toBeNull(); expect(reactionFor([{ id: 'poison' }, { id: 'bleed' }], 'fire')).toBeNull(); expect(reactionFor([{ id: 'burn' }], 'golden')).toBeNull(); for (const e of ELEMENT_IDS) expect(reactionFor([{ id: ELEMENTS[e].status }], e), e).toBeNull(); expect(reactionFor([{ id: 'poison' }, { id: 'burn' }], 'ice')?.name).toBe('Thermal Fracture'); });
  it('leave time for a second chant once Intermediate, so one swordsman can cause them', () => { for (const r of REACTIONS) expect(STATUS[r.from].time, `${r.name} after ${r.from}`).toBeGreaterThan(CHANT[1].time + 1); });
  it('are unique for each pair and can be reached from every element', () => { const k = REACTIONS.map(r => r.from + r.by); expect(new Set(k).size).toBe(k.length); for (const e of ELEMENT_IDS) expect(REACTIONS.some(r => r.by === e || r.from === ELEMENTS[e].status), e).toBe(true); });
});
describe('posture', () => {
  it('has its own multipliers', () => { const b = { base: 10, weapon: 1, element: 1, pressured: false, guarded: false }; expect(postureDamage(b)).toBe(10); expect(postureDamage({ ...b, weapon: 1.25, element: 1.5 })).toBeCloseTo(18.75); expect(postureDamage({ ...b, pressured: true })).toBeCloseTo(16); expect(postureDamage({ ...b, guarded: true })).toBeCloseTo(7); expect(postureDamage({ ...b, pressured: true, guarded: true })).toBeCloseTo(11.2); });
  it('recovers more slowly the more wounded the foe', () => { expect(postureRecovery(100, 1)).toBeCloseTo(12); expect(postureRecovery(100, 0)).toBeCloseTo(3); let last = 0; for (let f = 0; f <= 1; f += 0.1) { const r = postureRecovery(200, f); expect(r).toBeGreaterThan(last); last = r; } });
});

const d: DefenceInput = { blow: 'strike', guarding: false, heldFor: 9, window: 0.2, facing: 1, dodging: false, safe: false, into: false, airborne: false, damage: 20, guard: 0.7 };
const says = (o: Partial<DefenceInput>) => resolveDefence({ ...d, ...o }).kind;
const BLOWS = Object.keys(BLOW) as Blow[];
describe('defence', () => {
  it('doing nothing is always a hit', () => { for (const blow of BLOWS) expect(says({ blow }), blow).toBe('hit'); });
  it('strikes: deflect inside the window, guard after it', () => { expect(says({ guarding: true, heldFor: 0 })).toBe('deflect'); expect(says({ guarding: true, heldFor: 0.2 })).toBe('deflect'); expect(says({ guarding: true, heldFor: 0.2001 })).toBe('guard'); expect(resolveDefence({ ...d, guarding: true })).toEqual({ kind: 'guard', damage: expect.closeTo(6), posture: 28 }); });
  it('thrusts: deflect in time or step into it; a late guard is pierced', () => {
    const t = { blow: 'thrust' as const }; expect(says({ ...t, guarding: true, heldFor: 0.2 })).toBe('deflect'); expect(says({ ...t, guarding: true, heldFor: 0.21 })).toBe('hit');
    expect(says({ ...t, dodging: true, into: true, safe: true })).toBe('step'); expect(says({ ...t, dodging: true, into: true })).toBe('step'); expect(says({ ...t, dodging: true, into: false, safe: true })).toBe('evade'); expect(says({ ...t, dodging: true, into: false })).toBe('hit'); expect(says({ ...t, dodging: true, into: true, facing: -1 })).toBe('hit'); expect(says({ dodging: true, into: true })).toBe('hit');
  });
  it('sweeps: only a jump counters, and no guard holds', () => { const s = { blow: 'sweep' as const }; expect(says({ ...s, airborne: true })).toBe('leap'); expect(says({ ...s, guarding: true, heldFor: 0 })).toBe('hit'); expect(says({ ...s, guarding: true })).toBe('hit'); expect(says({ ...s, dodging: true, safe: true })).toBe('evade'); for (const blow of BLOWS.filter(b => b !== 'sweep')) expect(says({ blow, airborne: true }), blow).toBe('hit'); });
  it('heavy blows and grabs cannot be guarded or deflected, only avoided', () => { for (const blow of ['heavy', 'grab'] as const) { for (const heldFor of [0, 0.1, 5]) expect(says({ blow, guarding: true, heldFor }), blow).toBe('hit'); expect(says({ blow, dodging: true, safe: true }), blow).toBe('evade'); } });
  it('magic: a projectile can be deflected or guarded, a shockwave cannot', () => { const m = { blow: 'magic' as const, guarding: true }; expect(says({ ...m, projectile: true, heldFor: 0.1 })).toBe('deflect'); expect(says({ ...m, projectile: true })).toBe('guard'); expect(says({ ...m, heldFor: 0 })).toBe('hit'); expect(says({ ...m, safe: true })).toBe('evade'); });
  it('a guard faces one way', () => { expect(says({ guarding: true, heldFor: 0, facing: 0.1 })).toBe('hit'); expect(says({ guarding: true, heldFor: 0, facing: 0.11 })).toBe('deflect'); expect(says({ guarding: true, facing: -1 })).toBe('hit'); expect(says({ facing: -1, safe: true })).toBe('evade'); });
  it('every blow has a name and an answer; all but the plain strike carry a mark', () => { for (const b of BLOWS) { expect(BLOW[b].name && BLOW[b].answer, b).toBeTruthy(); expect(!!BLOW[b].mark, b).toBe(b !== 'strike'); } const marks = BLOWS.map(b => BLOW[b].mark); expect(new Set(marks).size).toBe(marks.length); });
  it('every attack in the game can be answered, in time to see it coming', () => {
    /** What a player who reads BLOW[blow].answer would do. */
    const answer: Record<Blow, Partial<DefenceInput>> = { strike: { guarding: true, heldFor: 0.05 }, thrust: { guarding: true, heldFor: 0.05 }, sweep: { airborne: true }, heavy: { dodging: true, safe: true }, grab: { dodging: true, safe: true }, magic: { dodging: true, safe: true } };
    for (const e of Object.values(ENEMIES)) for (const a of e.attacks) { const blow = blowOf(a), at = `${e.id}/${a.id} (${blow})`; if (!a.dmg) { expect(['summon'], at).toContain(a.kind); continue; } expect(resolveDefence({ ...d, blow, damage: a.dmg, projectile: a.kind === 'proj' || a.kind === 'volley', ...answer[blow] }).kind, at).not.toBe('hit'); expect(a.hitAt, at).toBeGreaterThanOrEqual(0.3); expect(a.hitAt, at).toBeLessThan(a.dur); if (a.unblockable) expect(['strike', 'thrust'], `${at} is marked unblockable`).not.toContain(blow); if (blow === 'sweep' || blow === 'heavy' || blow === 'grab') expect(a.unblockable, `${at} should warn`).toBe(true); }
  });
});
describe('reach and ailments', () => {
  it('attack arcs respect range and angle', () => { expect(inArc(0, 0, 0, 2, 90, 0, 2, 0.4)).toBe(true); expect(inArc(0, 0, 0, 2, 90, 0, -2, 0.4)).toBe(false); expect(inArc(0, 0, 0, 2, 90, 0, 3, 0.4)).toBe(false); expect(inArc(0, 0, 0, 2, 90, 0, -0.5, 0.4)).toBe(true); expect(inArc(0, 0, Math.PI / 2, 2, 90, 2, 0, 0.4)).toBe(true); });
  it('refresh rather than stack, tick and expire', () => { const l: StatusInst[] = []; applyStatus(l, 'burn', 20); applyStatus(l, 'burn', 10); expect(l).toHaveLength(1); let total = 0, t = 0; while (l.length && t < 60) { total += tickStatus(l, DT).damage; t += DT; } expect(t).toBeCloseTo(STATUS.burn.time, 1); expect(total).toBeCloseTo(20 * STATUS.burn.dps * STATUS.burn.time, 0); });
  it('the worst slowness counts, and harmless ailments do no damage', () => { const l: StatusInst[] = []; applyStatus(l, 'chill', 50); applyStatus(l, 'gale', 50); const r = tickStatus(l, 0.1); expect(r.damage).toBe(0); expect(r.slow).toBe(Math.max(STATUS.chill.slow, STATUS.gale.slow)); });
});

describe('results', () => {
  const t = (o: Partial<BattleTally> = {}) => ({ ...emptyTally(100), time: 20, kills: 1, ...o }), order = ['D', 'C', 'B', 'A', 'S'], v = (o: Partial<BattleTally>) => order.indexOf(battleRank(t(o)));
  it('grades from careless to flawless', () => { expect(battleRank(t({ taken: 100, time: 60 }))).toBe('D'); expect(battleRank(t({ taken: 50 }))).toBe('C'); expect(battleRank(t())).toBe('B'); expect(battleRank(t({ deflects: 3 }))).toBe('A'); expect(battleRank(t({ deflects: 4, counters: 2, staggers: 1, executions: 1 }))).toBe('S'); });
  it('never falls for playing better, and never rises for being hurt or slow', () => {
    for (const k of ['deflects', 'counters', 'staggers', 'executions', 'weaknesses'] as const) for (let n = 1; n < 12; n++) expect(v({ [k]: n, taken: 30 }), `${k} ${n}`).toBeGreaterThanOrEqual(v({ [k]: n - 1, taken: 30 }));
    for (const k of ['taken', 'time'] as const) for (let n = 10; n < 300; n += 10) expect(v({ deflects: 4, counters: 2, [k]: n }), `${k} ${n}`).toBeLessThanOrEqual(v({ deflects: 4, counters: 2, [k]: n - 10 }));
    expect(battleRank(t({ taken: 200, deflects: 99, counters: 99, staggers: 99, executions: 99, weaknesses: 99 }))).not.toBe('S'); expect(battleRank(emptyTally(0))).toBeTruthy();
  });
});
describe('telemetry', () => {
  const filled = () => { let now = 0; const T = new Telemetry(() => now), add = (t: number, e: Parameters<Telemetry['add']>[0]) => { now = t; T.add(e); };
    add(1, { k: 'hit', w: 'katana', el: null, src: 'light 1', phys: 10, elem: 0, posture: 9, aff: 'neutral', foe: 'wolf' }); add(2, { k: 'hit', w: 'katana', el: 'fire', src: 'dragon_fang', phys: 20, elem: 30, posture: 34, aff: 'weak', foe: 'wolf' }); add(3, { k: 'hit', w: 'tanto', el: null, src: 'light 1', phys: 5, elem: 0, posture: 4, aff: 'neutral', foe: 'wolf' });
    add(4, { k: 'atb', n: 0.5, src: 'light' }); add(4, { k: 'atb', n: -1, src: 'dragon_fang' }); for (const how of ['deflect', 'deflect', 'step', 'leap', 'reversal', 'guard', 'hit']) add(5, { k: 'defence', how, blow: 'strike', foe: 'wolf' }); for (const to of ['pressure', 'stagger', 'execute', 'dead'] as const) add(6, { k: 'state', foe: 'wolf', to }); for (const to of ['begin', 'enchanted', 'broken', 'fatuus']) add(7, { k: 'chant', el: 'fire', to }); add(8, { k: 'react', name: 'Overload', foe: 'wolf' }); add(8, { k: 'swap', w: 'tanto', how: 'draw' }); add(8, { k: 'swap', w: 'katana', how: 'transition' }); add(11, { k: 'hurt', dmg: 12, foe: 'wolf' }); return T; };
  it('sums a fight by weapon, element and move', () => {
    const s = filled().summary(); expect(s).toMatchObject({ seconds: 10, dps: 6.5, dealt: 65, taken: 12, atbGained: 0.5, atbSpent: 1 });
    expect(s.counts).toEqual({ deflections: 2, counters: 3, guarded: 1, struck: 1, chants: 1, 'chants lost': 2, pressures: 1, staggers: 1, executions: 1, reactions: 1, transitions: 1 });
    expect(s.by['weapon katana']).toEqual({ hits: 2, dmg: 60, elem: 30, posture: 43 }); expect(s.by['weapon tanto'].hits).toBe(1); expect(s.by['element fire'].dmg).toBe(50); expect(s.by['element none'].hits).toBe(2); expect(s.by['move light 1']).toMatchObject({ hits: 2, dmg: 15 });
  });
  it('can start from a moment, clears, and exports valid JSON', () => { const T = filled(); expect(T.summary(3)).toMatchObject({ dealt: 5, taken: 12 }); expect(T.summary(99)).toMatchObject({ seconds: 0, dps: 0, dealt: 0 }); const j = JSON.parse(T.json()); expect(j.events).toHaveLength(T.log.length); expect(j.summary.dealt).toBe(65); T.clear(); expect(T.summary().dealt).toBe(0); });
  it('forgets the oldest events rather than growing for ever', () => { let n = 0; const T = new Telemetry(() => n); for (; n < 20000; n++) T.add({ k: 'atb', n: 1, src: 'x' }); expect(T.log.length).toBeLessThanOrEqual(6000); expect(T.log.at(-1)!.t).toBe(19999); });
});
describe('mastery tiers', () => {
  it.each([['weapon', WEAPON_XP], ['dragon', DRAGON_XP]] as const)('%s thresholds are exact and rising', (_n, table) => { expect(table[0]).toBe(0); expect(tierOf(0, table)).toBe(0); for (let i = 1; i < 4; i++) { expect(table[i]).toBeGreaterThan(table[i - 1]); expect(tierOf(table[i] - 1, table)).toBe(i - 1); expect(tierOf(table[i], table)).toBe(i); } expect(tierOf(1e9, table)).toBe(3); });
});
