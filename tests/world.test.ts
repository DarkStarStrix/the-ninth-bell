import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { NavGrid } from '../src/ai/NavGrid';
import { WORLD_SEED } from '../src/core/GameState';
import { BELLS, HALF, LOCATIONS, PATHS } from '../src/data/locations';
import { WorldGen } from '../src/world/WorldGen';

/** Same limits World.buildNav uses, without the physics probe for buildings and trees. */
const MAX_SLOPE = 1.05, WADE = 0.6;
const onBridge = (x: number, z: number, slack = 0) => (Math.abs(z - 112) < 1.4 + slack && x < -128 && x > -170) || (Math.abs(x - 14) < 2.4 + slack && z < -138 && z > -190);
let gen: WorldGen, nav: NavGrid;
const why = (x: number, z: number) => { const y = gen.height(x, z), w = gen.water(x, z), s = gen.slope(x, z); return y < -0.4 || w > y + WADE ? `under water (ground ${y.toFixed(1)})` : s > MAX_SLOPE ? `slope ${s.toFixed(2)}` : null; };
beforeAll(() => { gen = new WorldGen(WORLD_SEED); nav = new NavGrid(-HALF, -HALF, HALF, HALF, 2, (x, z) => !onBridge(x, z) && !!why(x, z)); });
const ends = (p: [number, number][] | null, x: number, z: number) => !!p && Math.hypot(p.at(-1)![0] - x, p.at(-1)![1] - z) < 0.01;

