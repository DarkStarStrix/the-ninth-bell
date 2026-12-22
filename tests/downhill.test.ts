import { expect, test, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Ctx } from '../src/core/Ctx';
import { WORLD_SEED } from '../src/core/GameState';
import { Physics } from '../src/physics/Physics';
import { CameraController } from '../src/rendering/CameraController';
import { WorldGen } from '../src/world/WorldGen';

test('an old save downhill of the overlook keeps the hero and lens above the bank', () => {
  vi.stubGlobal('innerWidth', 840);
  vi.stubGlobal('innerHeight', 540);
  try {
    const land = new WorldGen(WORLD_SEED), phys = new Physics();
    phys.groundAt = (x, z) => land.height(x, z);
    const player = { model: { root: { visible: true } }, aiming: false };
    const c = { player, combat: { lock: null }, phys, world: { zone: 'vale', waterAt: () => -10 }, settings: { fov: 58 }, enemies: [] } as unknown as Ctx;
    const camera = new CameraController();
    const at = (i: number, yaw: number) => {
      const x = -60.5 + Math.sin(yaw) * i, z = 206.5 + Math.cos(yaw) * i;
      const y = land.height(x, z);
      camera.snap(x, y, z, yaw);
      camera.update(1 / 60, c, new Vector3(x, y, z));
      const lens = camera.cam.position;
      expect(camera.yaw).toBe(yaw);
      expect(camera.pitch).toBe(.12);
      expect(lens.y - land.height(lens.x, lens.z)).toBeGreaterThan(.2);
      return lens.distanceTo(new Vector3(x, y + 1.55, z));
    };
    // The old straight walk pitched over the edge between metres 23 and 30.
    for (const heading of [2.5, 2.7]) for (let i = 18; i <= 31; i += .5) {
      expect(at(i, heading), 'at ' + i + ' m on ' + heading).toBeGreaterThan(1.8);
      expect(player.model.root.visible).toBe(true);
    }
    // Level ground returns to the original angle and distance.
    expect(at(0, 2.5)).toBeCloseTo(4.62, 1);
    expect(camera.cam.position.y - land.height(-60.5, 206.5)).toBeCloseTo(1.55 + 4.6 * Math.sin(.12), 5);
  } finally {
    vi.unstubAllGlobals();
  }
}, 20000);
