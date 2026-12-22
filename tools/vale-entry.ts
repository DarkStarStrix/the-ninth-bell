import { WORLD_SEED } from '../src/core/GameState';
import { drawMap, paperForFog } from '../src/ui/MapImage';
import { WorldGen } from '../src/world/WorldGen';
import { packVale } from '../src/world/PreparedVale';

// Run only in the CPU builder's isolated browser. Reuse the game's Canvas
// implementation and its generator with no saves, graphics engine or audio.
export default async function bake() {
  const start = performance.now(), gen = new WorldGen(WORLD_SEED), land = performance.now();
  const cv = drawMap(gen);
  const pixels = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  const map = performance.now();
  const bytes = packVale(gen, pixels, paperForFog());
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes]));
  });
  return { data, terrainMs: Math.round(land - start), mapMs: Math.round(map - land) };
}
