import * as THREE from 'three';
import { MeshKit } from '../world/MeshKit';
import type { AssetManager } from '../core/AssetManager';
import type { WeaponId } from '../data/dragon';
import { forgeClips } from '../animation/Animator';
import type { CharacterModel } from '../animation/CharacterModel';

interface Shape { len: number; width: number; thick: number; curve: number; grip: number; steel: number; edge: number; wrap: number; fit: number; saya: number }
const SHAPES: Record<WeaponId, Shape> = {
  katana: { len: 1.42, width: 0.105, thick: 0.042, curve: 0.16, grip: 0.46, steel: 0x97a2ad, edge: 0xf4f7fa, wrap: 0x7c1f22, fit: 0xd9a441, saya: 0x5a1418 },
  odachi: { len: 2.1, width: 0.15, thick: 0.055, curve: 0.27, grip: 0.72, steel: 0x7f8b99, edge: 0xe8eef4, wrap: 0x26324a, fit: 0x8d99a6, saya: 0x1b2436 },
  wakizashi: { len: 0.92, width: 0.1, thick: 0.04, curve: 0.085, grip: 0.3, steel: 0xa5342e, edge: 0xffc9bd, wrap: 0x1c181c, fit: 0xb98245, saya: 0x2a1416 },
  tanto: { len: 0.6, width: 0.095, thick: 0.04, curve: 0.02, grip: 0.25, steel: 0x2f333b, edge: 0xc3cad4, wrap: 0x3a2c22, fit: 0x5d6068, saya: 0x15161a },
};
/** Curved single-edged blade: the edge faces -x and the tip leans back toward the spine, matching how the other props are held. */
function hilt(k: MeshKit, s: Shape) {
  k.cyl(0, -s.grip, 0, 0.042, 0.038, s.grip, 7, s.wrap, { vary: 0.12 }); for (let i = 0; i < Math.round(s.grip * 14); i++) k.box(0, -s.grip + 0.03 + i / 14, 0, 0.09, 0.016, 0.09, 0xe6d9bd, { ry: i % 2 ? 0.5 : -0.5, vary: 0.05 }); k.cyl(0, -s.grip - 0.035, 0, 0.05, 0.046, 0.045, 7, s.fit); k.cyl(0, 0, 0, 0.12, 0.12, 0.028, 10, s.fit, { vary: 0.1 }); k.box(0.005, 0.028, 0, s.width * 1.1, 0.05, s.thick * 1.5, s.fit);
}
function blade(k: MeshKit, s: Shape, grow = 0, colors = true) {
  const N = 12, at = (i: number) => { const t = i / N, y = 0.05 + t * s.len, x = s.curve * t * t, w = (t > 0.9 ? s.width * (1 - (t - 0.9) * 7.5) : s.width * (1.06 - 0.16 * t)) + grow, th = (t > 0.9 ? s.thick * (1 - (t - 0.9) * 8) : s.thick) + grow; return { y, e: x - w / 2, m: x - w * 0.12, b: x + w / 2, th: th / 2 }; };
  const edge = colors ? s.edge : 0xffffff, steel = colors ? s.steel : 0xffffff; for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); for (const q of [1, -1]) { const A = [a.e, a.y, 0], B = [b.e, b.y, 0], C = [b.m, b.y, b.th * q], D = [a.m, a.y, a.th * q], E = [b.b, b.y, b.th * 0.7 * q], F = [a.b, a.y, a.th * 0.7 * q]; if (q > 0) { k.quad(A, D, C, B, edge, 0.02); k.quad(D, F, E, C, steel, 0.02); } else { k.quad(A, B, C, D, edge, 0.02); k.quad(D, C, E, F, steel, 0.02); } } k.quad([a.b, a.y, a.th * 0.7], [a.b, a.y, -a.th * 0.7], [b.b, b.y, -b.th * 0.7], [b.b, b.y, b.th * 0.7], steel, 0.04); }
}
function saya(k: MeshKit, s: Shape) {
  const N = 8, at = (i: number) => { const t = i / N; return { x: s.curve * t * t, y: 0.05 + t * (s.len + 0.04) }; }, w = s.width * 0.72, d = s.thick * 1.25;
  for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); const P = (c: { x: number; y: number }, u: number, v: number) => [c.x + u * w, c.y, v * d]; const L: [number, number][] = [[-1, 0], [-0.6, 1], [0.6, 1], [1, 0], [0.6, -1], [-0.6, -1]]; for (let j = 0; j < 6; j++) { const p = L[j], q = L[(j + 1) % 6]; k.quad(P(a, ...p), P(a, ...q), P(b, ...q), P(b, ...p), i === 0 || i === N - 1 ? s.fit : s.saya, 0.05); } } const e = at(N); k.box(e.x, e.y - 0.01, 0, w * 1.6, 0.03, d * 1.6, s.fit); k.box(at(2).x + w, at(2).y, 0, 0.05, 0.12, 0.07, s.fit);
}
/** Registers the four blades, their scabbards and a glow shell as props, and the clips that go with them. */
export function forgeBlades(assets: AssetManager) {
  forgeClips(assets.clips, assets.chars.knight); const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32, flatShading: true, side: THREE.DoubleSide }), node = new THREE.Object3D();
  const add = (name: string, f: (k: MeshKit) => void) => {
    const k = new MeshKit(41); f(k);
    const geo = k.build();
    if (/^(blade|aura)_/.test(name)) {
      // At the handoff the steel is inside the sheath. Collapse only that
      // part to the guard, leaving the hilt and the physical edge unchanged.
      const s = SHAPES[name.slice(name.indexOf('_') + 1) as WeaponId];
      const pos = geo.getAttribute('position'), hidden = pos.clone();
      for (let i = 0; i < pos.count; i++) {
        const t = (pos.getY(i) - 0.05) / s.len;
        if (t > 0) hidden.setXYZ(i, pos.getX(i) - s.curve * t * t, 0.05, pos.getZ(i));
      }
      geo.morphAttributes.position = [hidden];
      if (name.startsWith('blade_')) geo.userData.edge = [0, 0.06, s.curve, 0.05 + s.len];
    }
    geo.computeBoundingBox();
    assets.props.set(name, { geo, mat, box: geo.boundingBox!, src: 'forged', node });
  };
  for (const id of Object.keys(SHAPES) as WeaponId[]) { const s = SHAPES[id]; add('blade_' + id, k => { hilt(k, s); blade(k, s); }); add('aura_' + id, k => blade(k, s, 0.05, false)); add('saya_' + id, k => saya(k, s)); add('worn_' + id, k => { hilt(k, s); saya(k, s); }); }
}
type V3 = [number, number, number];
/** Where a sheath hangs: its mouth, the way it points and the way the edge faces, in the bone's space (x left, y up, z forward). */
interface Worn { bone: string; at: V3; dir: V3; edge: V3; scale: number }
const WORN: Record<WeaponId, Worn> = {
  katana: { bone: 'hips', at: [0.46, 0.27, 0.2], dir: [0.12, -0.3, -0.95], edge: [0, 1, 0], scale: 0.72 },
  odachi: { bone: 'chest', at: [-0.3, 0.36, -0.33], dir: [0.66, -0.75, 0], edge: [-0.75, -0.66, 0], scale: 0.54 },
  wakizashi: { bone: 'hips', at: [-0.3, 0.12, -0.4], dir: [1, 0.12, -0.02], edge: [0, 1, 0], scale: 0.66 },
  tanto: { bone: 'hips', at: [-0.42, 0.24, 0.12], dir: [-0.1, -0.7, -0.7], edge: [0, 0.7, -0.7], scale: 0.7 },
};
/** Puts a blade in the hand. The long ones ride on hip and back; the short ones show only the sheath they were drawn from, since four hilts on so small a body read as clutter. `stowed` puts the drawn one away too, for swimming. */
export function wearBlades(m: CharacterModel, weapon: WeaponId, stowed = false) {
  const first = !m.arms; m.hold('l', null); m.hold('r', 'blade_' + weapon)!.visible = !stowed; if (first && m.arms) { m.arms.ready = 0; m.arms.face(false); } const caped = !!m.spec.cape;
  for (const w of Object.keys(WORN) as WeaponId[]) { const s = WORN[w], drawn = w === weapon && !stowed, at: V3 = [...s.at]; if (caped && s.at[2] < -0.3) at[2] -= 0.09; const dir: V3 = [...s.dir], edge: V3 = [...s.edge]; if (w === 'odachi' && m.spec.hat === 'mage') { at[1] -= 0.18; dir[0] = 0.92; dir[1] = -0.4; edge[0] = -0.4; edge[1] = -0.92; } /* Clears the brim of a wide hat. */ m.wear(w, drawn ? 'saya_' + w : w === 'katana' || w === 'odachi' || w === weapon ? 'worn_' + w : null, s.bone, at, { dir, edge }, s.scale); }
}
