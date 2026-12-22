import { beforeAll, describe, expect, it, vi } from 'vitest';
import { WORLD_SEED } from '../src/core/GameState';
import { HALF } from '../src/data/locations';
import { WorldGen } from '../src/world/WorldGen';
import { packVale, readVale, loadVale } from '../src/world/PreparedVale';

describe('precomputed Vale', () => {
  let gen: WorldGen, bytes: ArrayBuffer;
  const n = HALF * 2 + 1, cells = n * n;
  beforeAll(() => {
    gen = new WorldGen(WORLD_SEED);
    const pixels = new Uint8ClampedArray(cells * 16);
    pixels[0] = 1; pixels[pixels.length - 1] = 251;
    const blank = new Uint32Array(cells).fill(0xfeed1234);
    const ink = new Uint32Array(cells).fill(0xaacc00);
    const rag = new Float32Array(cells).fill(1.25);
    bytes = packVale(gen, pixels, { blank, ink, rag });
  });
  it('retains heights, roads, splat, river, map and fog materials exactly', () => {
    const cache = readVale(bytes, WORLD_SEED);
    const restored = new WorldGen(WORLD_SEED, cache);
    expect(restored.prepared).toBe(true);
    expect(gen.prepared).toBe(false);
    expect(Buffer.from(restored.h.buffer).equals(Buffer.from(gen.h.buffer))).toBe(true);
    expect(Buffer.from(restored.splat).equals(Buffer.from(gen.splat))).toBe(true);
    expect(restored.roadPts).toEqual(gen.roadPts);
    expect(restored.river).toEqual(gen.river);
    let different = 0;
    for (let z = -HALF; z <= HALF; z++) for (let x = -HALF; x <= HALF; x++) {
      if (restored.roadDistance(x,z) !== gen.roadDistance(x,z)) different++;
    }
    expect(different).toBe(0);
    expect([cache.pixels[0], cache.pixels.at(-1)]).toEqual([1, 251]);
    expect([cache.paper.blank[7], cache.paper.ink[133], cache.paper.rag.at(-1)]).toEqual([0xfeed1234, 0xaacc00, 1.25]);
    const index = restored.splat.findIndex((v, i) => i % 4 === 3 && v > 0);
    expect(index).toBeGreaterThan(0);
    restored.clearGrass(Math.floor(index / 4) % n - HALF, Math.floor(index / 4 / n) - HALF, 1, 1, 0);
    expect(restored.splat[index]).toBe(0);
    expect(new WorldGen(WORLD_SEED, cache).splat[index]).toBe(gen.splat[index]);
  });
  it('rejects different seeds, malformed headers and incomplete data', () => {
    expect(() => readVale(bytes, WORLD_SEED + 1)).toThrow();
    expect(() => readVale(bytes.slice(0, 3), WORLD_SEED)).toThrow();
    expect(() => readVale(bytes.slice(0, -4), WORLD_SEED)).toThrow();
    for (const index of [0,1,2,3,4]) {
      const damaged = bytes.slice(0);
      new Uint32Array(damaged)[index]++;
      expect(() => readVale(damaged, WORLD_SEED)).toThrow();
    }
  });
  it('keeps the ordinary build offline and falls back visibly when unavailable', async () => {
    const request = vi.fn().mockResolvedValue(new Response('not here', {status:404}));
    const warn = vi.spyOn(console,'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', request);
    try {
      expect(await loadVale(WORLD_SEED)).toBeUndefined();
      expect(request).not.toHaveBeenCalled();
      const file = {url:'./assets/vale.bin', integrity:'sha256-test'};
      expect(await loadVale(WORLD_SEED, file)).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(file.url, expect.objectContaining({integrity:file.integrity}));
      request.mockRejectedValueOnce(new TypeError('integrity mismatch'));
      expect(await loadVale(WORLD_SEED, file)).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(2);
    } finally { warn.mockRestore(); vi.unstubAllGlobals(); }
  });
});
