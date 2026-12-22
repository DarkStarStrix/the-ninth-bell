import { HALF } from '../data/locations';
import type { WorldGen } from './WorldGen';

export interface FogPaper { blank: Uint32Array; ink: Uint32Array; rag: Float32Array }
interface FileRef { url: string; integrity: string }
declare const __PREPARED_VALE__: FileRef | undefined;

// The build and the browser share this layout. The marker also rejects a
// reader with a different native byte order. The road spline keeps doubles.
const MAGIC = 0x56414c45, VERSION = 1, N = 2 * HALF + 1, CELLS = N * N;
const HEADER = 24;
const sizeOf = (roads: number) => HEADER + roads * 32 + CELLS * 40;
function views(bytes: ArrayBuffer, roads: number) {
  const start = HEADER + roads * 32;
  return {
    roads: new Float64Array(bytes, HEADER, roads * 4),
    heights: new Float32Array(bytes, start, CELLS),
    splat: new Uint8Array(bytes, start + 4 * CELLS, 4 * CELLS),
    distances: new Float32Array(bytes, start + 8 * CELLS, CELLS),
    pixels: new Uint8ClampedArray(bytes, start + 12 * CELLS, 16 * CELLS),
    paper: {
      blank: new Uint32Array(bytes, start + 28 * CELLS, CELLS),
      ink: new Uint32Array(bytes, start + 32 * CELLS, CELLS),
      rag: new Float32Array(bytes, start + 36 * CELLS, CELLS),
    },
  };
}

// Only the CPU build calls this. No player state, visibility or explored cells.
export function packVale(gen: WorldGen, pixels: Uint8ClampedArray, paper: FogPaper) {
  if (gen.n !== N || pixels.length !== 16 * CELLS ||
      [paper.blank, paper.ink, paper.rag].some(a => a.length !== CELLS)) throw Error('Wrong map dimensions');
  const count = gen.roadPts.length, bytes = new ArrayBuffer(sizeOf(count));
  new Uint32Array(bytes, 0, 6).set([MAGIC, VERSION, gen.seed, N, count, bytes.byteLength]);
  const v = views(bytes, count);
  gen.roadPts.forEach(({x,z,y,w}, i) => v.roads.set([x,z,y,w], 4 * i));
  v.heights.set(gen.h); v.splat.set(gen.splat);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
    v.distances[j * N + i] = gen.roadDistance(i - HALF, j - HALF);
  v.pixels.set(pixels);
  v.paper.blank.set(paper.blank); v.paper.ink.set(paper.ink); v.paper.rag.set(paper.rag);
  return bytes;
}

export function readVale(bytes: ArrayBuffer, seed: number) {
  if (bytes.byteLength < HEADER) throw Error('Truncated Vale');
  const [magic, version, world, n, count, length] = new Uint32Array(bytes, 0, 6);
  if (magic !== MAGIC || version !== VERSION || world !== seed || n !== N ||
      !count || length !== bytes.byteLength || length !== sizeOf(count)) throw Error('Incompatible Vale');
  return { seed, ...views(bytes, count) };
}
export type PreparedVale = ReturnType<typeof readVale>;

export async function loadVale(seed: number, file: FileRef | undefined =
  typeof __PREPARED_VALE__ === 'undefined' ? undefined : __PREPARED_VALE__) {
  if (!file) return;
  try {
    // This is a content-addressed, loopback asset. A missing or mismatched
    // release must never change collision data or block normal generation.
    const r = await fetch(file.url, { integrity: file.integrity, signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw Error('Vale HTTP ' + r.status);
    return readVale(await r.arrayBuffer(), seed);
  } catch (err) {
    console.warn('Preparing the Vale in this browser instead', err);
  }
}
