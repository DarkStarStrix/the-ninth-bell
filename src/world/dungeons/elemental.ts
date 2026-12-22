import * as THREE from 'three';
import { lair, fangItem } from '../../data/fangs';
import { holds } from '../../data/voices';
import { RANKS, trialRank } from '../../progression/Trials';
import { Dragon } from '../../entities/Dragon';
import { bellGeo } from '../Buildings';
import { shrine } from '../Places';
import { MeshKit } from '../MeshKit';
import { gallery as dressGallery } from './Galleries';
import type { Game } from '../../core/Game';
import type { Built, Flags, Logic, Parts, Spawn } from './types';

type Rect = [number, number, number, number];
const sidesteps = [-1, 1];
const tau = Math.PI * 2;

/** The first two lairs are reached through existing dungeons. The latter pair
 * have an outer gallery, a sealed crossing, a keeper's hall and a rest bell. */
export function* buildLair({ def, b, phys }: Parts): Generator<void, Built> {
  const f = lair(def.id)!, X = f.ox, wind = f.bar === 0, thunder = f.bar === 1, choir = f.bar === 2, fire = f.bar === 3;
  const full = choir || fire, keeper = f.keeper, end = full ? 92 : 35;
  const stone = [0x775340, 0x625674, 0x456373, 0x5c4240][f.bar], light = [0xaa8a60, 0x9089ae, 0x7fa6b2, 0xa88063][f.bar];
  const dark = [0x45342a, 0x322c49, 0x1f384c, 0x37242a][f.bar], metal = fire ? 0xb57835 : 0xbda579;
  const k = new MeshKit(X), glow = new MeshKit(X + 1), spawns: Spawn[] = [], blocks: Rect[] = [];
  const block = (dx: number, z: number, w: number, d: number, h = 7, c = dark) => {
    const x = X + dx;
    k.box(x, -0.3, z, w, h + 0.3, d, c); k.box(x, h - 0.32, z, w + 0.1, 0.32, d + 0.1, light);
    phys.box(x, h * 0.5, z, w / 2, h * 0.5 + 0.5, d / 2);
    blocks.push([x - w / 2, z - d / 2, w, d]);
  };
  const arch = (w: number, z: number) => {
    for (const q of sidesteps) {
      const x = X + q * w;
      k.cyl(x, -0.35, z, 0.88, 0.54, 7, 8, stone);
      for (const y of [0, 5.8, 6.5]) k.cyl(x, y, z, 0.98, 0.95, 0.28, 8, metal);
      k.limb([[x, 6, z], [x - q * 0.5, 8, z], [X + q * w * 0.64, 9.4, z], [X, 10.7, z]], 0.68, 0.38, 8, light);
      phys.cylinder(x, 3, z, 0.84, 3.1);
    }
  };
  // Two gold inlays mark the wake distance and the rim. Keep the actual floor
  // slightly below y=0 so there is no lip between the landing and the ring.
  phys.box(X, -1.065, (end - 20) / 2, 20, 1, (end + 20) / 2);
  k.box(X, -1.2, (end - 20) / 2, 40, 1.16, end + 20, dark);
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const radius = Math.hypot(i,j), inlay = radius < 1.5 || Math.abs(radius - 4.3) < .48;
      k.box(X + 3 * i, -0.08, 3 * j, 2.98, 0.08, 2.98, inlay ? light : stone, { vary: 0.13 });
    }
  }
  for (let i = 0; i < 72; i++) {
    const a = i * tau / 72, dx = Math.sin(a), dz = Math.cos(a);
    for (const r of [5, 12.5, 18]) k.box(X + dx * r, 0.004, dz * r, r * 0.086, 0.009, 0.11, metal, { ry: a });
    if (dz > 0 && Math.abs(dx * 19) < 4.3) continue;
    const x = X + dx * 19, z = dz * 19;
    k.box(x, -0.25, z, 1.76, 1.4, 0.88, stone, { ry: a, jit: 0.065 });
    phys.box(x, 2.5, z, 0.9, 3, 0.48, a);
    if (i % 3) continue;
    if (wind) {
      const h = 14 + k.rnd() * 13;
      k.limb([[x, -1, z], [x + dx, 6, z + dz], [x + dx * 2.5, h * 0.8, z + dz * 2.5], [x + dx, h, z + dz]], 1.6, 0.52, 8, dark);
      for (let j = 0; j < 3; j++) k.rock(x + dx * j, h - j * 2, z + dz * j, 4.2, [0x6da677, 0x528459, 0x326455][j], { sy: 0.6 });
    } else if (fire) {
      k.cyl(x, 0, z, 1.4, 1.05, 14, 12, dark);
      for (let j = 0; j < 5; j++) k.cyl(x, 0.9 + j * 3, z, 1.48, 1.48, 0.38, 12, metal);
      glow.cyl(x, 14, z, 1.15, 0.1, 3 + k.rnd() * 6, 9, f.color, { jit: 0.18 });
    } else {
      const h = 6 + k.rnd() * 12;
      k.cyl(x, -1, z, 1.6, 1.15, h, 6, stone);
      k.cyl(x, h - 1, z, 1.15, 0.04, 4, 6, light);
      glow.cyl(x - dx * 1.15, 1, z - dz * 1.15, 0.3, 0.02, choir ? h * 0.7 : 2.4, 5, f.color);
    }
    if (i % 12 === 0) b.light(x - dx * 2, 3, z - dz * 2, f.color, 42, 18, { fire });
    if (i % 18 === 0) yield;
  }
  b.light(X, 6.8, 0, f.color, 100, 24, { flicker: thunder });
  b.thing('focus', 'heart', X, 1, 0);
  // Landing, return passage, a rest shrine and a separate plinth for rematches.
  for (const q of sidesteps) {
    block(q * 14.6, 20, 10.8, 6);
    block(q * 11.6, 27.5, 5, 9);
    block(q * 6.5, 18.8, 6, 2.2);
  }
  arch(3.95, 18.8);
  for (let z = 20; z < end; z += 2) {
    for (let x = -18; x <= 18; x += 4) {
      // Unbroken aisle with quiet paving. Repeating cross-stripes read as steps.
      const mat = Math.abs(x) === 2 ? (fire ? 0x765245 : choir ? 0x567c86 : light) : stone;
      k.box(X + x, -0.065, z + 0.5, 3.97, 0.064, 1.975, mat, { vary: 0.13 });
    }
    for (const q of sidesteps) glow.box(X + q * 2.4, 0.004, z + 0.5, 0.05, 0.008, 1.7, f.color);
  }
  shrine(b, def.bell!, X - 6, 25, 0);
  k.cyl(X + 4, -0.14, 21, 1.4, 1.1, 1, 8, metal);
  glow.cyl(X + 4, 0.85, 21, 0.75, 0.75, 0.07, 8, f.color);
  phys.cylinder(X + 4, 0.4, 21, 1.1, 0.5);
  const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.39), new THREE.MeshBasicMaterial({ color: f.color }));
  jewel.position.set(X + 4, 1.55, 21); b.dynamic.add(jewel);
  block(0, end + 0.4, 40, 1, 6);
  arch(3, end - 0.45);
  glow.box(X, 0, end - 0.18, 4, 5.9, 0.11, f.color); b.light(X, 3, end - 2, f.color, 20, 11);
  b.thing('portal', 'exit_' + def.id, X, 1.4, end - 1.2, 2.7, { data: def.from ?? 'vale',
    label: () => wind ? 'Return to the Rootvault' : thunder ? 'Return to Deepdelve' : 'Return to the Vale' });
  yield;

  let game: Game;
  const gate = (z: number, width: number) => {
    const frame = new MeshKit(X + z);
    for (let i = -width; i <= width; i++) frame.cyl(i, 0, 0, 0.085, 0.085, 6, 8, metal);
    for (const h of [0.4, 3, 5.7]) frame.box(0, h, 0, width * 2 + 0.4, 0.2, 0.25, light);
    const obj = new THREE.Mesh(frame.build(), b.kitMat);
    obj.position.set(X, 0, z); b.dynamic.add(obj);
    let col: ReturnType<typeof phys.box> | null = null;
    return (shut: boolean) => {
      if (shut === !!col) { obj.visible = shut; return; }
      obj.visible = shut;
      if (col) { phys.remove(col); col = null; }
      else col = phys.box(X, 3, z, width + 0.25, 3.2, 0.2);
      phys.step();
      if (game?.world.here?.id === f.zone) game.world.refreshNav(X, z);
    };
  };
  const sealRing = gate(18.8, 4), gallery = full ? gate(61, 4) : null, sanctum = full ? gate(32, 4) : null;
  const keys = [f.zone + '_west', f.zone + '_east'];
  const ready = (flags: Flags) => keys.every(key => !!flags[key]);
  const seen = (g: Game) => holds(g.save.player, fangItem(f));
  const bells: THREE.Mesh[] = [];
  if (full) {
    // A crossing with two side chambers. Flooded arches in the Choir, ventilated
    // casting lanes and great bronze moulds in the Foundry.
    yield* dressGallery(b,k,glow,X,choir);
    for (const q of sidesteps) {
      block(q * 19.8, 61.5, 1, 61, 11);
      for (const z of [32, 61]) {
        block(q * 12, z, 16, 1.6, 9, stone);
        // Include the organ case / furnace face in both camera and map collision.
        const x = X + q * (choir ? 8.42 : 9.78);
        const w = choir ? 7.1 : 10.64, d = choir ? 0.88 : 1.3;
        phys.box(x, 3.8, z + .8 + d/2, w/2, 4, d/2);
        blocks.push([x-w/2, z+.8, w, d]);
      }
      for (const z of [35, 44, 53, 65, 74, 85]) {
        const dx = q * 17.4, x = X + dx;
        k.cyl(x, 0, z, 1.25, 0.88, 12, 10, dark); phys.cylinder(x, 5, z, 1.2, 5.3);
        for (let i = 0; i < 5; i++) {
          const xx = x + (i - 2) * 0.48;
          const h = 4.2 + 0.65 * Math.abs(i - 2);
          k.cyl(xx, 0.2, z - 1.2, 0.21, 0.21, h, 7, metal);
          glow.cyl(xx, h + 0.2, z - 1.2, 0.22, 0.22, 0.1, 7, f.color);
        }
      }
      // Massive pillars separate the two transepts and break archer sight lines.
      block(q * 8.5, 71, 2.3, choir ? 10 : 6, 10, stone);
      block(q * 8.5, 84, fire ? 5 : 2.3, 4, 10, stone);
      for (const z of [39, 55]) block(q * (choir ? 10 : 12), z, 3, 3, 9, stone);
      for (const z of [40, 50, 68, 83]) {
        glow.box(X + q * 14.8, 0.015, z, 0.7, 0.016, 7.8, fire ? 0xee5512 : 0x397e9a);
        b.light(X + q * 12, 2.7, z, f.color, 21, 14, { fire });
      }
    }
    // Set the pages on the approach faces of the piers, clear of the two levers.
    if (choir) {
      b.plaque('r_ch_rota', X - 8.5, 86.07);
      b.plaque('r_ch_score', X + 10, 56.57);
    } else {
      b.plaque('r_fo_day', X - 8.5, 86.07);
      b.plaque('r_fo_mould', X + 8.5, 86.07);
      b.plaque('r_fo_smith', X - 12, 56.57);
    }
    for (const z of [32, 61, 80]) arch(z === 80 ? 8.5 : 4.2, z);
    for (let j = 0; j < 6; j++) {
      const x = X + (j % 2 ? 1 : -1) * (j < 2 ? 9 : 12.5), z = [42, 42, 54, 54, 82, 82][j], h = 7 + j % 3;
      const bell = new THREE.Mesh(bellGeo(fire ? 2.3 : 1.5), new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.38, metalness: 0.68, emissive: f.color, emissiveIntensity: 0.14 }));
      bell.position.set(x, h, z); b.dynamic.add(bell); bells.push(bell);
      k.cyl(x, h, z, 0.16, 0.16, 11, 6, metal);
    }
    for (const [i, sign] of sidesteps.entries()) {
      const x = X + sign * 14, z = fire ? (i ? 68 : 79) : 78;
      k.cyl(x, -0.05, z, 1.3, 0.75, 1.2, 8, stone); phys.cylinder(x, 0.55, z, 0.96, 0.65);
      const key = keys[i], gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.52), new THREE.MeshStandardMaterial({
        color: f.color, emissive: f.color, emissiveIntensity: 0.72, roughness: 0.25 }));
      gem.position.set(x, 1.9, z); b.dynamic.add(gem); bells.push(gem);
      b.light(x, 2.4, z, f.color, 32, 10);
      const verb = choir ? (i ? 'Sound the high pipe' : 'Sound the low pipe') : (i ? 'Douse the eastern mould' : 'Vent the western furnace');
      b.thing('use', key, x, 1.4, z, 2.7, {
        label: () => game && !game.save.world.flags[key] ? verb : null,
        use: () => {
          const w = game.save.world;
          if (w.flags[key]) return;
          if (choir && i && !w.flags[keys[0]]) {
            game.audio.play('deny'); game.hud.hint('The high pipe needs a bass note. Start west, at the low pipe.', 5); return;
          }
          game.flag(key); game.audio.play(choir ? (i ? 'chime:523' : 'chime:262') : 'bellshrine', gem.position);
          game.player.gesture('Interact', 0.75);
          game.world.particles.emit({ x, y: 1.8, z, n: 44, up: 2.6, vel: 3, life: 1.4, size: 0.14, color: f.color, glow: 1 });
          const open = ready(w.flags);
          if (open) { gallery!(false); game.shake(0.3); }
          game.hud.hint(open ? (fire ? 'The bronze has cooled. Orra is waiting through the north gate.' : 'Both pipes are singing. The Precentor waits beyond the north gate.') :
            choir ? 'Now answer on the high pipe, to the east.' : i ? 'Vent the furnace to the west.' : 'The last mould is to the east.', 6);
          game.autosave();
        }
      });
      spawns.push({ type: fire ? 'orc' : 'naiad', group: key, x: x - sign * 2, z: z - 2, r: 2, notFlag: key });
    }
    spawns.push({ type: keeper, unique: keeper, group: keeper, x: X, z: 44, r: 5 });
    b.thing('focus', keeper, X, 1, 44);
    b.thing('use', 'crossing_' + f.zone, X, 1.5, 62, 3.5, {
      label: () => game && !ready(game.save.world.flags) ? 'Read the gate' : null,
      use: () => game.hud.hint(choir ? 'The low voice leads. The high follows. Seek the two crystals in the side aisles.' : 'Vent west and douse east. Both moulds must be cold.', 6)
    });
    // A quick way out, on the far side of both gates.
    b.thing('portal', 'lift_' + f.zone, X + 6, 1.4, 29, 2.2, { data: 'vale', label: () => 'Return to the Vale by the service lift' });
    glow.cyl(X + 6, 0.01, 29, 1.45, 1.45, 0.025, 16, f.color);
    yield;
  }
  if (!full) for (const q of sidesteps) block(q * 11.6, 33.5, 5, 3.4);
  b.kit(k); b.kit(glow, 0, 0, 0, 0, b.glowMat);

  let dragon: Dragon | undefined, locked = false;
  const won = (g: Game) => !full || g.save.world.defeated.includes(keeper) || seen(g);
  const call = (g: Game) => {
    if (dragon || !won(g) || seen(g)) return;
    dragon = g.spawner.callFang(f);
  };
  b.thing('use', 'trial_' + f.zone, X + 4, 1.4, 21, 2.6, {
    label: () => {
      if (!game || !seen(game) || (dragon && !dragon.dead)) return null;
      const p = game.save.player, rank = trialRank(p, f.id), t = p.trials[f.id]?.best[rank - 1];
      return 'Bell Trial · ' + f.name + ' · ' + RANKS[rank - 1] + (t ? ' · best ' + t.toFixed(1) + 's' : '');
    },
    use: () => {
      if (!seen(game) || (dragon && !dragon.dead)) return;
      if (game.combat.inCombat > 0) return game.warn('Wait until the fight is over.');
      const rank = trialRank(game.save.player, f.id);
      dragon = game.spawner.callFang(f, rank);
      if (dragon) { game.audio.play('bellshrine'); game.hud.hint('Bell Trial · ' + RANKS[rank - 1] + '<br>' + f.tactic + '<br>Cross the gold ring to begin. Rest to withdraw.', 5); }
    },
  });

  const logic: Logic = {
    restore(flags) {
      gallery?.(!ready(flags)); sanctum?.(!flags[keeper + '_open']); sealRing(false);
    },
    enter(g) {
      game = g; locked = false; sealRing(false); dragon = undefined;
      if (full && seen(g)) for (const key of keys) g.save.world.flags[key] = 1;
      gallery?.(!ready(g.save.world.flags)); sanctum?.(!won(g));
      if (full && !ready(g.save.world.flags)) {
        g.hud.hint(choir ? 'Find the two pipes in the aisles. The low note leads, the high follows.' :
          'Vent the furnace in the west aisle. Cool the mould in the east.', 7);
      }
      if (g.player.z < 36) call(g); jewel.visible = seen(g);
    },
    tick(dt, t, flags) {
      jewel.rotation.y += dt; jewel.position.y = 1.55 + 0.09 * Math.sin(t * 2);
      for (const [i, m] of bells.entries()) {
        if (i < 6) m.rotation.z = Math.sin(t + i * 3.1) * 0.05;
        else { m.rotation.y += dt; m.visible = !flags[keys[i - 6]]; }
      }
    },
    update(_dt, g) {
      if (full && !g.save.world.flags[keeper + '_open'] && won(g)) {
        g.flag(keeper + '_open'); sanctum!(false);
        g.hud.hint('The keeper has fallen. Rest at the bell before facing ' + f.name + '.', 6);
      }
      // Leave the expensive skinned rig asleep until the player is through the gallery.
      if (!dragon && g.player.z < 36) call(g);
      if (!dragon) return;
      const active = dragon.engaged && !dragon.dead;
      if (locked !== active && (!active || g.player.z < 16)) { sealRing(active); locked = active; }
      for (const line of dragon.says.splice(0)) if (typeof line === 'string') g.hud.hint(line, 5);
      jewel.visible = dragon.dead;
    }
  };
  const solid = (x: number, z: number) => {
    if (z < 18 && Math.hypot(x - X, z) > 18.25 && !(z > 16 && Math.abs(x - X) < 3.5)) return true;
    if (Math.abs(x - X) > (z < 32 || !full ? 9 : 19) && z >= 18 || z > end - 0.65) return true;
    return blocks.some(([bx, bz, w, d]) => x >= bx && x <= bx + w && z >= bz && z <= bz + d);
  };
  return {
    def, id: def.id, ox: X, oz: 0, b, entry: [X, end - 4, Math.PI], spawns, boss: [X, 0], parts: {}, cols: {},
    area: [X - 24, -24, 48, end + 28], solid, logic,
    plan(c) {
      c.fillStyle = choir ? '#688b9a' : fire ? '#905544' : wind ? '#88775b' : '#736987';
      c.beginPath(); c.arc(X, 0, 18.5, 0, tau); c.fill(); c.fillRect(X - 9, 17, 18, end - 17);
      if (full) c.fillRect(X - 19, 32, 38, end - 32);
      c.fillStyle = '#241d2a';
      for (const r of blocks) c.fillRect(...r);
      c.strokeStyle = '#e3be69'; c.lineWidth = 0.36; c.beginPath(); c.arc(X, 0, 12.5, 0, tau); c.stroke();
    }
  };
}
