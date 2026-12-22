import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type CharKey = 'knight' | 'barbarian' | 'mage' | 'rogue' | 'hooded' | 'sk_warrior' | 'sk_mage' | 'sk_minion';
export interface Prop { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; box: THREE.Box3; src: string; node: THREE.Object3D }
const CHARS: CharKey[] = ['knight', 'barbarian', 'mage', 'rogue', 'hooded', 'sk_warrior', 'sk_mage', 'sk_minion'];
/** Loads and caches every GLB. Props are flattened to one geometry each so they can be batched. */
export class AssetManager {
  readonly chars = {} as Record<CharKey, THREE.Group>; clips = new Map<string, THREE.AnimationClip>(); readonly props = new Map<string, Prop>(); fox!: { scene: THREE.Group; clips: THREE.AnimationClip[] };
  async load(onProgress: (f: number) => void) {
    const L = new GLTFLoader(), base = `${import.meta.env.BASE_URL}assets/`; let done = 0; const files = [...CHARS, 'anims', 'dungeon', 'graveyard', 'weapons', 'fox'];
    await Promise.all(files.map(async f => {
      const g = await L.loadAsync(`${base}${f}.glb`); onProgress(++done / files.length);
      g.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m) { m.metalness = Math.min(m.metalness, 0.25); m.roughness = 0.82; if (m.map) m.map.anisotropy = 4; } });
      if (f === 'anims') for (const c of g.animations) this.clips.set(c.name, c);
      else if (f === 'fox') this.fox = { scene: g.scene as THREE.Group, clips: g.animations };
      else if (CHARS.includes(f as CharKey)) this.chars[f as CharKey] = g.scene as THREE.Group;
      else { g.scene.updateMatrixWorld(true); for (const n of g.scene.children) { const gs: THREE.BufferGeometry[] = []; let mat: THREE.MeshStandardMaterial | null = null; n.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { const q = m.geometry.clone().applyMatrix4(m.matrixWorld); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); gs.push(q.index ? q.toNonIndexed() : q); mat = m.material as THREE.MeshStandardMaterial; } }); if (!mat) continue; const geo = gs.length > 1 ? mergeGeometries(gs)! : gs[0]; geo.computeBoundingBox(); this.props.set(n.name, { geo, mat, box: geo.boundingBox!, src: f, node: n }); } }
    }));
  }
  prop(name: string) { const p = this.props.get(name); if (!p) throw new Error(`Missing prop ${name}`); return p; }
  /** Full node hierarchy, for props with moving parts such as chest lids. */
  clone(name: string) { const n = this.prop(name).node.clone(true); n.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; }); return n; }
  mesh(name: string) { const p = this.prop(name), m = new THREE.Mesh(p.geo, p.mat); m.castShadow = m.receiveShadow = true; return m; }
}
