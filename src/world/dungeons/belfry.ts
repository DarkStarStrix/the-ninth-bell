import { canSummon, missingFangs, FANGS } from '../../data/fangs';
import * as THREE from 'three';
import { MeshKit } from '../MeshKit';
import { bellGeo } from '../Buildings';
import { ARENA, BARS, KINRYU } from '../../data/kinryu';
import { DRAGON_LINES } from '../../data/dialogue';
import { Dragon } from '../../entities/Dragon';
import { damp } from '../../core/math';
import type { Game } from '../../core/Game';
import type { Built, Logic, Parts } from './types';

const { x: X, y: Y, z: Z, r: R } = ARENA, PALE = 0xb9b0a2, MID = 0xa1988c, DARK = 0x6f6961, BRONZE = 0xb07a35;
/** The landing where the stair comes up, on the south side: half width, and how far it runs. */
const LAND = { w: 4.2, z0: R - 1.2, z1: 26.5 };
const inLand = (x: number, z: number) => Math.abs(x - X) < LAND.w && z - Z > LAND.z0 && z - Z < LAND.z1;
/** One great round floor in the open sky, on top of the Keep, with the bell hung over the middle of it. */
export function buildBelfry({ def, b, phys }: Parts): Built {
  const k = new MeshKit(901), top = (r: number, a: number): [number, number] => [X + Math.sin(a) * r, Z + Math.cos(a) * r];
  const ring = (r0: number, r1: number, n: number, y: number, col: number, vary: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319 + 0.012 / r1, c = ((i + 1) / n) * 6.28319 - 0.012 / r1, p = (r: number, t: number): [number, number, number] => { const [x, z] = top(r, t); return [x, y, z]; }; k.quad(p(r0, a), p(r1, a), p(r1, c), p(r0, c), col, vary); } };
  // Paving in rings. Two inlaid circles give the eye its distances.
  k.cyl(X, Y - 0.9, Z, R + 0.55, R + 0.55, 0.86, 96, DARK); k.cyl(X, Y - 0.05, Z, 1.3, 1.3, 0.055, 28, BRONZE);
  for (let r = 1.3, j = 0; r < R - 0.01; j++) { const inlay = [5.7, 11.6].some(q => Math.abs(r - q) < 0.01), w = inlay ? 0.3 : Math.min(1.5, (r < 5.69 ? 5.7 : r < 11.59 ? 11.6 : R) - r); ring(r + 0.015, r + w - 0.015, Math.max(12, Math.round(r * (inlay ? 5 : 3.1))), Y + (inlay ? 0.004 : 0), inlay ? BRONZE : j % 2 ? PALE : MID, inlay ? 0.12 : 0.09); r += w; }
  // The kerb: low, uneven, and nothing beyond it.
  for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.28319, [x, z] = top(R + 0.15, a), h = [0.42, 0.34, 0.5, 0.18, 0.4][(i * 7) % 5]; if (Math.abs(x - X) < LAND.w - 0.2 && z > Z) continue; k.box(x, Y - 0.1, z, 1.68, h, 0.62, i % 9 === 4 ? DARK : MID, { ry: a, jit: 0.05, vary: 0.1 }); }
  // Under it the stone draws in to the tower of the Keep, over a ring of corbels.
  for (const [y0, y1, r0, r1, c] of [[-6, -0.9, 15.4, 18.5, MID], [-13, -6, 9.5, 15.4, DARK], [-23, -13, 8.6, 9.5, DARK]]) k.cyl(X, Y + y0, Z, r0, r1, y1 - y0, 48, c, { cap: false, vary: 0.09, jit: 0.015 });
  for (let i = 0; i < 32; i++) { const a = (i / 32) * 6.28319, [x, z] = top(16.9, a); k.box(x, Y - 5.4, z, 0.9, 4.4, 1.5, PALE, { ry: a, taper: -0.12, jit: 0.04, vary: 0.1 }); }
  // Four piers stand outside the floor and lean in to carry the bell.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, P = (r: number, y: number): [number, number, number] => { const [x, z] = top(r, a); return [x, Y + y, z]; }, [x, z] = top(20.6, a), [fx, fz] = top(18.9, a);
    k.box(x, Y - 9, z, 2.6, 16, 2.6, MID, { ry: a, taper: 0.08, jit: 0.05 }); k.box(x, Y + 6.8, z, 3, 0.7, 3, PALE, { ry: a }); k.box(x, Y - 0.2, z, 3.4, 0.6, 3.4, DARK, { ry: a });
    k.limb([P(20.6, 7), P(20.2, 14), P(17.2, 20.5), P(11, 25), P(3, 27)], 1.15, 0.7, 9, MID); k.limb([P(19.6, 7.4), P(18.9, 12), P(15.8, 17.6), P(10.4, 21.6)], 0.34, 0.2, 6, 0x5a4630);
    k.cyl(fx, Y - 0.6, fz, 0.7, 0.55, 1.5, 10, DARK); k.cyl(fx, Y + 0.9, fz, 0.5, 0.85, 0.35, 12, BRONZE); b.light(fx, Y + 2, fz, 0xffa050, 24, 19, { fire: true });
  }
  k.cyl(X, Y + 26, Z, 3.4, 2.2, 1.8, 16, DARK); k.cyl(X, Y + 27.8, Z, 2.4, 0.05, 6, 12, 0x3a3f54, { cap: false }); k.cyl(X, Y + 33.6, Z, 0.1, 0.03, 3, 5, BRONZE); k.cyl(X, Y + 24.6, Z, 0.28, 0.28, 1.6, 8, 0x3b332c);
  // The landing: up out of the tower, a small bell, and a gate that closes behind whoever goes through.
  k.box(X, Y - 0.61, Z + (LAND.z0 + LAND.z1) / 2 + 0.6, LAND.w * 2 + 0.6, 0.6, LAND.z1 - LAND.z0 - 0.6, DARK); k.box(X, Y - 9, Z + LAND.z1 - 4.4, 7.4, 8.4, 8, DARK, { taper: -0.1 });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) k.box(X - 3.4 + j * 1.7, Y - 0.12, Z + LAND.z0 + 2.3 + i * 1.45, 1.66, 0.12, 1.4, (i + j) % 2 ? PALE : MID, { vary: 0.08 });
  for (const q of [-1, 1]) { for (let i = 0; i < 5; i++) k.box(X + q * (LAND.w + 0.1), Y - 0.1, Z + R + 1.2 + i * 1.65, 0.6, i % 2 ? 1 : 0.8, 1.6, MID, { jit: 0.05 }); k.box(X + q * 2.1, Y, Z + LAND.z1 - 0.3, 1.1, 4.2, 1.3, MID, { jit: 0.04 }); k.box(X + q * 3.4, Y, Z + LAND.z1 - 0.3, 1.7, 2.6, 1.2, DARK, { jit: 0.05 }); phys.box(X + q * 3, Y + 2, Z + LAND.z1 - 0.3, 1.5, 2.5, 0.7); phys.box(X + q * (LAND.w + 0.2), Y + 1.5, Z + 22.4, 0.3, 2, 4.2); }
  k.box(X, Y + 4, Z + LAND.z1 - 0.3, 5.6, 0.9, 1.5, PALE, { jit: 0.04 }); k.box(X, Y, Z + LAND.z1, 3.1, 4, 0.3, 0x14121a); phys.box(X, Y + 2, Z + LAND.z1 + 0.1, 1.7, 2.4, 0.3); b.light(X, Y + 3, Z + LAND.z1 - 2.2, 0xffb765, 20, 13, {});
  // The analytic floor holds feet at Y. Keep both slabs below the controller's
  // contact offset so their overlap cannot catch a capsule crossing the landing.
  const slabY = Y - 1 - 0.06;
  phys.cylinder(X, slabY, Z, R + 0.4, 1);
  phys.box(X, slabY, Z + (LAND.z0 + LAND.z1) / 2 + 0.3, LAND.w + 0.3, 1, (LAND.z1 - LAND.z0) / 2 + 0.6);
  b.kit(k); b.thing('portal', 'exit_belfry', X, Y + 1.3, Z + LAND.z1 - 1.4, 2, { data: 'undercroft', label: () => 'Go back down into the Keep' });
  const bronze = (e: number, i: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.75, emissive: e, emissiveIntensity: i }), rest = new MeshKit(902), bx = X - 2.6, bz = Z + 23.4;
  for (const q of [-1, 1]) { rest.box(bx, Y, bz + q * 0.95, 0.24, 2.7, 0.24, 0x5b4632); phys.cylinder(bx, Y + 1.3, bz + q * 0.95, 0.18, 1.4); } rest.box(bx, Y + 2.7, bz, 0.3, 0.26, 2.5, 0x5b4632); rest.cyl(bx, Y, bz, 1.2, 1.15, 0.08, 14, PALE); b.kit(rest);
  const small = new THREE.Mesh(bellGeo(0.6), bronze(0x3a2208, 0.8)); small.position.set(bx, Y + 2.62, bz); small.castShadow = true; b.dynamic.add(small); b.thing('bell', def.bell!, bx, Y + 1.2, bz, 2.4, { obj: small });
  const ninth = new THREE.Group(), big = new THREE.Mesh(bellGeo(3.7), bronze(0x6a4210, 0.7)); big.castShadow = true; ninth.add(big); ninth.position.set(X, Y + 24.9, Z); b.dynamic.add(ninth);
  // The visible bell hangs high above the player's reach. Listen from the floor below.
  b.thing('ninth', 'ninth_belfry', X, Y + 1.4, Z, 4.2);
  const gate = new THREE.Group(), gk = new MeshKit(903); for (let i = 0; i < 9; i++) gk.cyl(-3.6 + i * 0.9, 0, 0, 0.07, 0.05, 3, 6, BRONZE); for (const y of [0.35, 1.5, 2.6]) gk.box(0, y, 0, 7.6, 0.12, 0.12, BRONZE);
  const gm = new THREE.Mesh(gk.build(), b.kitMat); gm.castShadow = true; gate.add(gm); gate.position.set(X, Y - 3.4, Z + R + 0.5); b.dynamic.add(gate);

  let shut = 0, wall: ReturnType<typeof phys.box> | null = null, hours = BARS[0].hours, told = false, sky = -1; const safe = { x: X, z: Z + 22, yaw: Math.PI };
  const beast = (g: Game) => g.enemies.find((e): e is Dragon => e instanceof Dragon), open = () => { if (wall) { phys.remove(wall); wall = null; phys.step(); } shut = 0; };
  // The four sockets answer together. Nothing in the landing, including the
  // rest bell, starts the fight until somebody chooses to play this chord.
  let game: Game;
  const altar = new MeshKit(905), sx = X + 2.48, sz = Z + 20.7;
  altar.cyl(sx, Y, sz, 1.12, 0.82, 0.84, 12, DARK);
  altar.cyl(sx, Y + 0.84, sz, 1.06, 1.06, 0.12, 12, BRONZE); b.kit(altar);
  phys.cylinder(sx, Y + 0.44, sz, 0.9, 0.5);
  const sockets = FANGS.map((f, i) => {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24), new THREE.MeshBasicMaterial({ color: f.color }));
    gem.position.set(sx + Math.sin(i * 1.571) * 0.58, Y + 1.2, sz + Math.cos(i * 1.571) * 0.58);
    b.dynamic.add(gem); return gem;
  });
  b.thing('use', 'summon_kinryu', sx, Y + 1.2, sz, 2.55, {
    label: () => !game || beast(game) ? null : 'Sound the Four Fangs · Summon Kinryū',
    use: () => {
      if (beast(game)) return;
      if (!canSummon(game.save)) {
        const missing = missingFangs(game.save).map(f => f.label).join(', ');
        return game.warn(missing ? 'Missing Fangs · ' + missing : 'First hear what Idony wants.');
      }
      game.flag('summoned'); game.player.gesture('Interact', 0.82); game.spawner.spawnKinryu(false);
      game.audio.play('bellshrine'); game.shake(0.38);
      for (const [i, gem] of sockets.entries()) {
        game.audio.play('chime:' + BARS[i].note, gem.position);
        game.world.particles.emit({ ...gem.position, n: 44, vel: 3.5, up: 5, life: 2.5, size: 0.2, color: FANGS[i].color, glow: 1 });
      }
      game.hud.hint('Four voices, one throat. Walk inside the gold ring.', 6);
      game.autosave();
    },
  });
  const logic: Logic = {
    enter(g) {
      game = g;
      const missing = missingFangs(g.save);
      sockets.forEach((gem, i) => { gem.visible = !missing.includes(FANGS[i]); });
      sky = -1; open(); safe.x = X; safe.z = Z + 22; const w = g.save.world, was = w.defeated.includes(KINRYU.id); told = !!(w.flags[KINRYU.calmFlag] || w.flags.ending); if (!beast(g)) {
        if (was) g.spawner.spawnKinryu(true);
        else if (w.flags.summoned && canSummon(g.save)) g.spawner.spawnKinryu(false);
        else g.hud.hint('Rest on the left. Sound the Four Fangs on the right.', 6);
      } hours = beast(g)?.dead ? 6.35 : BARS[0].hours; },
    tick(dt, t) { sockets.forEach((gem, i) => { gem.position.y = Y + 1.34 + 0.08 * Math.sin(t * 2 + i); gem.rotation.y = t; }); gate.position.y = damp(gate.position.y, Y - 3.4 + shut * 3.4, 5, dt); ninth.rotation.z = Math.sin(t * 0.5) * 0.012; },
    update(dt, g) {
      const d = beast(g), p = g.player, W = g.world.weather; if (!d) return; const on = d.engaged && !d.dead, i = d.dead ? 9 : d.bar;
      if (i !== sky) { sky = i; const B = BARS[i]; W.set(B ? B.weather : 'clear', 900); W.gust = B ? B.gust : 0; }
      let turn = ((d.dead ? 6.35 : BARS[d.bar].hours) - hours) % 24; if (turn > 12) turn -= 24; if (turn < -12) turn += 24; hours = (hours + turn * (1 - Math.exp(-dt * 0.42)) + 24) % 24;
      // The way out closes once it wakes, but never on someone still standing in it.
      if (on && !wall && Math.hypot(p.x - X, p.z - Z) < R - 1.4) { shut = 1; wall = phys.box(X, Y + 2.5, Z + R + 0.5, LAND.w, 4, 0.3); phys.step(); } else if (!on && wall) open();
      for (const s of d.says.splice(0)) { const l = typeof s === 'number' ? DRAGON_LINES[s] : null; if (typeof s === 'string') g.hud.hint(s, 5); else if (l) g.hud.hint(`<b>${l.who}</b><br>${l.text}`, 6); }
      if (d.dead && !told && d.deadT > KINRYU.calmAfter) { told = true; g.flag(KINRYU.calmFlag); }
      if (p.body.grounded && p.y > Y - 0.5 && (inLand(p.x, p.z) || Math.hypot(p.x - X, p.z - Z) < R - 2.5)) { safe.x = p.x; safe.z = p.z; safe.yaw = Math.atan2(X - p.x, Z - p.z); }
      if (p.y < Y - 7 && !p.dead) void g.slip(safe.x, safe.z, safe.yaw);
    },
    sky: () => ({ hours }),
  };
  const solid = (x: number, z: number) => Math.hypot(x - X, z - Z) > R - 0.6 && !(Math.abs(x - X) < LAND.w - 0.7 && z - Z > 0 && z - Z < LAND.z1 - 1.4);
  return {
    def, id: def.id, ox: X, oz: Z, b, entry: [X, Z + 21.6, Math.PI], spawns: [], boss: [X, Z], parts: { ninth, gate }, cols: {}, area: [X - 60, Z - 60, 120, 120], solid,
    floor: (x, z) => (Math.hypot(x - X, z - Z) < R + 0.35 || inLand(x, z) ? Y : Y - 60), logic,
    plan: c => { c.fillStyle = '#8b8398'; c.beginPath(); c.arc(X, Z, R, 0, 7); c.fill(); c.fillRect(X - LAND.w, Z + LAND.z0, LAND.w * 2, LAND.z1 - LAND.z0); c.strokeStyle = '#d8a452'; c.lineWidth = 0.3; for (const r of [5.8, 11.7]) { c.beginPath(); c.arc(X, Z, r, 0, 7); c.stroke(); } c.strokeStyle = '#d6cdbd'; c.lineWidth = 0.6; c.beginPath(); c.arc(X, Z, R, 0, 7); c.stroke(); },
  };
}
