import * as THREE from 'three';
import { AssetManager } from './core/AssetManager';
import { CharacterModel, type BodySpec } from './animation/CharacterModel';
import { Animator, cadence, type PlayOpt } from './animation/Animator';
import { Trail } from './rendering/Trail';
import { clipAt } from './combat/swings';
import * as dragon from './data/dragon';
import { CLIPS } from './data/blades';
import { ENEMIES } from './data/enemies';
import { forgeBlades, wearBlades } from './rendering/Blades';
/** Development page for looking at characters, blades and clips without playing: rig.html. Each row of a sheet is one character seen at several times. */
interface Row { spec?: BodySpec; scale?: number; setup?: (m: CharacterModel, a: Animator, trail: Trail) => ((t: number) => void) | void; clip?: string; opt?: PlayOpt; loco?: Record<string, number>; cad?: number; times: number[]; cam: string | string[]; zoom?: number; /** Seconds between which the blade leaves a trail. */ live?: [number, number] | ((t: number) => boolean); y?: number; /** Where the body is over time, x, z and yaw; the camera goes with it. */ path?: (t: number) => [number, number, number] }
const CAMS: Record<string, [number, number, number]> = { front: [0, 0.25, 1], left: [1, 0.25, 0], right: [-1, 0.25, 0], back: [0, 0.25, -1], q: [-0.8, 0.45, 0.8], qb: [-0.8, 0.45, -0.8], q2: [0.8, 0.45, 0.8], qb2: [0.8, 0.45, -0.8], top: [0, 1, 0.01] };
(async () => {
  const a = new AssetManager(); await a.load(() => {}); forgeBlades(a);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8b93a0); scene.add(new THREE.HemisphereLight(0xffffff, 0x70685c, 2.2)); const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(-3, 6, 4); scene.add(sun, new THREE.GridHelper(8, 16, 0x555c66, 0x777f8a));
  const R = new THREE.WebGLRenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true }); R.autoClear = false;
  const sheet = (rows: Row[], cell = 220) => {
    const cols = Math.max(...rows.map(r => r.times.length)); R.setSize(cols * cell, rows.length * cell); R.setScissorTest(true); const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50); cam.layers.enable(1);
    rows.forEach((r, j) => {
      const m = new CharacterModel(a, r.spec ?? { body: 'rogue', head: 'rogue', hat: null, cape: null }, r.scale ?? 0.96), an = new Animator(m.root, a.clips); scene.add(m.root); m.alive(); const at = (t: number) => { const p = r.path?.(t); if (p) { m.root.position.set(p[0], 0, p[1]); m.root.rotation.y = p[2]; } }; at(0); const trail = new Trail(), A = new THREE.Vector3(), B = new THREE.Vector3(); scene.add(trail.mesh); const tick = r.setup?.(m, an, trail); if (r.loco) { an.loco(r.loco, r.cad ?? 1, Object.keys(r.loco)[0]); for (let i = 0; i < 90; i++) { tick?.(-1); an.update(1 / 60); m.post(1 / 60, null); } } if (r.clip) an.play(r.clip, r.opt); let t = 0;
      r.times.forEach((T, i) => { if (!t && !T) { tick?.(0); an.update(0.0001); m.post(0, null); } while (t < T - 1e-6) { const d = Math.min(1 / 60, T - t); t += d; tick?.(t); at(t); an.update(d); m.post(d, null); if (r.live && (typeof r.live === 'function' ? r.live(t) : t > r.live[0] && t < r.live[1]) && m.blade(A, B)) trail.push(A, B); trail.update(d); } const c = CAMS[typeof r.cam === 'string' ? r.cam : r.cam[i]], h = r.y ?? 0.95; cam.position.set(c[0], c[1], c[2]).normalize().multiplyScalar(6.4 / (r.zoom ?? 1)); const o = m.root.position; cam.position.add(new THREE.Vector3(r.path ? o.x : 0, h, r.path ? o.z : 0)); cam.lookAt(r.path ? o.x : 0, h, r.path ? o.z : 0); R.setViewport(i * cell, (rows.length - 1 - j) * cell, cell, cell); R.setScissor(i * cell, (rows.length - 1 - j) * cell, cell - 2, cell - 2); R.clear(); R.render(scene, cam); }); m.root.removeFromParent(); trail.mesh.removeFromParent(); });
  };
  Object.assign(window, { THREE, assets: a, CharacterModel, Animator, cadence, wearBlades, clipAt, CLIPS, dragon, ENEMIES, sheet, ready: true });
})();
