import * as THREE from 'three';
import { MeshKit, kitMaterial } from './MeshKit';
import { bellGeo } from './Buildings';
import { Noise } from '../core/math';
import { oreNode, voice } from './Places';
import { bake, withBake, type Baked } from './dungeons/Bake';
import type { Built, Flags, Logic, Parts } from './dungeons/types';
import { BUILT } from '../data/voices';

const T = 4;
/** Legend: '.' floor, letters floor with content, '#' solid. Row 0 is north. */
const UNDER = [
  '######BBBBBBB######',
  '#####BBBBBBBBB#####',
  '#####BBBBBBBBB#####',
  '#####BBBB0BBBB#####',
  '#####BBBBBBBBB#####',
  '#####BBBBBBBBB#####',
  '######BBBBBBB######',
  '########...########',
  '########.s.########',
  '########...########',
  '#########G#########',
  '#.cw.###...###t.c.#',
  '#k..k.d.....X.....#',
  '#.nk.###.d.###tpt.#',
  '#########.#########',
  '######..d.d..######',
  '######.......######',
  '######d..o..d######',
  '######.......######',
  '#########.#########',
  '########...########',
  '########.E.########',
];
const MINE = [
  '###VVVVV########',
  '##VVVVVVV#######',
  '##VVV0VVV#######',
  '##VVVVVVV#######',
  '###VVVVV###w.c##',
  '#####.#####.i.##',
  '#####m.###..k.##',
  '#o.k##..##.#####',
  '#...k#.W...#####',
  '#oi....#########',
  '######m.########',
  '######.o########',
  '######E.########',
];

type Dir = 'n' | 's' | 'e' | 'w';
const DIRS: Record<Dir, readonly [number, number, number]> = { n: [-1, 0, 0], s: [1, 0, Math.PI], w: [0, -1, Math.PI / 2], e: [0, 1, -Math.PI / 2] };
/** Single-cell passages in the undercroft; these get a low ceiling so rooms open up beyond them. */
const PASSAGES = new Set(['10,9', '12,5', '12,6', '12,7', '12,11', '12,12', '12,13', '14,9', '19,9']);
const UNDER_TORCHES: [number, number, Dir][] = [[20, 8, 'w'], [18, 7, 's'], [16, 6, 'w'], [16, 12, 'e'], [15, 8, 'n'], [15, 10, 'n'], [11, 8, 'n'], [11, 10, 'n'], [13, 10, 'e'], [12, 1, 'w'], [11, 4, 'e'], [12, 17, 'e']];
const MINE_TORCHES: [number, number, Dir][] = [[11, 6, 'w'], [9, 6, 'e'], [9, 3, 's'], [7, 2, 'n'], [8, 8, 'n'], [8, 10, 'e'], [7, 7, 'e'], [6, 5, 'w'], [6, 12, 's'], [4, 12, 'n']];
/** Timbered cells: true when the passage runs north to south. */
const MINE_PROPS: [number, number, boolean][] = [[11, 6, true], [10, 6, true], [9, 5, false], [8, 8, false], [7, 10, true], [5, 5, true]];

export const crystalMaterial = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0 });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float f=1.-abs(dot(normal,normalize(vViewPosition))); totalEmissiveRadiance+=vColor.rgb*(.22+.5*max(normal.y,0.)+1.3*f*f); }'); };
  m.customProgramCacheKey = () => 'crystal'; return m;
};
/** Soft-edged glowing panel facing -z, used for daylight in the exits and lit windows. */
export const glowPanel = (w: number, h: number, inner: number, outer: number) => {
  const g = new THREE.PlaneGeometry(w, h, 12, 12).toNonIndexed(), p = g.attributes.position, a = new THREE.Color(inner), b = new THREE.Color(outer), c = new THREE.Color(), col: number[] = [];
  for (let i = 0; i < p.count; i++) { const d = Math.min(1, Math.hypot(p.getX(i) / (w / 2), p.getY(i) / (h / 2))); c.copy(a).lerp(b, d * d * (3 - 2 * d)); col.push(c.r, c.g, c.b); }
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g.rotateY(Math.PI);
};

