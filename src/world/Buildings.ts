import * as THREE from 'three';
import { MeshKit } from './MeshKit';
import type { Builder } from './Builder';

export const C = { plaster: 0xdac9a4, plaster2: 0xcdb48a, beam: 0x51382a, stone: 0x8d867b, stoneD: 0x6b665f, slate: 0x4e5d6b, clay: 0x97513a, thatch: 0x9a7d46, wood: 0x7a5a3c, woodD: 0x4d3626, bronze: 0xb07a35, castle: 0x77737c, castleD: 0x5a5663, moss: 0x5d6b2c };
export const BELL_PROFILE: [number, number][] = [[1, 0], [1.02, 0.08], [0.9, 0.2], [0.74, 0.5], [0.66, 0.9], [0.6, 1.15], [0.45, 1.32], [0.18, 1.4], [0.001, 1.42]];
export const BELL_INNER: [number, number][] = [[0.001, 1.25], [0.5, 1.1], [0.62, 0.5], [0.95, 0.02], [1, 0]];
export const bellGeo = (s: number) => { const k = new MeshKit(5); k.push(0, 0, 0, 0, 0, 0, s); k.lathe(0, -1.42, 0, BELL_PROFILE, 20, C.bronze); k.lathe(0, -1.42, 0, BELL_INNER, 20, 0x54381c); k.cyl(0, -1.5, 0, 0.13, 0.05, 1.1, 8, 0x4a3a2a); k.cyl(0, -0.05, 0, 0.12, 0.12, 0.18, 8, 0x5a4020); k.pop(); return k.build(); };

