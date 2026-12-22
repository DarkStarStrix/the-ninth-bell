import * as THREE from 'three';
export interface Lamp { x: number; y: number; z: number; color: number; power: number; range: number }
export interface Baked { g: THREE.BufferGeometry; mat: THREE.Material; x: number; y: number; z: number; /** Stays its own mesh because the game moves or hides it. */ keep?: boolean }
/** Strength of baked light relative to a pooled light's power. */
export const BAKE = 0.085;
/** Adds light computed per vertex on top of the few pooled lights, so rooms stay readable from a distance and on low quality. */
export const withBake = <M extends THREE.Material>(m: M, key: string) => {
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev(s, r); s.vertexShader = 'attribute vec3 bake; varying vec3 vBake;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBake=bake;');
    s.fragmentShader = 'varying vec3 vBake;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*vBake;');
  };
  m.customProgramCacheKey = () => 'bake-' + key; return m;
};
/** Works in slices, so it can be spread over frames. Lights every queued piece from every lamp in reach. `open` tells air from rock and is asked often, so it must be cheap. */
export function* bake(queue: Baked[], lamps: Lamp[], open: (x: number, z: number) => boolean, k = BAKE): Generator<void, void> {
  const src = lamps.map(l => { const c = new THREE.Color(l.color).lerp(new THREE.Color(1, 1, 1), 0.14).multiplyScalar(l.power * k); return { x: l.x, y: l.y, z: l.z, R: l.range * 1.25, r: c.r, g: c.g, b: c.b }; });
  const clear = (x: number, z: number, lx: number, lz: number) => { const dx = lx - x, dz = lz - z, m = Math.ceil(Math.sqrt(dx * dx + dz * dz) / 1.2); for (let i = 1; i < m; i++) if (!open(x + (dx * i) / m, z + (dz * i) / m)) return false; return true; };
  for (const q of queue) {
    const p = q.g.attributes.position.array, nn = q.g.attributes.normal.array, n = q.g.attributes.position.count, a = new Float32Array(n * 3); q.g.computeBoundingSphere(); const bs = q.g.boundingSphere!, near = src.filter(l => Math.hypot(l.x - q.x - bs.center.x, l.y - q.y - bs.center.y, l.z - q.z - bs.center.z) < l.R + bs.radius);
    for (let i = 0; i < n * 3; i += 3) {
      if (i % 1500 === 0) yield;
      const nx = nn[i], ny = nn[i + 1], nz = nn[i + 2], x = q.x + p[i], y = q.y + p[i + 1], z = q.z + p[i + 2];
      for (const l of near) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.R * l.R) continue; const d = Math.sqrt(d2) || 1, w = 1 - d2 / (l.R * l.R), e = ((w * w) / (1 + d2 / 7)) * (0.35 + 0.65 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d)) * (clear(x + nx * 0.5, z + nz * 0.5, l.x, l.z) ? 1 : 0.12); a[i] += l.r * e; a[i + 1] += l.g * e; a[i + 2] += l.b * e; }
    }
    q.g.setAttribute('bake', new THREE.BufferAttribute(a, 3));
  }
}
