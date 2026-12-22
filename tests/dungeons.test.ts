import { describe, expect, it } from 'vitest';
import { dungeon, dungeonOfBell } from '../src/world/dungeons';
import { AssetManager } from '../src/core/AssetManager';
import { ARENA } from '../src/data/kinryu';
import { Physics } from '../src/physics/Physics';
import { Builder } from '../src/world/Builder';
import { buildBelfry } from '../src/world/dungeons/belfry';
import { Field } from '../src/world/dungeons/Field';
import { BELL, CHESTS, CHIMES, DOORS, FOES, REWARD, ROOTVAULT, WORDS } from '../src/world/dungeons/rootvault.plan';
import { ENEMIES } from '../src/data/enemies';
import { CHESTS as LOOT } from '../src/data/loot';
import { LORE } from '../src/data/dialogue';

const f = new Field(ROOTVAULT), RAD = Math.PI / 180, G = 0.5, key = (i: number, j: number) => i + ',' + j;
/** Everywhere one can walk from the way in while these doors are shut. */
function walk(shut: string[]) {
  const D = DOORS.filter(d => shut.includes(d.id)).map(d => ({ x: d.at[0], z: d.at[1], c: Math.cos(d.ry * RAD), s: Math.sin(d.ry * RAD), w: d.w / 2 + 0.6 })), seen = new Set<string>(), q: [number, number][] = [[0, 126]];
  while (q.length) { const [i, j] = q.pop()!, k = key(i, j), x = i * G, z = j * G; if (seen.has(k) || f.blocked(x, z, 0.5) || D.some(d => { const dx = x - d.x, dz = z - d.z; return Math.abs(dx * d.c - dz * d.s) < d.w && Math.abs(dx * d.s + dz * d.c) < 0.6; })) continue; seen.add(k); q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
  return { size: seen.size, near: ([x, z]: readonly [number, number], r: number) => [...seen].some(k => { const [i, j] = k.split(',').map(Number); return Math.hypot(i * G - x, j * G - z) < r; }) };
}
const chimeFor = (n: number, w: ReturnType<typeof walk>) => CHIMES.some(c => c.n === n && w.near(c.at, 1.8));

it('registers both story encounters without developer flags', () => {
  expect(dungeonOfBell('b_rootvault')?.id).toBe('rootvault');
  expect(dungeon('belfry')?.from).toBe('undercroft');
  expect(dungeonOfBell('b_belfry')?.id).toBe('belfry');
});

it('can walk and run from the Belfry landing into Kinryū’s wake range', async () => {
  const phys = await Physics.create(), assets = new AssetManager();
  try {
    const b = new Builder(assets, phys, () => ARENA.y);
    const arena = buildBelfry({ def: dungeon('belfry')!, b, phys, assets });
    const ninth = b.things.filter(t => t.kind === 'ninth');
    expect(ninth).toHaveLength(1);
    expect(ninth[0]).toMatchObject({ id: 'ninth_belfry', x: ARENA.x, z: ARENA.z });
    expect(Math.abs(ninth[0].y - ARENA.y)).toBeLessThan(2);
    phys.groundAt = arena.floor!;
    const player = phys.body(0.38, 1.8);
    for (const speed of [4, 7]) {
      player.teleport(arena.entry[0], ARENA.y, arena.entry[1]);
      for (let frame = 0; frame < 180; frame++) {
        phys.step();
        player.move(0, -21 / 3600, -speed / 60);
      }
      expect(player.pos.y).toBeCloseTo(ARENA.y);
      expect(Math.hypot(player.pos.x - ARENA.x, player.pos.z - ARENA.z)).toBeLessThan(12.5);
    }
    player.dispose();
  } finally {
    phys.world.free();
  }
});

describe('the Rootvault', () => {
  const open = walk([]), all = DOORS.map(d => d.id);
  it('can be walked from end to end once every door is open', () => { for (const s of ROOTVAULT.floors) if (s.k === 'disc') expect(open.near([s.x, s.z], 1.5), `${s.x},${s.z}`).toBe(true); });
  it('puts everything where it can be reached and nothing in the rock', () => {
    for (const e of FOES) { expect(ENEMIES[e.type], e.type).toBeDefined(); expect(f.edge(...e.at), `${e.type} at ${e.at}`).toBeLessThan(-ENEMIES[e.type].radius - 0.3); expect(open.near(e.at, 1), `${e.type} at ${e.at}`).toBe(true); }
    for (const c of CHESTS) { expect(LOOT[c.id], c.id).toBeDefined(); expect(open.near(c.at, 1.7), c.id).toBe(true); } for (const w of WORDS) { expect(LORE[w.id], w.id).toBeDefined(); expect(open.near(w.at, 1.9), w.id).toBe(true); } for (const c of CHIMES) expect(open.near(c.at, 1.6), `chime at ${c.at}`).toBe(true); expect(open.near(BELL, 2.6)).toBe(true); expect(open.near(REWARD, 1.7)).toBe(true);
  });
  it('is opened in order, and every door can hear its note from the side the player comes from', () => {
    let shut = [...all]; const order: [string, readonly [number, number]][] = [['rv_d1', [-18, 6]], ['rv_d2', [-42, -20]], ['rv_d4', [30, -42]], ['rv_d5', [14, -14]]];
    for (const [id, beyond] of order) { const w = walk(shut), d = DOORS.find(q => q.id === id)!; expect(w.near(beyond, 2), `${id} is a door`).toBe(false); expect(w.near(d.at, 3), `${id} in reach`).toBe(true); for (const n of d.need) expect(chimeFor(n, w), `note ${n} for ${id}`).toBe(true); shut = shut.filter(s => s !== id); expect(walk(shut).near(beyond, 2), `beyond ${id}`).toBe(true); }
    const w = walk(shut); expect(w.near([49, -5], 2)).toBe(true); expect(w.near(REWARD, 3), 'the reward waits for its keeper').toBe(false); expect(chimeFor(3, w), 'the quiet chime').toBe(true); expect(w.near([-49, 29], 2), 'the cell').toBe(false);
  });
  it('never asks for more than three at once', () => { const by = new Map<string, number>(); for (const e of FOES) by.set(e.group, (by.get(e.group) ?? 0) + 1); expect(Math.max(...by.values())).toBeLessThanOrEqual(3); });
  it('leaves the last hall room for something large', () => { for (let a = 0; a < 360; a += 15) expect(f.edge(49 + Math.sin(a * RAD) * 14, -5 + Math.cos(a * RAD) * 14)).toBeLessThan(-1); expect(f.roof(49, -5) - f.level(49, -5)).toBeGreaterThan(12); });
});
