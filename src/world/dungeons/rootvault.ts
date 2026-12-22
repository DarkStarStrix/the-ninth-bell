import * as THREE from 'three';
import { MeshKit } from '../MeshKit';
import { glowPanel } from '../Interiors';
import { ferns, shrine, voice } from '../Places';
import type { Enemy } from '../../entities/Enemy';
import type { Game } from '../../core/Game';
import { Echo, NOTES } from './Echo';
import { Stage, type Skin } from './Stage';
import { BELL, CHESTS, CHIMES, DOORS, FOES, REWARD, ROOTVAULT, WORDS } from './rootvault.plan';
import type { Built, Logic, Parts } from './types';

const SAP = 0xff4a34, LOAM = [0x7c6352, 0x6c564a, 0x8a6e5a], D = Math.PI / 180;
const skin: Skin = { rough: 0.55, course: 1.5, deep: -30, paint: (f, x, y, z, n) => (x < -29 && x > -61 && z > 3 && z < 17 && f !== 'roof' ? (n > 0.1 ? 0xc2b69e : 0xaa9f8a) : f === 'floor' ? (n > 0.3 ? 0x656848 : n > 0.1 ? 0x6c644a : n < -0.25 ? 0x5f4c40 : 0x72604e) : f === 'cliff' ? 0x7a5a4a : LOAM[Math.abs(Math.round(n * 4 + y * 0.6)) % 3]) };
/** What the Warden's fight remembers. */
interface Ear { e: Enemy | null; want: number; rest: number; hp: number; roots: number; told: number }