export interface HouseOpt { w: number; d: number; h: number; roof: number; roofH?: number; storeys?: number; chimney?: boolean; seed: number; id: string; open?: boolean; wall?: number }
/** Timber-framed house with a real door, interior and lit windows. Front faces local +z. */
export function house(b: Builder, x: number, z: number, ry: number, o: HouseOpt) {
  const y = Math.max(b.ground(x, z), b.ground(x + 3, z), b.ground(x - 3, z), b.ground(x, z + 3), b.ground(x, z - 3)) + 0.12, k = new MeshKit(o.seed), win = new MeshKit(o.seed + 1), { w, d } = o, H = o.h * (o.storeys ?? 1), T = 0.26, hw = w / 2, hd = d / 2, wall = o.wall ?? (o.seed % 2 ? C.plaster : C.plaster2), rh = o.roofH ?? w * 0.52, L = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, rz = 0) => b.lbox(x, y, z, ry, cx, cy, cz, hx, hy, hz, rz);
  b.zonesClear.push([x, z, Math.max(w, d) * 0.75 + 0.8]); b.floors.push([x, z, hw + 0.4, hd + 0.4, ry]);
  for (const [sx, sz, lw, ld] of [[0, hd, w + 0.4, 0.5], [0, -hd, w + 0.4, 0.5], [hw, 0, 0.5, d + 0.4], [-hw, 0, 0.5, d + 0.4]] as const) k.box(sx, -1.4, sz, lw, 1.62, ld, C.stone, { jit: 0.05, vary: 0.12 });
  for (let i = 0; i < 26; i++) { const s = k.rnd() * 2 * (w + d), e = s < w ? [s - hw, hd] : s < 2 * w ? [s - w - hw, -hd] : s < 2 * w + d ? [hw, s - 2 * w - hd] : [-hw, s - 2 * w - d - hd]; if (Math.abs(e[0]) < 1 && e[1] === hd) continue; k.box(e[0], -0.2 + k.rnd() * 0.3, e[1], 0.5, 0.3, 0.62, C.stoneD, { jit: 0.05, vary: 0.15, ry: Math.abs(e[0]) === hw ? 1.57 : 0 }); }
  for (let i = 0; i < Math.floor(w / 0.5); i++) k.box(-hw + 0.25 + i * 0.5, -0.05, 0, 0.47, 0.1, d - 0.1, C.wood, { vary: 0.14 }); L(0, -0.6, 0, hw + 0.2, 0.65, hd + 0.2);
  const dw = 0.75, dh = 2.55, seg = (cx: number, cz: number, len: number, along: 'x' | 'z', y0: number, h: number) => { k.box(cx, y0, cz, along === 'x' ? len : T, h, along === 'x' ? T : len, wall, { vary: 0.03 }); L(cx, y0 + h / 2, cz, along === 'x' ? len / 2 : T / 2, h / 2, along === 'x' ? T / 2 : len / 2); };
  if (!o.open) { seg(-(hw + dw) / 2, hd, hw - dw, 'x', 0, H); seg((hw + dw) / 2, hd, hw - dw, 'x', 0, H); seg(0, hd, dw * 2, 'x', dh, H - dh); seg(hw, 0, d, 'z', 0, H); seg(-hw, 0, d, 'z', 0, H); } seg(0, -hd, w, 'x', 0, H);
  const bm = (cx: number, cy: number, cz: number, bw: number, bh: number, bd: number, rz = 0, ryy = 0) => k.box(cx, cy, cz, bw, bh, bd, C.beam, { rz, ry: ryy, vary: 0.12, jit: 0.012 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { bm(sx * hw, 0, sz * hd, 0.36, H + 0.05, 0.36); if (o.open) L(sx * hw, H / 2, sz * hd, 0.2, H / 2, 0.2); }
  for (const yy of o.storeys === 2 ? [o.h - 0.1, H - 0.14] : [H - 0.14]) { bm(0, yy, hd, w + 0.5, 0.24, 0.38); bm(0, yy, -hd, w + 0.5, 0.24, 0.38); bm(hw, yy, 0, 0.38, 0.24, d + 0.5); bm(-hw, yy, 0, 0.38, 0.24, d + 0.5); }
  if (!o.open) {
    for (const s of [-1, 1]) { bm(s * (dw + 0.12), 0, hd, 0.24, dh + 0.2, 0.4); for (const f of [-1, 1]) { const n = Math.max(1, Math.floor(d / 2.6)); for (let i = 1; i < n; i++) bm(s * hw, 0, -hd + (d * i) / n, 0.34, H, 0.2); if (f > 0) k.box(s * hw * 0.62, 0.12, hd + 0.02, 0.17, o.h * 0.98, 0.32, C.beam, { rz: s * 0.42 }); } } bm(0, dh, hd, dw * 2 + 0.6, 0.24, 0.42);
    const W = (px: number, py: number, pz: number, rr: number) => { k.push(px, py, pz, rr); win.push(px, py, pz, rr); k.box(0, -0.12, 0.17, 1.05, 0.12, 0.18, C.beam); k.box(0, 0.95, 0.17, 1.05, 0.12, 0.16, C.beam); for (const s of [-1, 1]) { k.box(s * 0.47, 0, 0.17, 0.1, 0.95, 0.14, C.beam); k.box(s * 0.78, 0, 0.17, 0.46, 0.95, 0.07, o.seed % 3 ? 0x5c6f5a : 0x7a4a3a, { vary: 0.1 }); } k.box(0, 0, 0.16, 0.06, 0.95, 0.1, C.beam); k.box(0, 0.45, 0.16, 0.9, 0.06, 0.1, C.beam); win.box(0, 0, 0.12, 0.88, 0.95, 0.06, 0xffc873, { vary: 0.12 }); k.pop(); win.pop(); };
    for (let s = 0; s < (o.storeys ?? 1); s++) { const yy = s * o.h + 1.15; W(-(hw + dw) / 2 - 0.05, yy, hd, 0); W((hw + dw) / 2 + 0.05, yy, hd, 0); W(hw, yy, -d * 0.1, Math.PI / 2); W(-hw, yy, -d * 0.1, -Math.PI / 2); if (s) W(0, yy, hd, 0); }
    // Door on a pivot.
    const dk = new MeshKit(o.seed + 3); for (let i = 0; i < 4; i++) dk.box(0.19 + i * 0.37, 0.02, 0, 0.36, dh - 0.05, 0.1, C.wood, { vary: 0.13 }); for (const yy of [0.4, 1.9]) dk.box(0.74, yy, 0.06, 1.4, 0.14, 0.05, 0x3a3634); dk.box(1.28, 1.15, 0.09, 0.09, 0.18, 0.09, C.bronze);
    const pv = new THREE.Group(), dm = new THREE.Mesh(dk.build(), b.kitMat); dm.castShadow = dm.receiveShadow = true; pv.add(dm); const fr = new THREE.Vector3(-dw, 0, hd).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); pv.position.set(x + fr.x, y, z + fr.z); pv.rotation.y = ry; b.dynamic.add(pv);
    const mk = () => L(0, dh / 2, hd, dw, dh / 2, 0.1), door = { id: o.id, pivot: pv, open: 0, target: 0, col: mk() as ReturnType<typeof mk> | null, mk }; b.doors.push(door); const dc = new THREE.Vector3(0, 0, hd).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    b.things.push({ id: 'door_' + o.id, kind: 'door', x: x + dc.x, y: y + 1, z: z + dc.z, r: 1.7, label: () => (door.target ? 'Close door' : 'Open door'), use: () => { door.target = door.target ? 0 : 1; if (door.target && door.col) { b.phys.remove(door.col); door.col = null; } else if (!door.target && !door.col) door.col = door.mk(); } });
    k.box(0, -0.35, hd + 0.55, 1.9, 0.33, 0.8, C.stone, { jit: 0.05 }); L(0, -0.2, hd + 0.55, 0.95, 0.18, 0.4); k.box(0, -0.6, hd + 1.1, 2.2, 0.33, 0.8, C.stoneD, { jit: 0.05 }); L(0, -0.45, hd + 1.1, 1.1, 0.18, 0.4);
  }
  // Gable triangles and roof.
  for (const s of [-1, 1]) { const zz = s * hd; k.quad([-hw * s, H, zz], [hw * s, H, zz], [0, H + rh, zz], [0, H + rh, zz], wall, 0.02); k.quad([hw * s, H, zz - s * 0.2], [-hw * s, H, zz - s * 0.2], [0, H + rh, zz - s * 0.2], [0, H + rh, zz - s * 0.2], wall, 0.02); bm(0, H, zz, 0.24, rh * 0.93, 0.34); for (const t of [-1, 1]) k.box(t * hw * 0.5, H - 0.05, zz, 0.2, rh * 0.58, 0.32, C.beam, { rz: t * 0.55 }); }
  k.roof(w, d, rh, H, o.roof); const ang = Math.atan2(rh, hw), sl = Math.hypot(hw, rh) / 2 + 0.25; for (const s of [-1, 1]) L(s * hw * 0.5, H + rh / 2, 0, sl, 0.1, hd + 0.35, -s * ang);
  if (o.chimney !== false) { const cx = hw * 0.55; k.box(cx, H * 0.4, -hd - 0.1, 1.0, rh + H * 0.6 + 0.7, 0.85, C.stone, { jit: 0.05, taper: 0.12, vary: 0.13 }); k.box(cx, H + rh + 0.65, -hd - 0.1, 1.15, 0.25, 1, C.stoneD); }
  b.kit(k, x, y, z, ry); b.kit(win, x, y, z, ry, b.windowMat); if (!o.open) b.light(x, y + 2.1, z, 0xffa858, 10, 9, { night: false });
  const at = (lx: number, lz: number) => { const v = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); return [x + v.x, y, z + v.z] as const; };
  return { y, ry, at, prop: (n: string, lx: number, lz: number, r = 0, s = 1, solid = false, dy = 0) => { const p = at(lx, lz); b.prop(n, p[0], y + 0.03 + dy, p[2], ry + r, s, solid); } };
}
export function tent(b: Builder, x: number, z: number, ry: number, color: number, s = 1) {
  const k = new MeshKit((x * 3 + z * 5) | 0), y = b.ground(x, z), W = 1.7 * s, D = 2 * s, H = 2.5 * s; for (const q of [-1, 1]) { k.quad([q * W, -0.1, q * D], [q * W, -0.1, -q * D], [0, H, -q * D], [0, H, q * D], color, 0.05); k.quad([q * (W - 0.06), -0.1, -q * D], [q * (W - 0.06), -0.1, q * D], [0, H - 0.07, q * D], [0, H - 0.07, -q * D], 0x5a4632, 0.05); }
  k.quad([W, -0.1, -D], [-W, -0.1, -D], [0, H, -D], [0, H, -D], color); k.quad([-W, -0.1, -D + 0.05], [W, -0.1, -D + 0.05], [0, H, -D + 0.05], [0, H, -D + 0.05], 0x5a4632); for (const zz of [-D - 0.05, D + 0.05]) for (const q of [-1, 1]) k.box(q * W * 0.5, 0, zz, 0.1, H * 1.24, 0.1, C.beam, { rz: q * 0.59 }); k.box(0, 0.02, 0, W * 1.1, 0.12, D * 1.5, 0x8a6b4c, { jit: 0.04 }); b.kit(k, x, y, z, ry); b.lbox(x, y, z, ry, 0, 0.9, -D * 0.2, W * 0.55, 0.9, D * 0.8); b.zonesClear.push([x, z, 3 * s]);
}
/** Square masonry block with courses of offset stones over a solid core. */
export function masonry(k: MeshKit, cx: number, y: number, cz: number, w: number, h: number, d: number, color: number, o: { stone?: number; ry?: number; cren?: boolean } = {}) {
  k.push(cx, y, cz, o.ry ?? 0); k.box(0, 0, 0, w, h, d, color, { vary: 0.02 }); const st = o.stone ?? 1.3, n = Math.round((w * h) / 9);
  for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const r = Math.floor((k.rnd() * h) / 0.65); if (r * 0.65 + 0.6 > h) continue; k.box((k.rnd() - 0.5) * (w - st), r * 0.65, s * (d / 2), st * (0.7 + k.rnd() * 0.5), 0.6, 0.16, color, { vary: 0.2, jit: 0.03 }); } for (let i = 0; i < Math.round((d * h) / 9); i++) { const r = Math.floor((k.rnd() * h) / 0.65); if (r * 0.65 + 0.6 > h) continue; k.box(s * (w / 2), r * 0.65, (k.rnd() - 0.5) * (d - st), 0.16, 0.6, st * (0.7 + k.rnd() * 0.5), color, { vary: 0.2, jit: 0.03 }); } }
  if (o.cren) { for (const s of [-1, 1]) { for (let i = 0, c = Math.max(2, Math.round(w / 1.8)); i < c; i++) k.box(-w / 2 + (i + 0.5) * (w / c), h, s * (d / 2 - 0.2), (w / c) * 0.55, 0.95, 0.45, color, { vary: 0.1, jit: 0.03 }); for (let i = 0, c = Math.max(2, Math.round(d / 1.8)); i < c; i++) k.box(s * (w / 2 - 0.2), h, -d / 2 + (i + 0.5) * (d / c), 0.45, 0.95, (d / c) * 0.55, color, { vary: 0.1, jit: 0.03 }); } k.box(0, h - 0.5, 0, w + 0.35, 0.4, d + 0.35, C.castleD); }
  k.pop();
}
export function roundTower(k: MeshKit, x: number, y: number, z: number, r: number, h: number, color: number, o: { roof?: number; roofH?: number; cren?: boolean } = {}) {
  k.push(x, y, z); k.cyl(0, 0, 0, r * 1.12, r, h, 14, color, { vary: 0.06 }); for (let i = 0, n = Math.round(r * h * 0.55); i < n; i++) { const a = k.rnd() * 6.28, yy = Math.floor((k.rnd() * h) / 0.7) * 0.7, rr = r * 1.12 - (yy / h) * r * 0.12; if (yy + 0.7 > h) continue; k.box(Math.sin(a) * rr, yy, Math.cos(a) * rr, 1 + k.rnd() * 0.5, 0.62, 0.22, color, { ry: a, vary: 0.2, jit: 0.03 }); }
  k.cyl(0, h - 0.2, 0, r * 1.02, r * 1.2, 0.7, 14, C.castleD); if (o.cren !== false) for (let i = 0, n = Math.round(r * 3.4); i < n; i++) { const a = (i / n) * 6.283; k.box(Math.sin(a) * r * 1.1, h + 0.5, Math.cos(a) * r * 1.1, 0.95, 1, 0.42, color, { ry: a, vary: 0.1 }); }
  if (o.roof) { const rh = o.roofH ?? r * 2.4, rows = 9; for (let i = 0; i < rows; i++) { const t = i / rows; k.cyl(0, h + 0.7 + t * rh, 0, r * 1.32 * (1 - t) + 0.12, r * 1.32 * (1 - t - 1 / rows) + 0.02, rh / rows + 0.05, 14, o.roof, { vary: 0.16, cap: false }); } k.cyl(0, h + 0.7 + rh, 0, 0.09, 0.03, 1.8, 5, C.bronze); } k.pop();
}
