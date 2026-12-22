import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BARS, BLOWS, GOLD, KINRYU, LAST, SAID, SLOW, type Move } from '../src/data/kinryu';
import { ENEMIES } from '../src/data/enemies';
import { DRAGON_LINES } from '../src/data/dialogue';
import { GAP, NODES, Path, Spine, girth } from '../src/entities/dragon/spine';

/** The blows each move is made of. */
const USES: Record<Move, string[]> = { claws: ['claw', 'claw2'], bite: ['bite'], rake: ['rake'], gale: ['gale'], charge: ['charge'], bolts: ['bolt'], slam: ['slam'], roar: ['roar'], frost: ['frost'], icicles: ['icicle'], coil: ['coil'], fire: ['fire'], meteors: ['meteor'], chorus: ['gale', 'slam', 'icicle', 'fire'], great: ['great'] };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
describe('the four bars', () => {
  it('there are four, one to a voice, each with its own note, colour and hour', () => { expect(BARS.map(b => b.voice)).toEqual(['wind', 'thunder', 'ice', 'fire']); for (const k of ['note', 'color', 'sign', 'hours', 'name'] as const) expect(new Set(BARS.map(b => b[k])).size, k).toBe(4); });
  it('each is weak to one element and shrugs off its own', () => { for (const b of BARS) { expect(Object.values(b.aff).filter(a => a === 'weak'), b.name).toHaveLength(1); expect(b.aff[b.voice], b.name).toBe('resist'); } });
  it('health and force never fall from one bar to the next', () => { for (let i = 1; i < 4; i++) for (const k of ['hp', 'posture', 'power'] as const) expect(BARS[i][k], `${k} ${i}`).toBeGreaterThanOrEqual(BARS[i - 1][k]); expect(ENEMIES[KINRYU.id].hp).toBe(BARS[0].hp); expect(ENEMIES[KINRYU.id].posture).toBe(BARS[0].posture); });
  it('nothing comes in a string before it has been shown alone', () => { const shown = new Set<Move>(); BARS.forEach((b, i) => { b.teach.forEach(m => { expect(shown.has(m), `${m} taught twice`).toBe(false); shown.add(m); }); for (const s of b.strings) for (const m of s) expect(shown.has(m), `bar ${i} ${m}`).toBe(true); }); });
  it('every string is short, and a real opening follows it', () => { for (const b of BARS) { expect(b.rest).toBeGreaterThanOrEqual(3.5); for (const s of b.strings) expect(s.length).toBeLessThanOrEqual(2); } expect(SLOW).toBeGreaterThan(1.3); });
  it('the last bar cannot be finished before the great attack is due', () => { expect(GOLD.at).toBeGreaterThan(GOLD.floor); expect(LAST).toBeGreaterThan(GOLD.floor); expect(GOLD.strings.flat()).toContain('great'); expect(GOLD.tries).toBeGreaterThan(0); });
  it('a line asked for that is not there is silence, never a fault', () => { for (const i of [SAID.wake, SAID.great, ...SAID.bars]) expect(DRAGON_LINES[i] === undefined || !!DRAGON_LINES[i].text).toBe(true); });
});
describe('its blows', () => {
  it('every move has its blows in the table', () => { for (const [m, L] of Object.entries(USES)) for (const id of L) expect(BLOWS[id], `${m}: ${id}`).toBeTruthy(); expect(Object.keys(BLOWS).sort()).toEqual([...new Set(Object.values(USES).flat())].sort()); });
  it('gives time to answer, even at its quickest', () => { const quick = Math.min(...BARS.map(b => b.haste)); for (const a of Object.values(BLOWS)) { expect(a.hitAt * quick, a.id).toBeGreaterThan(0.5); expect(a.blow, a.id).toBeTruthy(); } });
  it('no single blow kills an unhurt level 10 in ordinary armour', () => { const most = Math.max(...BARS.map(b => b.power)); for (const a of Object.values(BLOWS)) expect(a.dmg * most, a.id).toBeLessThan(290); });
  it('only what can be guarded is marked so', () => { for (const a of Object.values(BLOWS)) expect(!!a.unblockable, a.id).toBe(a.blow !== 'strike' && a.blow !== 'thrust'); });
});
describe('its body', () => {
  const swim = () => { const s = new Spine(() => 0), P = [...Array(14)].map((_, i) => V(Math.sin(i * 0.5) * 14, 1.2, Math.cos(i * 0.5) * 14)); s.path.lay(P); s.s = s.path.end - 25; s.settle(); return s; };
  it('is thick in the middle, thin at the ends, and never without a size', () => { for (let i = 0; i < NODES; i++) expect(girth(i), String(i)).toBeGreaterThan(0); expect(girth(20)).toBeGreaterThan(girth(NODES - 1) * 2); });
  it('keeps its length and never breaks as it moves', () => { const s = swim(); s.v = 8; for (let k = 0; k < 170; k++) { s.update(1 / 60); const n = s.now.at; for (let i = 1; i < NODES; i++) { const d = n[i].distanceTo(n[i - 1]); expect(Number.isFinite(d)).toBe(true); expect(d, `${k}/${i}`).toBeLessThan(GAP * 1.6); } } });
  it('has no sudden jumps from one step to the next', () => { const s = swim(); s.v = 8; let was = s.now.at.map(p => p.clone()); for (let k = 0; k < 120; k++) { s.update(1 / 60); s.now.at.forEach((p, i) => expect(p.distanceTo(was[i]), `${k}/${i}`).toBeLessThan(0.6)); was = s.now.at.map(p => p.clone()); } });
  it('a path can be carried on from wherever it is', () => { const p = new Path(); p.lay([V(0, 0, 0), V(0, 0, 10), V(0, 0, 20)]); const e = p.end; p.extend(15, [V(5, 0, 22), V(12, 0, 24)]); expect(p.end).toBeGreaterThan(15); expect(Number.isFinite(e)).toBe(true); });
});