/** Roots down the walls, mushrooms at their feet, and what people left behind. */
function* dress(st: Stage): Generator<void, void> {
  const W = st.walls, R = new MeshKit(430).rnd, cap = (x: number, y: number, z: number, s: number, c: number) => { const k = st.kit(x, z), g = st.glow(x, z); k.cyl(x, y - 0.05, z, 0.05 * s, 0.035 * s, 0.34 * s, 6, 0xd8d0bc); g.cyl(x, y + 0.24 * s, z, 0.2 * s, 0.04 * s, 0.14 * s, 8, c, { vary: 0.12 }); };
  let run = 0, i = 0; const nave = (x: number, z: number) => x < -29 && z > 3 && z < 17, near = (x: number, z: number) => [[0, 27.5], [-42, -1], [-49, 20.5], [16.5, -44], [21, -25], [17.2, 7], [60.4, 10.4], [0, 67]].some(q => Math.hypot(q[0] - x, q[1] - z) < 3.2);
  for (const s of W) {
    run += Math.hypot(s.bx - s.ax, s.bz - s.az); if (run < 1.5 + R() * 2.4) continue; run = 0; i++; const x = s.ax - s.nx * 0.15, z = s.az - s.nz * 0.15; if (nave(x, z) || near(x, z)) continue; const deep = st.f.edge(x - s.nx, z - s.nz) > 0.2, y = deep ? -24 : st.y(x - s.nx * 0.6, z - s.nz * 0.6), top = st.f.roof(x, z) + 0.6, h = top - y, tx = -s.nz * (R() - 0.5) * 3, tz = s.nx * (R() - 0.5) * 3, out = deep ? 0.2 : 0.7 + R() * 0.9, big = R() < 0.25, r = (big ? 0.42 : 0.2) + R() * 0.12;
    st.kit(x, z).limb([[x + tx - s.nx * 1.1, top, z + tz - s.nz * 1.1], [x + tx * 0.6, y + h * 0.66, z + tz * 0.6], [x - tx * 0.2, y + h * 0.3, z - tz * 0.2], [x - s.nx * 0.25, y + 0.3, z - s.nz * 0.25], [x - s.nx * out, y - 0.12, z - s.nz * out]], r, r * 0.45, big ? 7 : 5, big ? 0x8a6a50 : [0x6e5442, 0x7c6048][i % 2]);
    if (!deep && i % 3 === 0 && !(z < -26 && x > -31 && x < 16)) for (let j = 0; j < 4; j++) { const a = j * 1.9 + i, d = 0.25 + j * 0.16; cap(x - s.nx * (0.5 + d) + Math.cos(a) * 0.3, y, z - s.nz * (0.5 + d) + Math.sin(a) * 0.3, 1.15 - j * 0.22, x > 33 ? 0xff7a5a : 0x5fe0c8); } if (i % 4 === 0) yield;
  }
  yield; const at = (x: number, z: number) => st.y(x, z);
  // Ferns and stones wherever there is a little light.
  for (const [cx, cz, r, n] of [[-3, 41, 6.4, 16], [-41, -20, 9.4, 40], [0, 57, 1.5, 4], [30, -42, 8, 12], [49, -5, 14, 14], [67, 19, 5, 12]] as const) for (let j = 0; j < n; j++) { const a = R() * 6.283, d = Math.sqrt(R()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (st.f.edge(x, z) > -0.7) continue; st.place(ferns(cx === 49 ? 0x7a5a3a : 0x5f8a4a, 6, 440 + j), x, at(x, z) - 0.03, z, a, 0.9 + R() * 0.9); if (j % 5 === 4) yield; if (j % 4 === 0) st.kit(x, z).rock(x + 0.6, at(x, z), z, 0.2 + R() * 0.3, 0x8a8070, { sy: 0.6, moss: 0.8 }); } yield;
  const p2 = (x: number, z: number) => st.p.phys.cylinder(st.ox + x, at(x, z) + 3, z, 0.5, 2.4);
  // The nave: dressed stone, and everyone who was ever carried down here.
  for (const [x, z] of [[-34.5, 6], [-34.5, 13.8], [-45, 13.8], [-45.5, 6], [-52.6, 6], [-53, 13.6]]) { st.prop('column', x, at(x, z) - 0.05, z, 0, 1.25, true); const k = st.kit(x, z); k.cyl(x, at(x, z) + 0.9, z, 0.52, 0.44, 4.2, 10, 0xb8ac94, { jit: 0.05, vary: 0.1 }); p2(x, z); k.box(x, at(x, z) + 5, z, 1.5, 0.5, 1.5, 0xb8ac94, { jit: 0.05 }); k.limb([[x, at(x, z) + 5.2, z], [x + 0.6, at(x, z) + 7.2, z + (z > 10 ? -1.6 : 1.6)], [x, at(x, z) + 9.2, 10]], 0.4, 0.3, 7, 0x8a6a50); yield; }
  for (const [n, x, z, ry, s] of [['coffin', -30.6, 5.4, 0.2, 1], ['coffin', -39, 14.9, 1.5, 1], ['ribcage', -47.8, 9.4, 0.8, 1], ['bone_A', -40, 7.2, 1, 1], ['skull', -51.6, 11.8, 2, 0.5], ['skull', -36.6, 14.8, 0.4, 0.5], ['shrine_candles', -30.4, 12, 1.57, 1], ['skull_candle', -53.6, 8.2, 0.7, 0.6], ['skull_candle', -44, 14.8, 3, 0.6], ['grave_A', -52, 4.9, 0, 1], ['ribcage', 31, -47.6, 1.2, 1.1], ['skull', 25.6, -39, 1, 0.5], ['ribcage', -13, -37.6, 0.3, 1], ['skull', 58, -13.6, 2, 0.6], ['ribcage', 41, 4.6, 0.4, 1.2], ['skull', -7.6, 18.6, 1, 0.5]] as const) { st.gprop(n, x, z, ry, s, n === 'coffin' || n === 'shrine_candles'); yield; }
  for (let c = 0; c < 26; c++) { const x = -54 + c * 0.98, k = st.kit(x, 4); if (Math.abs(x + 42) < 3) continue; for (let j = 0; j < 3; j++) k.rock(x + R() * 0.2, at(x, 4.2) + 1.6 + j * 0.42, 3.75, 0.21, 0xd8ccb0, { sy: 0.95, detail: 1 }); if (c % 6 === 5) yield; }
  // Somebody lived in the ringer's cell, neatly.
  for (const [n, x, z, ry, s] of [['bed_frame', -46, 31.4, -0.9, 0.9], ['table_small', -52.4, 28, 0.4, 0.9], ['stool', -51.2, 27, 1, 0.9], ['shelf_small_candles', -46.6, 25.9, -2.2, 1], ['candle_triple', -52.4, 28, 0, 0.8]] as const) { const y = at(x, z) + (n === 'candle_triple' ? 0.86 : n === 'shelf_small_candles' ? 1.4 : 0); st.prop(n, x, y, z, ry, s, n === 'bed_frame' || n === 'table_small'); yield; } st.gprop('lantern_standing', -51.4, 30.4, 1, 0.9);
  // The last hall: a ring of great roots that meet over a slow red heart. Everything stays clear for fourteen metres.
  const X = 49, Z = -5, Y = -12; for (let j = 0; j < 11; j++) { const a = (j / 11) * 6.283 + 0.15, c = Math.cos(a), n = Math.sin(a); if (st.f.rock(X + n * 16.8, Z + c * 16.8) < -0.4) continue; st.kit(X + n * 14, Z + c * 14).limb([[X + n * 13.6, Y - 0.4, Z + c * 13.6], [X + n * 14.8, Y + 3, Z + c * 14.8], [X + n * 13.6, Y + 8, Z + c * 13.6], [X + n * 8, Y + 12.6, Z + c * 8], [X + n * 1.4, Y + 14, Z + c * 1.4]], 1.05, 0.42, 9, j % 2 ? 0x8c6b52 : 0x7a5c48); st.p.phys.cylinder(st.ox + X + n * 14.4, Y + 2, Z + c * 14.4, 0.9, 3); yield; }
  const heart = st.glow(X, Z); heart.rock(X, Y + 13, Z, 1.25, 0xff5236, { sy: 1.35, rough: 0.12, detail: 2 }); for (let j = 0; j < 8; j++) { const a = j * 0.785; heart.limb([[X + Math.cos(a) * 0.9, Y + 13.4, Z + Math.sin(a) * 0.9], [X + Math.cos(a) * 3, Y + 13.5, Z + Math.sin(a) * 3], [X + Math.cos(a + 0.2) * 7, Y + 12.3, Z + Math.sin(a + 0.2) * 7]], 0.16, 0.03, 5, 0xe03a26); } yield;
}

export function* buildRootvault(p: Parts): Generator<void, Built> {
  const st = new Stage(p, ROOTVAULT, skin), { b, out, ox } = st, echo = new Echo(st); yield* st.shell();
  // ---- way in
  out.entry = [ox + 0.6, 63, Math.PI]; b.thing('portal', 'exit_rootvault', ox, st.y(0, 67) + 1.2, 67.4, 2.4, { data: 'vale' }); const day = new THREE.Mesh(glowPanel(5, 5, 0xa8c0d8, 0x3a4c5e), b.glowMat); day.position.set(ox, 2.2, 69.4); st.put(day); st.light(0, 2.4, 66, 0xb8ccf4, 16, 14); yield;
  // ---- the notes
  for (const c of CHIMES) { echo.chime(...c.at, c.n, c.ry, c.quiet); yield; } for (const d of DOORS) { echo.curtain(d.id, ...d.at, d.ry * D, d.w, d.need, d.id === 'rv_stair' ? (x, z) => Math.atan2(x, z) / D > 69 : undefined); yield; }
  // Notes fade fast in the dead air of the long passage, and only there.
  echo.air = (x, z) => (z < -26.5 && x > -31 && x < 15.5 ? 3.1 : 1); yield;
  // ---- places
  shrine(b, 'b_rootvault', ox + BELL[0], BELL[1], st.y(...BELL)); const [hx, hz] = REWARD, hd = st.y(hx, hz), ped = st.kit(hx, hz); const bud = voice('root'); bud.position.set(ox + hx, hd + 1, hz); b.dynamic.add(bud);
  b.thing('portal', 'to_gale', ox + hx, hd + 1.3, hz, 2.6, { data: 'gale' }); ped.cyl(hx, hd - 0.1, hz, 1, 0.8, 0.9, 8, 0x6f6a62); ped.cyl(hx, hd + 0.8, hz, 0.95, 1, 0.2, 8, 0x8f887a); p.phys.cylinder(ox + hx, hd + 0.4, hz, 0.9, 0.6);
  for (const { id, at: [x, z], ry, gold } of CHESTS) b.chest(id, ox + x, z, ry, !!gold, st.y(x, z)); yield;
  for (const { id, at: [x, z], ry } of WORDS) { const y = st.y(x, z), k = st.kit(x, z); k.box(x, y - 0.2, z, 1.5, 1.7, 0.35, 0x8f887a, { ry, jit: 0.06, taper: 0.12 }); for (let i = 0; i < 4; i++) k.box(x + Math.sin(ry) * 0.19, y + 0.4 + i * 0.26, z + Math.cos(ry) * 0.19, 0.9 - (i % 2) * 0.2, 0.07, 0.03, 0x4a443c, { ry }); p.phys.box(ox + x, y + 0.6, z, 0.75, 0.8, 0.2, ry); b.thing('read', id, ox + x, y + 1, z, 2.1); }
  // The taproot the whole vault hangs from, and the lake of sap it drinks. Its veins run in the furrows between the strands.
  const strand = (i: number, r: number, off: number): [number, number, number][] => [[19, 5.6], [9, 2.4], [0, 1.9], [-8, 1.9], [-16, 3], [-24, 7]].map(([y, w], j) => { const a = (i / 9) * 6.283 + j * 0.55 + off; return [Math.cos(a) * w * r, y, Math.sin(a) * w * r]; });
  const tap = new MeshKit(410), veins = new MeshKit(411); for (let i = 0; i < 9; i++) tap.limb(strand(i, 1, 0), 1.75, 1.15, 9, i % 2 ? 0x7a5c48 : 0x8c6b52); for (let i = 0; i < 9; i += 2) veins.limb(strand(i, 1.62, 0.36), 0.13, 0.2, 5, 0xffffff); yield; st.place(tap, 0, 0, 0); p.phys.cylinder(ox, -2, 0, 3.4, 22);
  const vm = new THREE.MeshBasicMaterial({ color: SAP }), vein = new THREE.Mesh(veins.build(), vm); vein.position.x = ox; st.put(vein); yield; const lk = new MeshKit(412); for (let i = 0; i < 90; i++) { const a = i * 2.4, r = Math.sqrt(i / 90) * 19; lk.rock(Math.cos(a) * r, -23.2, Math.sin(a) * r, 1.5 + lk.rnd(), i % 3 ? 0xd8301e : 0xff6a3a, { sy: 0.16, detail: 1 }); if (i % 15 === 14) yield; } const lake = new THREE.Mesh(lk.build(), b.glowMat); lake.position.x = ox; st.put(lake); yield;
  yield* dress(st);
  // ---- light: every room has one source worth walking to, and the bake carries it round the corners
  const day2 = 0xbcd8f0, moss = 0x58d0b8, fire = 0xffa860;
  st.light(-3.4, 3.4, 43, day2, 30, 16); st.shaft(-3.6, 42.5, -2, 8, 1.7, 0.7, 0xa8c8f0); st.fill(-2, 3, 41, day2, 150, 16); st.fill(0, 1.4, 55, 0x9ab8d8, 60, 12); st.light(-18, 0, 12, moss, 13, 12); st.light(14, -0.4, 16.5, moss, 13, 12); st.light(18.6, -3, -1, SAP, 16, 13);
  for (let i = 0; i < 7; i++) { const a = i * 0.898; for (const [y, w] of [[-18, 230], [-9, 80], [1, 30]]) st.fill(Math.cos(a) * 9.5, y, Math.sin(a) * 9.5, SAP, w, 17); } for (const a of [-60, -10, 40, 90, 140, 190]) st.fill(Math.sin(a * D) * 18, st.y(Math.sin(a * D) * 18.6, Math.cos(a * D) * 18.6) + 3.4, Math.cos(a * D) * 18, a % 20 ? moss : 0xc8d8c0, 60, 11);
  for (const [x, z] of [[-34, 5], [-52, 14.6]]) st.torch(x, z); for (const x of [-34, -43, -52]) st.fill(x, 0.5, 10, fire, 46, 13); st.fill(-57, -1, 10, moss, 60, 9);
  st.light(-51, -3.6, 28.4, fire, 16, 11, { fire: true }); st.fill(-49, -1.5, 29, fire, 80, 10); st.light(-41, 0, -20, day2, 40, 22); st.shaft(-40, -21, -7, 6, 3.4, 1.6, 0xa8d0f0, 0.2); st.fill(-40, 2, -21, day2, 420, 21); st.fill(-59, -3.6, -34, 0xcfe6ff, 40, 8);
  for (const [x, z] of [[-24, -32], [-9, -38], [5, -39.5], [16, -44]]) st.fill(x, -4, z, 0x6a62b8, 60, 11); st.light(30, -3, -42, moss, 22, 17); st.fill(30, -3, -42, 0x9ad0c4, 100, 15); st.fill(22, -6, -27, 0x9ab0a0, 40, 10);
  st.light(12, -7, -14.5, SAP, 14, 13); st.light(-8, -7, -17, moss, 13, 12); st.fill(27, -8, -8, SAP, 90, 13); st.light(49, -1, -5, SAP, 46, 26, { flicker: false }); st.fill(49, 1, -5, SAP, 520, 24); for (const a of [0.6, 1.7, 2.8, 3.9, 5, 6.1]) st.fill(49 + Math.sin(a) * 11, -8.5, -5 + Math.cos(a) * 11, 0xa8d8c8, 90, 12); for (const a of [0.6, 2.7, 4.8]) st.light(49 + Math.sin(a) * 12.4, -8.8, -5 + Math.cos(a) * 12.4, 0x8fd0c0, 14, 13); st.light(67, -7, 19, 0xb8e070, 22, 13); st.fill(67, -6, 19, 0xb8e070, 120, 12); yield;
  // ---- who is down here
  for (const { type, at: [x, z], group, ...o } of FOES) st.spawn(type, x, z, group, o); out.boss = [ox + 49, -5];
  // ---- rules
  const sk = new MeshKit(420); let up = 0; for (let i = 0; i < 9; i++) { const a = i * 0.7 + (i % 2), r = 0.3 + (i % 3) * 0.55; sk.limb([[Math.cos(a) * r * 1.3, -0.3, Math.sin(a) * r * 1.3], [Math.cos(a) * r, 1, Math.sin(a) * r], [Math.cos(a + 0.4) * r * 0.8, 1.9 - (i % 3) * 0.4, Math.sin(a + 0.4) * r * 0.8]], 0.2, 0.02, 6, 0x6a4c3a); }
  const beat = new THREE.Color(), spikes = new THREE.Mesh(sk.build(), b.kitMat); spikes.visible = false; spikes.castShadow = true; st.put(spikes); const spike = (x: number, y: number, z: number) => { spikes.position.set(x, y, z); spikes.visible = true; up = 1; };
  const ear: Ear = { e: null, want: 0, rest: 0, hp: 0, roots: 5, told: 0 };
  /** The heart opens for the note it was listening for. */
  const hear = (g: Game) => { const e = ear.e!; g.audio.play(`chime:${NOTES[ear.want].hz}`, e); echo.drop(g); e.reel(2.4, 'It hears'); e.weakT = 7; e.crack = 7; e.strain(e.def.posture * 0.24); g.shake(0.4); g.slow(0.12); g.world.particles.emit({ x: e.x, y: e.y + 2.3, z: e.z, n: 60, vel: 5, life: 1.1, size: 0.18, color: NOTES[ear.want].color, glow: 1 }); ear.want = (ear.want + 1) % 3; ear.rest = 15; ear.told = 99; };
  /** Whoever keeps the last room, this is what beating them opens. */
  const won = (g: Game) => { if (!g.save.world.flags.rv_keeper) g.flag('rv_keeper'); echo.release('rv_heart', g); };
  echo.onStrike = (c, g) => { for (const e of g.enemies) if (!e.dead && e.asleep && Math.hypot(e.x - c.x, e.z - c.z) < 9.5) { e.rouse(); e.brain.alert(false); } const e = ear.e; if (e && !e.dead && e.engaged && ear.rest <= 0 && c.n === ear.want && Math.hypot(e.x - c.x, e.z - c.z) < 5.5) hear(g); };
  echo.onOpen = () => { vm.color.setHex(SAP).multiplyScalar(4); };
  const logic: Logic & { echo: Echo; ear: Ear } = { echo, ear,
    restore: f => echo.restore(f),
    enter: g => { st.arrive(g); echo.leave(g); Object.assign(ear, { e: g.enemies.find(e => e.def.id === 'warden') ?? null, want: 0, rest: 0, roots: 5, told: 0 }); if (ear.e) ear.hp = ear.e.hp; else if (g.save.world.defeated.includes('warden')) won(g); },
    update(dt, g) {
      echo.update(dt, g); st.catchFalls(g, -15); const e = ear.e; if (!e) return;
      // The vault hums the player's own last notes back when its keeper falls.
      if (e.dead) { ear.e = null; const T = [...echo.tune]; echo.drop(g); setTimeout(() => { if (g.world.zone === 'rootvault') won(g); }, 2600); T.forEach((n, i) => setTimeout(() => { if (g.world.zone !== 'rootvault') return; g.audio.play(`chime:${NOTES[n].hz}`, { x: ox + 49, y: -6, z: -5 }); vm.color.setHex(NOTES[n].color).multiplyScalar(3); echo.chimes.forEach(c => { if (c.n === n) c.lit = 1; }); }, 4600 + i * 620)); return; }
      ear.rest -= dt; const p = g.player, on = ear.rest <= 0; e.mood = on ? NOTES[ear.want].color : e.weakT > 0 ? 0xffffff : 0x40302a; const cut = e.hp < ear.hp - 1; ear.hp = e.hp; if (!e.engaged || p.dead) return;
      if (on && cut && echo.carry?.n === ear.want && e.distTo(p) < 7) return hear(g);
      if (on && (ear.told += dt) > 14 && ear.told < 90) { ear.told = 99; g.hud.speak('Its crown burns the colour of one note. Carry that note, and strike it.', 7); }
      // Below two thirds the ground joins in, but never while an axe is already on its way.
      if (e.hp < e.maxHp * 0.66 && e.stagger <= 0 && !e.attack && (ear.roots -= dt) <= 0) { ear.roots = 7.5; const x = p.x + p.velX * 0.25, z = p.z + p.velZ * 0.25, y = g.phys.groundAt(x, z); g.combat.mark(x, z, 2, 1.05, SAP); g.audio.play('warn', { x, y, z }); g.combat.later(1.05, () => { if (g.world.zone !== 'rootvault') return; spike(x, y, z); g.audio.play('slam', { x, y, z }); g.shake(0.25); if (!e.dead && Math.hypot(p.x - x, p.z - z) < 2 && p.y - y < 1.2) p.receive({ dmg: 19, crit: false, from: { x, z }, knock: 5, blow: 'heavy', heavy: true, attacker: e }); }); }
    },
    tick(dt, t) { echo.tick(dt, t); vm.color.lerp(beat.setHex(SAP).multiplyScalar(1.1 + 0.25 * Math.sin(t * 1.4)), Math.min(1, dt * 0.7)); if (spikes.visible) { up = Math.max(0, up - dt * 0.9); spikes.scale.y = Math.min(1, up * 2.4); spikes.visible = up > 0; } },
  };
  out.logic = logic; return yield* st.finish();
}
