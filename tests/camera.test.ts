import { expect, test } from 'vitest';
import { Physics } from '../src/physics/Physics';
import { lockOrbit, lockRoom } from '../src/rendering/CameraController';
/** Bearings on screen, in degrees, of the player and a foe straight ahead of them, seen from the lock-on camera (0.7 m to the right, 4.6 m back). */
const seen = (d: number, o: number) => { const deg = 180 / Math.PI, side = 0.7, back = 4.6; return { player: Math.atan2(-side, back) * deg, foe: Math.atan2(-side + d * Math.sin(o), back + d * Math.cos(o)) * deg }; };
test('a locked foe within reach is seen beside the player, not behind the head', () => {
  for (const d of [1.4, 1.7, 2.2, 3]) { const now = seen(d, lockOrbit(d)), before = seen(d, 0); expect(now.foe - now.player, `${d} m`).toBeGreaterThan(7); expect(now.foe - now.player).toBeGreaterThan(before.foe - before.player + 4); expect(Math.abs(now.foe)).toBeLessThan(10); }
});
test('the view stays straight for a distant foe and never jumps on the way in', () => { expect(lockOrbit(6)).toBe(0); for (let d = 0.5; d < 7; d += 0.1) expect(Math.abs(lockOrbit(d) - lockOrbit(d + 0.1))).toBeLessThan(0.03); });
test('the view swings only where there is room behind', () => { expect(lockRoom(1)).toBe(1); expect(lockRoom(0.5)).toBe(0); expect(lockRoom(0.7)).toBeGreaterThan(0.3); });

test('door trim stops the lens and leaves footsteps and sight lines alone', async () => {
  const phys = await Physics.create();
  try {
    phys.box(0, 2, -5, 3, 2, 0.5);
    phys.cameraBox(0, 2, -4.05, 3, 2, 0.45);
    const hero = phys.body(0.38, 1.8);
    hero.teleport(0, 0, -1);
    phys.step();
    expect(phys.sweep(0, 1.5, 0, 0, 0, -1, 0.22, 8)).toBeCloseTo(3.38, 2);
    expect(phys.ray(0, 1.5, 0, 0, 0, -1, 8)).toBeCloseTo(4.5, 2);
    expect(phys.los(0, 1.5, 0, 0, 1.5, -4)).toBe(true);
    expect(phys.los(0, 1.5, 0, 0, 1.5, -6)).toBe(false);
    // The ordinary wall must still stop both the body and an offset lens.
    hero.move(0, 0, -5);
    expect(hero.pos.z).toBeCloseTo(-4.09, 1);
    phys.box(5, 2, -5, 1, 2, 0.5);
    phys.step();
    expect(phys.sweep(5, 1.5, 0, 0, 0, -1, 0.22, 8)).toBeCloseTo(4.28, 2);
    hero.dispose();
  } finally {
    phys.world.free();
  }
});
