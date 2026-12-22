import * as THREE from 'three';
import type { Ctx } from '../core/Ctx';
import { clamp, damp, dampAngle, lerp } from '../core/math';
/** How far the view swings round a locked-on fighter, in radians, so that a foe up close stands beside Alaric on screen and not behind his head.
 *  Only the view turns: `yaw`, which steering uses, still points at the foe. */
export const lockOrbit = (dist: number) => 0.52 * clamp((5.5 - dist) / 3);
/** How much of that swing to keep, given the share of the camera's distance that is free there. A tree or wall behind would push the view into Alaric's back. */
export const lockRoom = (free: number) => clamp((free - 0.55) / 0.35);
/** Over-the-shoulder camera with collision, lock-on framing, aim zoom and trauma-based shake. */
export class CameraController {
  readonly cam = new THREE.PerspectiveCamera(58, 1, 0.08, 1500); yaw = Math.PI; pitch = 0.16; private dist = 4.6; private want = 4.6; private cur = 4.6; private focus = new THREE.Vector3(); private trauma = 0; private side = 0.55; private orbit = 0; private fov = 58; private manual = 0; cine: { pos: THREE.Vector3; look: THREE.Vector3; k: number } | null = null; private cineK = 0;
  private floorTilt = 0;
  constructor() { this.cam.layers.enable(1); }
  /** A hard cut must not blend through kilometres of scenery on a paused frame. */
  cut(shot: CameraController['cine']) {
    this.cine = shot; this.cineK = shot ? 1 : 0; this.trauma = 0; this.manual = 0;
  }
  get playerLooking() { return this.manual > 0; }
  shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }
  snap(x: number, y: number, z: number, yaw: number) { this.focus.set(x, y + 1.55, z); this.yaw = yaw; this.pitch = 0.12; this.cur = this.dist; this.orbit = 0; this.floorTilt = 0; }
  look(dx: number, dy: number, wheel: number, c: Ctx) { const s = 0.0023 * c.settings.sensitivity * (c.player.aiming ? 0.6 : 1); if (dx || dy) this.manual = 1.2; this.yaw -= dx * s; this.pitch = clamp(this.pitch + dy * s * (c.settings.invertY ? -1 : 1), -0.85, 1.25); this.want = clamp(this.want + wheel * 0.55, 2.3, 9); }
  update(dt: number, c: Ctx, target: THREE.Vector3) {
    const p = c.player, L = c.combat.lock, inside = c.world.zone !== 'vale'; this.manual -= dt; if (L) { const y = Math.atan2(L.x - p.x, L.z - p.z); this.yaw = dampAngle(this.yaw, y, this.manual > 0 ? 1.5 : L.def.kind === 'dragon' ? 3.2 : 7, dt); const h = L.y + L.height * 0.5 - (p.y + 1.4), d = p.distTo(L); this.pitch = damp(this.pitch, clamp(0.2 - Math.atan2(h, d) * 0.6, L.def.kind === 'dragon' ? -0.3 : -0.4, 0.6), 4, dt); }
    // Free look needs the same room as lock-on when a dragon crosses the lens.
    // Leave steering, shoulder choice, the wheel and the collision sweep intact.
    const aim = p.aiming, f = this.focus;
    const dragon = !aim && (L ? L.def.kind === 'dragon' :
      c.enemies.some(e => e.active && e.engaged && !e.dead && e.def.kind === 'dragon'));
    // Pitch the lens towards the lake bed as the swimmer reaches it. The
    // mouse angle itself stays untouched on descent and on return to land.
    const bottom = p.submerged && !L && !aim ? clamp(1 - (p.y - c.phys.groundAt(p.x, p.z) - .45) / 2.5) : 0;
    this.floorTilt = damp(this.floorTilt, bottom * .43, 4, dt);
    const tall = p.swimming ? 1.1 : dragon ? 2.06 : 1.55;
    f.x = damp(f.x, target.x, 18, dt);
    f.z = damp(f.z, target.z, 18, dt);
    f.y = damp(f.y, target.y + tall, 11, dt);
    const room = dragon ? 3 : L && L.def.scale > 1.5 ? 2 : 0;
    this.dist = damp(this.dist, aim ? 2.1 : (this.want + room) * (inside ? 0.9 : 1), 7, dt);
    this.side = damp(this.side, aim ? 0.75 : p.submerged ? 1.15 : L?.def.kind === 'dragon' ? 1.75 : L ? 0.7 : 0.42, 6, dt);
    let orb = L && !aim && L.def.kind !== 'dragon' ? lockOrbit(p.distTo(L)) : 0; if (orb > 0.02) { const q = this.yaw + orb, l = Math.cos(this.pitch); orb *= lockRoom(c.phys.sweep(f.x, f.y, f.z, -Math.sin(q) * l, Math.sin(this.pitch), -Math.cos(q) * l, 0.22, this.dist) / this.dist); } this.orbit = damp(this.orbit, orb, 3, dt);
    const vy = this.yaw + this.orbit, forwardX = Math.sin(vy), forwardZ = Math.cos(vy);
    const rx = -forwardZ, rz = forwardX;
    const sw = c.phys.sweep(f.x, f.y, f.z, rx, 0, rz, 0.18, this.side);
    const sd = Math.min(this.side, Math.max(0, sw - 0.02));
    const ox = f.x + rx * sd, oy = f.y, oz = f.z + rz * sd;
    // On a steep descent the usual sweep can push the camera inside the
    // character. Lift the boom just enough to clear the nearby bank, then
    // apply the existing wall and floor tests along the new line.
    let pitch = Math.min(1.25, this.pitch + this.floorTilt);
    if (!inside && !L && !aim && !p.swimming && !this.cine) {
      let grade = 0;
      for (let r = .4; r <= Math.min(2.4, this.dist); r += .4) {
        const ground = c.phys.groundAt(ox - forwardX * r, oz - forwardZ * r);
        grade = Math.max(grade, (ground + .36 - oy) / r);
      }
      // Blend in on shallow ground so a player looking up sees no jump.
      const lift = Math.min(1.25, Math.atan(grade));
      if (lift > pitch) pitch = lerp(pitch, lift, clamp(grade * 4));
    }
    const cp = Math.cos(pitch), fx = forwardX * cp, fy = -Math.sin(pitch), fz = forwardZ * cp;
    let d = c.phys.sweep(ox, oy, oz, -fx, -fy, -fz, 0.22, this.dist); d = Math.min(d, this.dist); if (c.world.here?.def.bulge) { const e = c.phys.sweep(ox, oy, oz, -fx, -fy, -fz, 0.5, this.dist); if (e > 0.6) d = Math.min(d, e); } // cave walls bulge past their colliders
    const roof = c.world.here?.roof; for (let t = 0.4; t <= d; t += 0.3) if (c.phys.groundAt(ox - fx * t, oz - fz * t) + 0.28 > oy - fy * t || (roof && roof(ox - fx * t, oz - fz * t) - 0.35 < oy - fy * t)) { d = Math.max(0.4, t - 0.3); break; } this.cur = d < this.cur ? damp(this.cur, d, 30, dt) : damp(this.cur, d, 4, dt); this.cur = Math.min(this.cur, d + 0.15); const pos = this.cam.position; pos.set(ox - fx * this.cur, oy - fy * this.cur, oz - fz * this.cur); const g = c.phys.groundAt(pos.x, pos.z) + 0.25; if (pos.y < g) pos.y = g; if (!inside && !p.submerged) { const w = c.world.waterAt(pos.x, pos.z); if (pos.y < w + 0.25) pos.y = w + 0.25; }
    const look = new THREE.Vector3(ox + fx * 20, oy + fy * 20, oz + fz * 20); this.cineK = clamp(this.cineK + (this.cine ? dt : -dt) * 1.1); if (this.cine) { this.last.pos.copy(this.cine.pos); this.last.look.copy(this.cine.look); } if (this.cineK > 0) { const k = this.cineK * this.cineK * (3 - 2 * this.cineK); pos.lerp(this.last.pos, k); look.lerp(this.last.look, k); }
    p.model!.root.visible = pos.distanceTo(f) > (this.cineK > 0.5 && p.state === 'talk' ? 1.7 : 0.95);
    this.cam.up.set(0, 1, 0); this.cam.lookAt(look); this.trauma = Math.max(0, this.trauma - dt * 1.7); if (c.settings.shake && this.trauma > 0) { const s = this.trauma * this.trauma, t = c.time * 38; this.cam.rotation.x += Math.sin(t) * 0.022 * s; this.cam.rotation.y += Math.sin(t * 1.3 + 2) * 0.022 * s; this.cam.rotation.z += Math.sin(t * 1.1 + 4) * 0.028 * s; } p.aimPitch = -this.pitch + (aim ? 0.02 : 0.05);
    this.fov = damp(this.fov, lerp(c.settings.fov, c.settings.fov - 14, aim ? 1 : 0) + (p.speedNow > 6.4 && !aim ? 4 : 0), 6, dt); this.cam.fov = this.fov; this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix();
  }
  private last = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
}