/** Moving parts of the Undercroft: the inner gate, the cracked wall and the Ninth Bell. */
/** The way up opens once the story has asked for it, or after an ending. */
export const stairShown = (f: Flags) => BUILT.has('belfry') && !!(f.idony_asked || f.ending);
const underLogic = (o: Built): Logic => ({
  restore(flags) { const free = (k: string) => { const c = o.cols[k]; if (c) o.b.phys.remove(c); o.cols[k] = null; }; if (flags.inner_gate) { o.parts.gate.position.y = 4.2; free('gate'); } if (flags.crack) { o.parts.crack.visible = false; free('crack'); } o.parts.stair.visible = stairShown(flags); },
  tick(dt: number, t: number, flags: Flags) { o.parts.stair.visible = stairShown(flags); if (flags.inner_gate) { const y = o.parts.gate.position.y; if (y < 4.2) o.parts.gate.position.y = Math.min(4.2, y + dt * 1.3); } if (!flags.ending) o.parts.ninth.rotation.z = Math.sin(t * 0.35) * 0.012; },
});
/** Builds one of the two dungeons drawn as tile maps. */
export function* buildInterior({ def, b }: Parts): Generator<void, Built> {
  const id = def.id as 'undercroft' | 'mine', ox = def.ox, oz = 0, mine = id === 'mine', rows = mine ? MINE : UNDER, out: Built = { def, id, ox, oz, b, entry: [0, 0, Math.PI], spawns: [], boss: [0, 0], parts: {}, cols: {}, area: [ox - 2, oz - 2, rows[0].length * T, rows.length * T],
    solid: (x, z) => (rows[Math.round((z - oz) / T)]?.[Math.round((x - ox) / T)] ?? '#') === '#',
    plan: c => { c.fillStyle = '#6d6274'; rows.forEach((row, r) => [...row].forEach((ch, k) => { if (ch !== '#') c.fillRect(ox + k * T - 2.05, oz + r * T - 2.05, T + 0.1, T + 0.1); })); } }; if (!mine) out.logic = underLogic(out);
  const k = new MeshKit(mine ? 600 : 500), at = (r: number, c: number) => rows[r]?.[c] ?? '#', X = (c: number) => ox + c * T, Z = (r: number) => oz + r * T, firstLight = b.lights.length;
  const isBoss = (ch: string) => ch === 'B' || ch === '0' || ch === 'V';
  // The mine's exit tunnel is drawn one cell past the map so daylight has somewhere to come from.
  const open = (r: number, c: number) => at(r, c) !== '#' || (mine && at(r - 1, c) === 'E');
  const height = (r: number, c: number) => !open(r, c) ? 0 : mine ? (isBoss(at(r, c)) ? 11 : (r > 6 && c < 5) || (r < 7 && c > 9) ? 6 : 5) : isBoss(at(r, c)) ? 16 : PASSAGES.has(`${r},${c}`) ? 4 : 8;
  let n = 0;

  // ---- Baked scenery: queued here, lit once every light source is known. ----
  const queue: Baked[] = [], litMats = new Map<THREE.Material, THREE.Material>(), kitLit = withBake(kitMaterial(), 'kit');
  const fills: { x: number; y: number; z: number; color: number; power: number; range: number }[] = [];
  const fill = (x: number, y: number, z: number, color: number, power: number, range: number) => fills.push({ x, y, z, color, power, range });
  const litMat = (m: THREE.Material) => { let l = litMats.get(m); if (!l) { l = withBake(m.clone(), 'prop'); litMats.set(m, l); } return l; };
  const set = (name: string, x: number, y: number, z: number, ry = 0, s = 1, solid = false) => {
    const p = b.assets.prop(name); queue.push({ g: p.geo.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s))), mat: litMat(p.mat), x, y, z });
    if (solid) { const c = p.box.getCenter(new THREE.Vector3()).multiplyScalar(s).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry), h = p.box.getSize(new THREE.Vector3()).multiplyScalar(s / 2); b.phys.box(x + c.x, y + c.y, z + c.z, h.x * 0.94, h.y, h.z * 0.94, ry); }
  };
  /** Baked geometry that stays its own mesh because gameplay moves or hides it. */
  const moving = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { queue.push({ g, mat, x, y, z, keep: true }); const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
  const glow = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => b.add(g, b.glowMat, new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
  const cr = new MeshKit(611), gl = new MeshKit(612);
  /** Leaning cluster of pointed prisms. (dx,dz) is the direction it grows in. */
  const crystals = (x: number, z: number, s: number, dx: number, dz: number, count = 6, col = 0x7fa0f4) => { for (let i = 0; i < count; i++) { const h = s * (i ? 0.35 + cr.rnd() * 0.45 : 1), r = 0.1 * s * (i ? 0.7 + cr.rnd() * 0.5 : 1.15), a = i * 2.4, sp = i ? 0.2 * s : 0, lean = i ? 0.25 + cr.rnd() * 0.3 : 0.1; cr.push(x + Math.cos(a) * sp, -0.15, z + Math.sin(a) * sp, 0, (Math.sin(a) * 0.6 + dz * 0.5) * lean, -(Math.cos(a) * 0.6 + dx * 0.5) * lean); cr.cyl(0, 0, 0, r * 0.8, r, h * 0.78, 6, col, { cap: false, vary: 0.18 }); cr.cyl(0, h * 0.78, 0, r, 0.001, h * 0.22, 6, col, { cap: false, vary: 0.25 }); cr.pop(); } };
  /** Standing fire bowl: real flames in the mine, a cold still flame in the undercroft. */
  const brazier = (x: number, z: number, cold = false) => {
    k.cyl(x, 0, z, 0.36, 0.24, 0.14, 8, 0x3a3640); k.cyl(x, 0.14, z, 0.09, 0.09, 0.85, 6, 0x4a4450); k.cyl(x, 0.95, z, 0.2, 0.46, 0.32, 8, 0x55505c); b.phys.cylinder(x, 0.7, z, 0.36, 0.7);
    if (cold) { let y = 1.2; for (const [r0, r1, h, c] of [[0.2, 0.25, 0.14, 0xb9a8f4], [0.25, 0.17, 0.2, 0x9478ea], [0.17, 0.07, 0.24, 0x6444cc], [0.07, 0.001, 0.22, 0x3c2494]]) { gl.cyl(x, y, z, r0, r1, h, 7, c, { cap: false, vary: 0.08 }); y += h; } b.light(x, 2.1, z, 0x8d74ff, 17, 14, { flicker: false }); }
    else { for (let i = 0; i < 5; i++) k.rock(x + Math.cos(i * 1.26) * 0.22, 1.24, z + Math.sin(i * 1.26) * 0.22, 0.12, 0x2a1a14, { detail: 0 }); b.light(x, 1.95, z, 0xff8a3a, 21, 16, { fire: true }); }
  };
  const torch = (r: number, c: number, d: Dir) => { const [dr, dc, ry] = DIRS[d], x = X(c) + dc * T * 0.5, z = Z(r) + dr * T * 0.5; if (mine) { k.box(x - dc * 0.12, -0.1, z - dr * 0.12, 0.34, height(r, c) + 0.2, 0.34, 0x5a3f2a, { jit: 0.02 }); b.phys.box(x - dc * 0.12, 2.5, z - dr * 0.12, 0.17, 2.5, 0.17); } const o = mine ? 0.28 : 0.1; b.torch(x - dc * o, 2.2, z - dr * o, ry); };

  // ---- Shell ----
  if (mine) {
    // One displaced skin for walls and roof. Displacement depends only on position, so neighbouring panels always meet.
    const noise = new Noise(77), tint = new THREE.Color(), tint2 = new THREE.Color(), cave = new MeshKit(601), solidAt = (x: number, z: number) => !open(Math.round((z - oz) / T), Math.round((x - ox) / T));
    const warp = (x: number, y: number, z: number): number[] => {
      let px = 0, pz = 0; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const s = solidAt(x + sx * 0.3, z + sz * 0.3) ? 1 : -1; px += (sx * s) / 4; pz += (sz * s) / 4; }
      const w = (i: number) => noise.at(x * 0.31 + y * 0.23 + i * 17.3, z * 0.31 - y * 0.27 + i * 9.1) * 0.42 + noise.at(x * 0.83 - y * 0.7 + i * 5.7, z * 0.83 + y * 0.6 + i * 3.9) * 0.24, push = 0.42;
      return [x + px * push + w(1), y + w(2) * (y > 0.5 ? 0.9 : 0.2), z + pz * push + w(3)];
    };
    const skin = (p: number[][], nx: number, ny: number, nz: number) => {
      const q = p.map(v => warp(v[0], v[1], v[2])), u = q[1].map((v, i) => v - q[0][i]), v = q[3].map((w, i) => w - q[0][i]), f = (u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz, [A, B, C, D] = f > 0 ? q : [q[3], q[2], q[1], q[0]];
      const seam = noise.at(p[0][0] * 0.2 + 40, p[0][2] * 0.2 + p[0][1] * 0.55); tint.setHex(ny ? 0x6a6260 : 0x857b75).lerp(tint2.setHex(seam > 0 ? 0x94755e : 0x6c7082), Math.min(1, Math.abs(seam) * 1.3)); cave.quad(A, B, C, D, tint.getHex(), 0.09);
    };
    for (let r = -1; r <= rows.length; r++) for (let c = 0; c < rows[0].length; c++) {
      yield;       const h = height(r, c); if (!h) continue; const x = X(c), z = Z(r);
      for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) skin([[x + i, h, z + j], [x + i + 1, h, z + j], [x + i + 1, h, z + j + 1], [x + i, h, z + j + 1]], 0, -1, 0);
      for (const [dr, dc] of Object.values(DIRS)) for (let y = open(r + dr, c + dc) ? height(r + dr, c + dc) : -1; y < h; y++) for (let i = -2; i < 2; i++) { const P = (s: number, yy: number) => [x + dc * 2 + (dr ? s : 0), yy, z + dr * 2 + (dc ? s : 0)]; skin([P(i, y), P(i + 1, y), P(i + 1, y + 1), P(i, y + 1)], -dc, 0, -dr); }
      k.box(x, -0.5, z, 6.6, 0.49, 6.6, 0x85776c, { vary: 0 });
    }
    queue.push({ g: cave.build(), mat: kitLit, x: 0, y: 0, z: 0 });
  }
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[0].length; c++) {
    const ch = rows[r][c]; if (ch === '#') continue; yield; const x = X(c), z = Z(r), boss = isBoss(ch), rnd = k.rnd(), H = height(r, c);
    set(mine ? (rnd < 0.7 || (c === 6 && r > 8) ? 'floor_dirt_large' : 'floor_dirt_large_rocky') : 'floor_tile_large', x, 0, z, ((rnd * 40) | 0) * (Math.PI / 2));
    b.phys.box(x, (H + 20) / 2 - (mine ? 0.2 : 0), z, 2, (20 - H) / 2, 2);
    if (!mine) { k.box(x, H, z, 4, 0.4, 4, 0x4a4658, { vary: 0.05 }); if (H === 8) k.box(x, 7.45, z, 0.42, 0.6, 4, 0x4a3530, { vary: 0.08 }); }
    for (const [dr, dc, ry] of Object.values(DIRS)) {
      const wx = x + dc * T * 0.5, wz = z + dr * T * 0.5, px = wx + dc * 0.4, pz = wz + dr * 0.4, low = height(r + dr, c + dc);
      if (at(r + dr, c + dc) !== '#') { if (!mine) for (let y = low; y < H; y += 4) set('wall', px, y, pz, ry); continue; }
      b.phys.box(wx + dc * 0.6, 9, wz + dr * 0.6, dc ? 0.7 : 2.1, 10, dr ? 0.7 : 2.1); const exit = ch === 'E' && dr === 1;
      // Fallen stone gathers along the wall feet, clear of the walking line.
      if (!exit && k.rnd() < (mine ? 0.75 : 0.3)) for (let i = 0; i < 3; i++) { const o = (k.rnd() - 0.5) * 3.2, s = mine ? 0.22 + k.rnd() * 0.3 : 0.12 + k.rnd() * 0.16; k.rock(wx + (dr ? o : -dc * (mine ? -0.1 : 0.2)), 0, wz + (dc ? o : -dr * (mine ? -0.1 : 0.2)), s, mine ? 0x6a605a : 0x77737f, { detail: 1 }); }
      if (mine) continue;
      const v = UNDER_TORCHES.some(t => t[0] === r && t[1] === c && DIRS[t[2]][0] === dr && DIRS[t[2]][1] === dc) ? 0 : k.rnd(), room = r > 10 && r < 14 && (c < 5 || c > 13); set(exit ? 'wall_doorway' : v < 0.5 ? 'wall' : v < 0.74 ? 'wall_arched' : v < 0.86 || !room ? (H > 4 && v > 0.8 ? 'wall_pillar' : 'wall') : 'wall_shelves', px, 0, pz, ry);
      if (!exit && v >= 0.86 && room) b.phys.box(wx - dc * 0.2, 1.4, wz - dr * 0.2, dc ? 0.25 : 1.2, 1.4, dr ? 0.25 : 1.2);
      for (let y = 4; y < H; y += 4) { const win = boss && y === 8 && (r + c) % 2 === 0; set(win ? 'wall_archedwindow_gated' : 'wall', px, y, pz, ry); if (win) glow(glowPanel(3, 3.6, 0x5a44c8, 0x1a1248), wx + dc * 1.1, y + 2, wz + dr * 1.1, ry + Math.PI); }
      if (boss && (r + c) % 2 === 1) set('banner_patternA_blue', px, 3.6, pz, ry, 1.25);
    }
    if (!mine) for (const dr of [-1, 1]) for (const dc of [-1, 1]) if (!open(r + dr, c) && !open(r, c + dc)) k.box(x + dc * 1.94, 0, z + dr * 1.94, 0.44, H, 0.44, 0x74747a);
    // Quoins cover the seam where two walls meet on an outside corner.
    if (!mine) for (const dr of [-1, 1]) for (const dc of [-1, 1]) if (open(r + dr, c) && open(r, c + dc) && !open(r + dr, c + dc)) { const qx = x + dc * 2.02, qz = z + dr * 2.02, qh = Math.max(H, height(r + dr, c), height(r, c + dc)); k.box(qx, 0, qz, 0.5, qh, 0.5, 0x86868c); k.box(qx, 0, qz, 0.66, 0.45, 0.66, 0x66666e); k.box(qx, 3.6, qz, 0.66, 0.4, 0.66, 0x66666e); }
  }
  for (const [r, c, d] of mine ? MINE_TORCHES : UNDER_TORCHES) torch(r, c, d);

  // ---- Contents ----
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[0].length; c++) {
    const ch = rows[r][c]; if (ch === '#') continue; yield; const x = X(c), z = Z(r);
    const sp = (type: string, group: string, o: { unique?: string; asleep?: boolean } = {}, dx = 0, dz = 0) => out.spawns.push({ type, x: x + dx, z: z + dz, group: id + group, ...o });
    if (ch === 'E') {
      out.entry = [x, z, Math.PI]; b.thing('portal', 'exit_' + id, x, 1.2, z + 1.4, 2.2, { data: 'vale' }); b.light(x, 2.4, z + 1.2, 0xb8ccf4, 15, 13, { flicker: false });
      if (mine) { glow(glowPanel(5.6, 5.6, 0x9fb6d8, 0x35455e), x, 2.3, z + 5.2); for (const q of [-1, 1]) k.box(x + q * 1.62, -0.1, z + 1.75, 0.36, 4, 0.36, 0x5a3f2a, { jit: 0.02 }); k.box(x, 3.7, z + 1.75, 4.2, 0.4, 0.42, 0x5a3f2a, { jit: 0.02 }); fill(x, 2.4, z + 4, 0xb8ccf4, 26, 12); }
    }
    if (ch === 'd') sp(r > 14 ? 'skeleton' : 'hollow', r > 14 ? 'hall' : 'cross', { asleep: r > 14 });
    if (ch === 'k') { if (!mine) sp(n++ % 2 ? 'drowned' : 'skeleton', 'keyroom', { asleep: true }); else sp('drowned', 'g' + (c > 9 ? 1 : 2), { asleep: true }); }
    if (ch === 'w') { if (!mine) sp('singer', 'keyroom', { unique: 'keysinger' }); else { const t = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0xd09a40, metalness: 0.4, roughness: 0.35, emissive: 0x8a5814 })); m.rotation.x = 0.4; t.add(m); set('ribcage', x + 0.3, 0.3, z - 0.4, 0.5, 0.8); set('skull', x + 0.4, 0, z + 0.5, 2, 0.4); set('bone_A', x - 0.5, 0.08, z - 0.6, 0.7, 0.9); set('lantern_standing', x - 1.1, 0, z - 0.7, 0.4, 0.8); b.light(x - 1.1, 1, z - 0.7, 0xffb050, 9, 9); b.pickup('pay_token', 'p_token', x - 0.6, 0.35, z + 0.3, t); } }
    if (ch === 'c') { b.chest(`c_${id}_${r}_${c}`, x, z - 0.8, r < 12 ? 0 : 1.57, !mine && c > 10, 0); b.light(x, 2.2, z + 0.5, 0xffc070, 7, 8, { flicker: false }); }
    if (ch === 'm') sp('drowned', 'entry', { asleep: r > 8 }, 0, 0);
    if (mine && (ch === 'i' || ch === 'o')) { b.harvest('iron_ore', `h_${id}_${r}_${c}`, x + 1.1, z - 0.8, moving(oreNode(b, 700 + n++).geometry, kitLit, x + 1.1, 0, z - 0.8), 0); b.phys.ball(x + 1.1, 0.2, z - 0.8, 0.65); if (ch === 'i') { set('barrel_small', x - 1.2, 0, z + 1, 0, 0.8, true); set('box_stacked', x - 1.1, 0, z - 1, 0.3, 0.42, true); } }
    if (ch === 'o' && !mine) {
      set('table_long_broken', x - 9.6, 0, z - 6.4, 0.15, 0.9, true); set('rubble_half', x + 9, 0, z - 9.1, 0, 0.55, true); set('coffin', x + 9, 0, z - 4, 0.1, 0.8, true); set('coffin', x - 9.4, 0, z - 1.4, 0.1, 0.8, true); set('coffin', x + 9.2, 0, z + 1.2, -0.12, 0.8, true);
      for (const q of [-1, 1]) for (const w of [-1, 1]) { const px = x + q * 5, pz = z - 4 + w * 3.5; set('pillar_decorated', px, 0, pz); set('pillar', px, 4, pz); b.phys.box(px, 4, pz, 0.72, 4, 0.72); set('skull_candle', px - q * 0.2, 0, pz + 1.15, 0, 0.4); set('candle_triple', px + 0.45, 0, pz + 1.05, w, 0.5); }
    }
    if (ch === 'n') { set('shrine_candles', x, 0, z, 1.57, 1.15, true); b.light(x, 2.2, z, 0x9d86ff, 17, 14, { flicker: false }); for (let i = 0; i < 7; i++) { const a = i * 0.9; set('candle_lit', x + Math.sin(a) * (1 + (i % 3) * 0.12), 0, z + Math.cos(a) * 1.05, a, 0.4 + (i % 3) * 0.16); } }
    if (ch === 't') { if (r < 12) { set('coin_stack_medium', x, 0, z - 0.8, r, 0.9); set('coin_stack_small', x + 0.9, 0, z - 1, 1, 0.9); set('keg', x - 1, 0, z - 1.1, 0.2, 0.7, true); } else { set('crates_stacked', x, 0, z + 0.9, r, 0.8, true); set('coin_stack_small', x + 1.1, 0, z + 0.4, 2, 0.9); } b.light(x, 2.4, z, 0xffc070, 9, 9, { flicker: false }); }
    if (ch === 'p') b.chest('c_under_secret', x, z + 0.8, Math.PI, true, 0);
    if (ch === 's') {
      // The frame faces the path, so the bell is seen in full on the way to the arena.
      const bx = x + 4, bl = new THREE.Mesh(bellGeo(0.62), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4, emissive: 0x3a2208, emissiveIntensity: 0.8 })); bl.position.set(bx, 2.95, z); b.dynamic.add(bl);
      k.cyl(bx, 0, z, 1.75, 1.7, 0.07, 12, 0x8a8698); k.cyl(bx, 0.06, z, 1.3, 1.25, 0.05, 12, 0x9a96a8);
      for (const q of [-1, 1]) { k.box(bx, 0, z + q * 1.05, 0.28, 3.1, 0.28, 0x6a4a34); k.box(bx, 0, z + q * 1.05, 0.5, 0.3, 0.5, 0x5b5768); k.box(bx, 2.3, z + q * 0.98, 0.14, 0.85, 0.14, 0x6a4a34, { rx: -q * 0.75 }); b.phys.cylinder(bx, 1.5, z + q * 1.05, 0.2, 1.5); for (let i = 0; i < 4; i++) set('candle_lit', bx - 0.95 + (i % 2) * 0.24, 0.05, z + q * (0.7 + i * 0.22), i, 0.35 + (i % 3) * 0.14); }
      k.box(bx, 3, z, 0.32, 0.28, 2.9, 0x6a4a34); b.thing('bell', 'b_undercroft', bx, 1.2, z, 2.6, { obj: bl }); b.light(bx - 0.9, 1.7, z, 0xffc070, 17, 13, { flicker: false }); brazier(x - 5, z, true);
    }
    if (ch === 'G') {
      const g = new THREE.Group(), pk = new MeshKit(530), iron = 0x8a8798; for (let i = 0; i < 7; i++) { pk.box(-1.8 + i * 0.6, 0.18, 0, 0.15, 3.82, 0.15, iron); pk.cyl(-1.8 + i * 0.6, 0.2, 0, 0.1, 0.001, -0.2, 4, iron); } for (let i = 0; i < 4; i++) pk.box(0, 0.5 + i, 0, 4, 0.16, 0.22, 0x6d6a7a); pk.box(0, 1.05, 0.14, 0.78, 0.9, 0.2, 0xd09848); pk.box(0, 1.32, 0.25, 0.14, 0.32, 0.04, 0x150f12); pk.cyl(0, 1.55, 0.25, 0.12, 0.12, 0.04, 8, 0x150f12, { rx: Math.PI / 2 });
      g.add(moving(pk.build(), kitLit, x, 0, z)); g.position.set(x, 0, z); b.dynamic.add(g); out.parts.gate = g; out.cols.gate = b.phys.box(x, 2, z, 2, 2.5, 0.25); b.thing('innergate', 'inner_gate', x, 1.3, z + 0.6, 2.6); b.light(x, 2.6, z - 1.4, 0x8d74ff, 9, 9, { flicker: false });
    }
    if (ch === 'X') {
      // Lamplight from the hidden store leaks through the cracks; it vanishes with the wall.
      const g = new THREE.Group(), wp = b.assets.prop('wall_cracked'), w = moving(wp.geo.clone().rotateY(Math.PI / 2), litMat(wp.mat), x, 0, z), ck = new MeshKit(531), rk = new MeshKit(532); g.add(w);
      const line = (pts: [number, number][], th: number) => { for (let i = 0; i < pts.length - 1; i++) { const [y0, z0] = pts[i], [y1, z1] = pts[i + 1], t = th * (1 - i / pts.length); for (const [d, m, col] of [[-0.65, 2.1, 0x0d0808], [-0.665, 0.75, 0xffa644]]) ck.quad([d, y0 - 0.02, z0 - t * m], [d, y0 - 0.02, z0 + t * m], [d, y1 + 0.02, z1 + t * m * 0.75], [d, y1 + 0.02, z1 - t * m * 0.75], col, 0.1); } };
      line([[1.5, 0.05], [1.95, 0.28], [2.3, 0.12], [2.75, 0.5], [3.15, 0.42], [3.5, 0.72]], 0.07); line([[1.5, 0.05], [1.1, -0.2], [0.8, 0.02], [0.35, -0.22]], 0.07); line([[1.95, 0.28], [1.8, 0.75], [1.95, 1.1], [1.7, 1.45]], 0.05); line([[1.5, 0.05], [1.75, -0.4], [1.65, -0.8], [2.05, -1.25]], 0.055); line([[2.3, 0.12], [2.65, -0.3], [3.0, -0.35]], 0.04);
      for (let i = 0; i < 14; i++) rk.rock(-0.75 - rk.rnd() * 0.7, 0, (rk.rnd() - 0.5) * 3, 0.14 + rk.rnd() * 0.24, 0x8a8794, { detail: 1 });
      const cg = ck.build(); g.add(new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), moving(rk.build(), kitLit, x, 0, z)); g.position.set(x, 0, z); b.light(x - 1.5, 1.7, z, 0xffa848, 7, 8, { flicker: false }); b.dynamic.add(g); out.parts.crack = g; out.cols.crack = b.phys.box(x, 2, z, 0.6, 2.5, 2); b.thing('crack', 'crack', x - 0.6, 1.3, z, 2.4);
    }
    if (ch === 'W') out.spawns.push({ type: 'npc:wilmot', x: x + 1, z, group: '' });
    if (ch === '0') {
      out.boss = [x, z];
      if (mine) {
        set('column', x, 0, z - 6, 0, 1, true); k.cyl(x, -0.02, z - 6, 1.5, 1.35, 0.08, 9, 0x6c7288); const gem = voice('stone'); gem.position.set(x, 1.3, z - 6); b.dynamic.add(gem);
        b.thing('portal', 'to_storm', x, 1.3, z - 6, 2.6, { data: 'storm' }); b.light(x, 3.4, z - 5, 0xa8c0ff, 15, 13, { flicker: false }); sp('guardian', 'arena', { unique: 'guardian' }, 0, -2);
        for (const [q, w, s] of [[-12.9, -2, 4.4], [12.9, -1, 4.8], [-9.2, -8.6, 3.6], [9.2, -8.6, 3.2], [-2.6, -9.3, 4], [2.4, -9.4, 5.4], [-12.8, 4.6, 2.6], [12.8, 5, 3], [-8.4, 8.8, 2.4], [8.6, 8.8, 2.8]]) { crystals(x + q, z + w, s, -Math.sign(q) * 0.8, -Math.sign(w) * 0.8, 7); b.phys.cylinder(x + q, 1.5, z + w, s * 0.2, 1.5); }
        for (const [q, w] of [[-11.8, -2], [11.8, -1], [-8.6, -7.6], [8.6, -7.6]]) b.light(x + q, 2.4, z + w, 0x5f86ff, 18, 15, { flicker: false }); for (const q of [-1, 1]) { brazier(x + q * 4.6, z + 8.4); brazier(x + q * 11.6, z + 2.6); } fill(x, 7, z - 3, 0x7f98ff, 40, 22); fill(x, 5, z + 5, 0xffa868, 14, 18);
        for (let i = 0; i < 16; i++) { const a = i * 2.39, d = 3 + (i % 5) * 2; k.cyl(x + Math.cos(a) * d, 11.4, z + Math.sin(a) * d * 0.7, 0.35 + k.rnd() * 0.4, 0.02, -(1.2 + k.rnd() * 2.6), 6, 0x5c5658, { cap: false, jit: 0.3 }); }
      } else {
        sp('regent', 'boss', { unique: 'regent' }, 0, -6); const nb = moving(bellGeo(3.6), withBake(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.3, emissive: 0x120a30 }), 'bell'), x, 11.6, z); nb.position.set(x, 11.6, z);
        const rune = new MeshKit(541), ring = (y: number, r0: number, cnt: number) => { for (let i = 0; i < cnt; i++) { const a = (i / cnt) * 6.283; rune.box(Math.sin(a) * r0, y, Math.cos(a) * r0, (r0 * 6.283) / cnt * 0.8, 0.07, 0.05, 0x6a4cf0, { ry: a, vary: 0.1 }); } }; ring(-4.66, 3.62, 44); ring(-3.0, 2.68, 36); ring(-1.0, 2.2, 32);
        for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283, r0 = 2.84; rune.push(Math.sin(a) * r0, -3.86, Math.cos(a) * r0, a, -0.2); rune.box(0, 0, 0, 0.07, 0.62, 0.05, 0x8a6cff); for (let j = 0; j < 2; j++) rune.box((rune.rnd() - 0.5) * 0.2, 0.08 + j * 0.3 + rune.rnd() * 0.1, 0, 0.32, 0.06, 0.05, 0x8a6cff, { rz: (rune.rnd() - 0.5) * 1.8 }); rune.pop(); }
        nb.add(new THREE.Mesh(rune.build(), b.glowMat)); b.dynamic.add(nb); out.parts.ninth = nb; b.thing('ninth', 'ninth', x, 1.4, z, 4.2);
        // Behind the throne: a stair to the tower, in the wall that hid it.
        const sg = new THREE.Group(), sk = new MeshKit(543), sl = new MeshKit(544), wz = z - 13.7; for (const q of [-1, 1]) { sk.box(q * 1.75, 0, 0.35, 0.6, 4.1, 0.9, 0x6d6a7a, { jit: 0.04 }); sk.box(q * 1.75, 4.1, 0.35, 0.8, 0.35, 1.05, 0x8a8798); } sk.box(0, 4.3, 0.35, 4.3, 0.7, 0.9, 0x6d6a7a, { jit: 0.04 }); for (let i = 0; i < 6; i++) { sk.box(0, 0, 1.5 - i * 0.24, 2.9, 0.16 + i * 0.16, 0.26, 0x7d798a, { jit: 0.02 }); sl.box(0, 1.1 + i * 0.52, 0.16 - i * 0.004, 2.95, 0.54, 0.02, [0x1c2030, 0x283148, 0x3a4868, 0x53668c, 0x7288b0, 0x90a8cc][i], { vary: 0 }); } sg.add(new THREE.Mesh(sk.build(), b.kitMat), new THREE.Mesh(sl.build(), b.glowMat)); sg.position.set(x, 0, wz); sg.visible = false; b.dynamic.add(sg); out.parts.stair = sg; b.thing('portal', 'to_belfry', x, 1.2, wz + 1.9, 2.4, { data: 'belfry' });
        k.box(x, 14.6, z, 26, 0.9, 1.1, 0x4a3530); k.box(x, 14.6, z, 1.1, 0.9, 22, 0x4a3530); k.cyl(x, 11.5, z, 0.32, 0.32, 3.2, 8, 0x6d6a7a); for (let i = 0; i < 4; i++) k.cyl(x, 11.9 + i * 0.75, z, 0.5, 0.5, 0.3, 8, 0x8a8798);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39, px = x + Math.sin(a) * 13.4, pz = z + Math.cos(a) * 10.4; set('pillar_decorated', px, 0, pz, a + Math.PI, 1.15); for (let j = 1; j < 4; j++) set('pillar', px, j * 4.6 - 0.05, pz, a, 1.15); b.phys.box(px, 8, pz, 0.84, 8, 0.84, a); k.limb([[px, 10.4, pz], [(px + x) / 2, 9.7, (pz + z) / 2], [x + Math.sin(a) * 2.1, 10.9, z + Math.cos(a) * 2.1]], 0.09, 0.09, 5, 0x6d6a7a); if (i % 2) brazier(x + Math.sin(a) * 11.6, z + Math.cos(a) * 8.8, true); }
        b.light(x, 4.6, z, 0x8d74ff, 26, 17, { flicker: false }); fill(x, 5, z + 7, 0x8d74ff, 20, 18); fill(x, 5, z - 7, 0x8d74ff, 20, 18);
        for (const [r0, w] of [[4.6, 0.14], [7.6, 0.09]]) for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; gl.box(x + Math.sin(a) * r0, 0.055, z + Math.cos(a) * r0, (r0 * 6.283) / 60, 0.02, w, 0x5a3ee0, { ry: a }); } for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; gl.box(x + Math.sin(a) * 6.1, 0.055, z + Math.cos(a) * 6.1, 0.1, 0.02, 1.7, 0x5a3ee0, { ry: a }); gl.box(x + Math.sin(a) * 6.1, 0.055, z + Math.cos(a) * 6.1, 0.8, 0.02, 0.1, 0x5a3ee0, { ry: a }); }
      }
    }
  }
  if (mine) {
    for (const [r, c, ns] of MINE_PROPS) { const x = X(c), z = Z(r); for (const q of [-1, 1]) { k.box(x + (ns ? q * 1.78 : 0), -0.1, z + (ns ? 0 : q * 1.78), 0.34, 4, 0.34, 0x5a3f2a, { jit: 0.03 }); b.phys.box(x + (ns ? q * 1.78 : 0), 2, z + (ns ? 0 : q * 1.78), 0.17, 2, 0.17); } k.box(x, 3.8, z, ns ? 4.6 : 0.4, 0.36, ns ? 0.4 : 4.6, 0x5a3f2a, { jit: 0.03 }); }
    b.plaque('r_dd_order', X(6) - 1.56, Z(11), Math.PI / 2);
    b.plaque('r_dd_tally', X(5), Z(9) - 1.56);
    // Cart track from the adit into the west gallery.
    const x6 = X(6), z9 = Z(9); for (const q of [-0.5, 0.5]) { k.box(x6 + q, 0.1, z9 + 7, 0.09, 0.1, 14, 0x6a5a54); k.box(x6 - 7, 0.1, z9 + q, 14, 0.1, 0.09, 0x6a5a54); } for (let i = 0; i < 15; i++) { k.box(x6, 0.03, z9 + 0.6 + i * 0.95, 1.6, 0.08, 0.24, 0x4d3626, { jit: 0.02 }); k.box(x6 - 0.6 - i * 0.95, 0.03, z9, 0.24, 0.08, 1.6, 0x4d3626, { jit: 0.02 }); }
    const cx = X(3) + 0.2; k.box(cx, 0.45, z9, 1.7, 0.85, 1.15, 0x5e4632, { taper: -0.15 }); k.box(cx, 0.38, z9, 1.8, 0.12, 1.0, 0x55505c); for (const q of [-0.55, 0.55]) for (const w of [-0.5, 0.5]) k.cyl(cx + q, 0.34, z9 + w - 0.05, 0.22, 0.22, 0.1, 8, 0x55505c, { rx: Math.PI / 2 }); for (let i = 0; i < 6; i++) k.rock(cx - 0.6 + i * 0.24, 1.25, z9 + (i % 2 - 0.5) * 0.4, 0.27, i % 3 ? 0x6f6a68 : 0xb0552e, { detail: 1 }); b.phys.box(cx, 0.75, z9, 0.98, 0.75, 0.66);
    // Crystals thicken towards the cavern and lead the way in.
    for (const [r, c, q, w, s] of [[7, 6, -1.7, 0.6, 1.3], [6, 6, 1.6, -1.5, 1.7], [5, 5, -1.7, -1.2, 1.5], [5, 5, 1.7, 1.1, 1.1], [8, 6, -1.7, -1.4, 0.9], [6, 10, -1.6, -1.6, 1.4]]) { crystals(X(c) + q, Z(r) + w, s, -Math.sign(q), 0, 5); b.phys.cylinder(X(c) + q, 0.6, Z(r) + w, s * 0.17, 0.6); } b.light(X(6) + 0.6, 1.6, Z(6) - 0.8, 0x5f86ff, 11, 11, { flicker: false }); b.light(X(5), 1.8, Z(5) - 1.2, 0x5f86ff, 11, 11, { flicker: false });
    fill(X(2), 4, Z(8), 0xffa868, 12, 13); fill(X(12), 4, Z(5), 0xffa868, 12, 13);
  } else for (const [r, c] of [[20, 9], [16.5, 7.5], [16.5, 10.5], [12, 9], [12, 2.5], [8, 9]]) fill(X(c), 5, Z(r), 0x7d72c8, 11, 14);

  // ---- Bake ----
  const H1 = rows.length + 2, W1 = rows[0].length + 2, air = new Uint8Array(H1 * W1); for (let r = 0; r < H1; r++) for (let c = 0; c < W1; c++) air[r * W1 + c] = open(r - 1, c - 1) ? 1 : 0; const airy = (x: number, z: number) => { const r = Math.round((z - oz) / T) + 1, c = Math.round((x - ox) / T) + 1; return r >= 0 && c >= 0 && r < H1 && c < W1 && air[r * W1 + c] === 1; };
  for (const q of yield* k.parts(30)) queue.push({ ...q, mat: kitLit, y: 0 }); yield* bake(queue, [...b.lights.slice(firstLight), ...fills], airy);
  let w = 0; for (const q of queue) if (!q.keep) { b.add(q.g, q.mat, new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)); w += q.g.attributes.position.count; q.g.dispose(); if (w > 8000) { w = 0; yield; } }
  b.kit(gl, 0, 0, 0, 0, b.glowMat); if (mine) b.kit(cr, 0, 0, 0, 0, crystalMaterial()); return out;
}