describe('terrain', () => {
  it('lets nobody reach the castle except by the causeway', () => {
    const shut = new NavGrid(-HALF, -HALF, HALF, HALF, 2, (x, z) => (Math.abs(x - 14) < 2.4 && z < -138 && z > -190) || !!why(x, z));
    for (const [x, z] of [[14, -196], [14, -276], [-28, -232], [56, -232]]) { expect(shut.blocked(x, z)).toBe(false); expect(ends(shut.path(0, 106, x, z, 200000), x, z)).toBe(false); }
    expect(ends(nav.path(0, 106, 14, -196, 200000), 14, -196)).toBe(true);
    for (const [x, z] of [[-39, -232], [66, -232], [14, -286]]) expect(ends(nav.path(x, z, 0, 106, 200000), 0, 106), `way out of the ravine from ${x},${z}`).toBe(true);
  });
  it('is identical for the same seed and different for another', () => {
    const again = new WorldGen(WORLD_SEED), other = new WorldGen(WORLD_SEED + 1); expect(Buffer.from(again.h.buffer).equals(Buffer.from(gen.h.buffer))).toBe(true); expect(Buffer.from(again.splat.buffer).equals(Buffer.from(gen.splat.buffer))).toBe(true);
    let differ = 0; for (let i = 0; i < gen.h.length; i++) if (Math.abs(gen.h[i] - other.h[i]) > 0.1) differ++; expect(differ / gen.h.length).toBeGreaterThan(0.5);
  });
  it('has no holes or spikes in the data', () => { expect(gen.h.every(v => Number.isFinite(v) && v > -30 && v < 250)).toBe(true); });
  // The Weeping Stair marker is the plunge pool itself.
  it('puts every location on dry, walkable ground', () => { expect(LOCATIONS.filter(l => l.id !== 'falls').flatMap(l => { const p = why(l.x, l.z); return p ? [`${l.id}: ${p}`] : []; })).toEqual([]); expect(gen.water(-103, -92)).toBeGreaterThan(gen.height(-103, -92)); });
  it('puts every bell shrine on dry, walkable ground', () => { expect(BELLS.flatMap(b => { const p = why(b.x, b.z); return p ? [`${b.id} (${b.x}, ${b.z}): ${p}`] : []; })).toEqual([]); });
  it('keeps every road walkable along its whole length, bridges aside', () => { expect(gen.roadPts.length).toBeGreaterThan(1000); expect(gen.roadPts.filter(p => !onBridge(p.x, p.z, 1.6)).flatMap(p => { const w = why(p.x, p.z); return w ? [`${p.x.toFixed(0)},${p.z.toFixed(0)}: ${w}`] : []; })).toEqual([]); });
  it('has water under Reed Crossing and a gorge under the causeway', () => { expect(gen.water(-150, 112)).toBeGreaterThan(gen.height(-150, 112)); expect(gen.height(14, -163)).toBeLessThan(gen.height(14, -136) - 10); });
});
describe('routes across the Vale', () => {
  it('follows every road end to end', () => { PATHS.forEach((p, i) => { const a = p.pts[0], b = p.pts.at(-1)!; expect(ends(nav.path(a[0], a[1], b[0], b[1], 1e5), b[0], b[1]), `road ${i}`).toBe(true); }); });
  // The chapel stands on an island and the falls marker is in the pool: both are swum to.
  it('reaches every place on foot from where the player wakes', () => { expect(LOCATIONS.filter(l => !['chapel', 'falls'].includes(l.id) && !ends(nav.path(-62, 203, l.x, l.z, 1e5), l.x, l.z)).map(l => l.id)).toEqual([]); });
});
describe('A*', () => {
  const grid = (rows: string[]) => new NavGrid(0, 0, rows[0].length, rows.length, 1, (x, z) => rows[Math.floor(z)][Math.floor(x)] === '#');
  const honest = (g: NavGrid, from: [number, number], p: [number, number][]) => { let a = from; for (const b of p) { expect(g.clear(a[0], a[1], b[0], b[1]), `${a} -> ${b}`).toBe(true); a = b; } };
  it('goes straight across open ground', () => { expect(grid(Array(8).fill('........')).path(0.5, 0.5, 7.5, 7.5)).toEqual([[7.5, 7.5]]); });
  it('goes round a wall without crossing it or cutting corners', () => { const g = grid(['.......', '...#...', '...#...', '...#...', '...#...', '...#...', '...#...']), p = g.path(0.5, 6.5, 6.5, 6.5)!; expect(g.clear(0.5, 6.5, 6.5, 6.5)).toBe(false); expect(ends(p, 6.5, 6.5)).toBe(true); expect(Math.min(...p.map(q => q[1]))).toBeLessThan(1); honest(g, [0.5, 6.5], p); });
  it('will not squeeze between two diagonal blocks', () => { const g = grid(['.#', '#.']); expect(g.path(0.5, 0.5, 1.5, 1.5)).toBeNull(); });
  it('has no route out of a sealed cell', () => { const rows = Array.from({ length: 15 }, (_, r) => Array.from({ length: 15 }, (_, c) => (Math.max(Math.abs(r - 7), Math.abs(c - 7)) === 1 ? '#' : '.')).join('')); expect(grid(rows).path(7.5, 7.5, 0.5, 0.5)).toBeNull(); });
  // path() deliberately returns the closest approach when the goal is cut off, so chasers crowd the wall. It must never claim to arrive.
  it('never arrives at a sealed goal', () => { const g = grid(['.........', '.........', '..#####..', '..#...#..', '..#...#..', '..#...#..', '..#####..', '.........', '.........']), p = g.path(0.5, 0.5, 4.5, 4.5); expect(ends(p, 4.5, 4.5)).toBe(false); if (p) honest(g, [0.5, 0.5], p); });
  it('reports nothing when the goal is outside the grid or buried', () => { const g = grid(Array(14).fill('...###########')); expect(g.path(0.5, 0.5, 99, 99)).toBeNull(); expect(g.path(0.5, 0.5, 12.5, 7.5)).toBeNull(); });
});
describe('interiors', () => {
  const src = readFileSync(new URL('../src/world/Interiors.ts', import.meta.url), 'utf8'), parse = (n: string) => [...src.match(new RegExp(`const ${n} = \\[([\\s\\S]*?)\\];`))![1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const find = (rows: string[], ch: string) => rows.flatMap((row, r) => [...row].flatMap((x, c) => (x === ch ? [[r, c] as [number, number]] : [])));
  const flood = (rows: string[], shut = '') => { const seen = new Set<string>(), q = find(rows, 'E'); q.forEach(p => seen.add(p.join())); while (q.length) { const [r, c] = q.pop()!; for (const [a, b] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]] as [number, number][]) { const ch = rows[a]?.[b] ?? '#'; if (ch !== '#' && !shut.includes(ch) && !seen.has(`${a},${b}`)) { seen.add(`${a},${b}`); q.push([a, b]); } } } return seen; };
  const nav = (rows: string[], shut = '') => new NavGrid(-2, -2, rows[0].length * 4, rows.length * 4, 1, (x, z) => { const ch = rows[Math.round(z / 4)]?.[Math.round(x / 4)] ?? '#'; return ch === '#' || shut.includes(ch); });
  const UNDER = parse('UNDER'), MINE = parse('MINE');
  it.each([['undercroft', UNDER], ['mine', MINE]] as [string, string[]][])('%s: every floor cell is reachable from the entrance', (_n, rows) => {
    expect(new Set(rows.map(r => r.length)).size).toBe(1); expect(find(rows, 'E')).toHaveLength(1); expect(find(rows, '0')).toHaveLength(1); const seen = flood(rows); expect(rows.flatMap((row, r) => [...row].flatMap((ch, c) => (ch !== '#' && !seen.has(`${r},${c}`) ? [`${ch} at ${r},${c}`] : [])))).toEqual([]);
    const [er, ec] = find(rows, 'E')[0], [br, bc] = find(rows, '0')[0]; expect(ends(nav(rows).path(ec * 4, er * 4, bc * 4, br * 4, 1e5), bc * 4, br * 4)).toBe(true);
  });
  it('the inner gate seals off the boss, but not the key to it', () => {
    const shut = flood(UNDER, 'GX'), [br, bc] = find(UNDER, '0')[0], [kr, kc] = find(UNDER, 'w')[0], [er, ec] = find(UNDER, 'E')[0]; expect(shut.has(`${br},${bc}`)).toBe(false); expect(shut.has(`${kr},${kc}`)).toBe(true); expect(find(UNDER, 's').every(p => !shut.has(p.join()))).toBe(true);
    expect(ends(nav(UNDER, 'G').path(ec * 4, er * 4, bc * 4, br * 4, 1e5), bc * 4, br * 4)).toBe(false);
  });
  it('the cracked wall hides the secret room and is the only way in', () => { const shut = flood(UNDER, 'X'), [r, c] = find(UNDER, 'p')[0]; expect(shut.has(`${r},${c}`)).toBe(false); });
});
