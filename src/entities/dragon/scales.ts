import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';

export interface Hide { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; emissiveMap: THREE.Texture }
/** Turns a height field into the maps a hide needs. `pix` gives height, tone, roughness and how much the seam glows. */
function bake(size: number, strength: number, pix: (u: number, v: number) => [number, number, number, number]): Hide {
  const h = new Float32Array(size * size), col = new Uint8Array(size * size * 4), nor = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4), glow = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x, [a, tone, r, g] = pix(x / size, y / size); h[i] = a; const t = clamp(tone) * 255; col.set([t, t, t, 255], i * 4); rough.set([255, clamp(r) * 255, clamp(1 - g * 0.8) * 255, 255], i * 4); const e = clamp(g) * 255; glow.set([e, e, e, 255], i * 4); }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1); nor.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4); }
  const tex = (d: Uint8Array, srgb = false) => { const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 6; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: tex(col, true), normalMap: tex(nor), roughnessMap: tex(rough), emissiveMap: tex(glow, true) };
}
/** Overlapping scales, eight across and eight along, lying back towards the tail (falling v). */
export const scaleHide = () => {
  const K = 8, rnd = mulberry32(9), tone = Array.from({ length: K * K }, () => rnd()), wrap = (n: number) => ((n % K) + K) % K;
  return bake(512, 26, (u, v) => {
    let best = -1, edge = 1, id = 0; const X = u * K, Y = v * K;
    for (let r = Math.floor(Y) - 1; r <= Math.floor(Y) + 2; r++) { const off = wrap(r) % 2 ? 0.5 : 0; for (let c = Math.floor(X - off) - 1; c <= Math.floor(X - off) + 1; c++) {
      // `t` runs from the root of a scale to its tip.
      const dx = X - (c + 0.5 + off), t = (r + 0.7 - Y) / 1.75; if (t < 0 || t > 1) continue; const w = 0.56 * Math.sqrt(1 - clamp((t - 0.35) / 0.65) ** 2.4), d = Math.abs(dx) / (w || 1e-3); if (d > 1) continue;
      const lift = 0.25 + t * 0.6 - d * d * 0.16; if (lift > best) { best = lift; edge = Math.min(1 - d, (1 - t) * 1.6); id = wrap(r) * K + wrap(c); } } }
    const rim = smoothstep(0, 0.16, edge), core = smoothstep(0.1, 0.55, edge); return [best * 0.35 + rim * 0.06, 0.42 + rim * 0.34 + core * 0.14 + tone[id] * 0.1, 0.5 - core * 0.2 + tone[id] * 0.1, (1 - rim) ** 1.5];
  });
};
/** Broad plates across the belly, one to the tile. */
export const bellyHide = () => bake(128, 9, (u, t) => { const lip = smoothstep(0, 0.12, t) * (1 - smoothstep(0.93, 1, t)); return [t * 0.55 * lip + Math.sin(u * 37.7) * 0.012, 0.55 + lip * 0.4 - t * 0.08, 0.62 - lip * 0.16, (1 - lip) * 0.8]; });
/** What the gold reflects: a bright upper sky, a warm horizon and dark stone below. No scene is rendered for it. */
export const goldSky = () => {
  const W = 128, H = 64, d = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const el = (y / (H - 1)) * 2 - 1, a = (x / W) * 6.283, up = smoothstep(-0.05, 0.9, el), hz = Math.exp(-((el - 0.06) ** 2) * 26), lamp = Math.exp(-((el - 0.55) ** 2) * 30) * (Math.max(0, Math.cos(a - 0.8)) ** 14 + 0.6 * Math.max(0, Math.cos(a - 3.6)) ** 10), low = el < 0 ? 0.28 + 0.12 * el : 0; d.set([low * 1.1 + up * 0.55 + hz * 1.5 + lamp * 7, low * 0.8 + up * 0.62 + hz + lamp * 6.2, low * 0.6 + up * 0.85 + hz * 0.62 + lamp * 4.6, 1], (y * W + x) * 4); }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
};
/** Slit pupil in a burning iris. */
export const eyeTexture = () => {
  const S = 128, d = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x / S - 0.5) * 8, v = (y / S - 0.5) * 4, r = Math.hypot(u, v), slit = smoothstep(0.1, 0.22, Math.abs(u) + v * v * 0.09), ray = 0.8 + 0.2 * Math.sin(Math.atan2(v, u) * 22), iris = (1 - smoothstep(1.35, 1.6, r)) * slit, hot = Math.exp(-r * 0.9); d.set([clamp(iris * ray + 0.05) * 255, clamp(iris * ray * (0.35 + hot * 0.65)) * 255, clamp(iris * hot * 0.35) * 255, 255], (y * S + x) * 4); }
  const t = new THREE.DataTexture(d, S, S); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
};
