import { expect, it } from 'vitest';
import { SPAWNS, ENEMIES } from '../src/data/enemies';

const chapel = SPAWNS.find(s => s.id === 'chapel')!;
it('keeps chapel kill keys attached to the same enemies', () => {
  expect(chapel.members).toEqual(['drowned', 'drowned', 'skeleton']);
  expect(chapel.posts?.map(p => p.asleep)).toEqual([true, true, false]);
});
it('lets a burst centered on the sleepers spare the guard, but a lined-up burst catch all three', () => {
  const hits = (z: number) => chapel.posts!.map((p, i) =>
    Math.hypot(p.x - chapel.x, p.z - z) <= 6 + ENEMIES[chapel.members[i]].radius);
  expect(hits(15.5)).toEqual([true, true, false]);
  expect(hits(11.5)).toEqual([true, true, true]);
});
