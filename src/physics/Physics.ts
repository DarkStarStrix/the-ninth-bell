import RAPIER from '@dimforge/rapier3d-compat';

// Rapier packs membership in the upper 16 bits and the accepted groups below.
// Group 1 is scenery and 2 is the character/query group. Only the camera
// includes group 4, so protruding trim leaves footsteps and sight lines alone.
const CAMERA_TRIM = 0x00040002;
const CAMERA_SWEEP = 0x00020005;

/** Thin wrapper over Rapier: static colliders, kinematic characters and ray queries. Terrain is handled analytically by the caller via groundAt. */
export class Physics {
  world!: RAPIER.World; private ready = false;
  groundAt: (x: number, z: number) => number = () => 0;
  static async create() { await RAPIER.init(); const p = new Physics(); p.world = new RAPIER.World({ x: 0, y: -20, z: 0 }); return p; }
  private q(yaw: number) { return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }; }
  /** Centre + half extents. */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0) { return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(this.q(yaw))); }
  cameraBox(x: number, y: number, z: number, hx: number, hy: number, hz: number) {
    return this.box(x, y, z, hx, hy, hz).setCollisionGroups(CAMERA_TRIM);
  }
  boxQ(x: number, y: number, z: number, hx: number, hy: number, hz: number, q: { x: number; y: number; z: number; w: number }) { return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(q)); }
  cylinder(x: number, y: number, z: number, r: number, hh: number) { return this.world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(x, y, z)); }
  ball(x: number, y: number, z: number, r: number) { return this.world.createCollider(RAPIER.ColliderDesc.ball(r).setTranslation(x, y, z)); }
  remove(c: RAPIER.Collider) { this.world.removeCollider(c, false); }
  /** Rebuilds query structures after colliders change. */
  step() { this.world.timestep = 1 / 60; this.world.step(); this.ready = true; }
  body(radius: number, height: number) { return new CharacterBody(this, radius, height); }
  /** Distance to first static hit along a normalised direction, or max. Ignores character capsules (sensor group 2). */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) { if (!this.ready) return max; const h = this.world.castRay(new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }), max, true, undefined, 0x00020001); return h ? h.timeOfImpact : max; }
  /** Swept sphere, for the camera. */
  sweep(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, r: number, max: number) { if (!this.ready) return max; const h = this.world.castShape({ x: ox, y: oy, z: oz }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: dy, z: dz }, new RAPIER.Ball(r), 0, max, true, undefined, CAMERA_SWEEP); return h ? h.time_of_impact : max; }
  /** Line of sight against walls and terrain. */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const d = Math.hypot(bx - ax, by - ay, bz - az); if (d < 0.01) return true; const ux = (bx - ax) / d, uy = (by - ay) / d, uz = (bz - az) / d;
    if (this.ray(ax, ay, az, ux, uy, uz, d) < d - 0.15) return false;
    for (let t = 2; t < d; t += 2) if (this.groundAt(ax + ux * t, az + uz * t) > ay + uy * t) return false; return true;
  }
}
/** Upright capsule moved with Rapier's character controller, then clamped to terrain. */
export class CharacterBody {
  readonly pos = { x: 0, y: 0, z: 0 }; vy = 0; grounded = true; onTerrain = true; private col: RAPIER.Collider; private kcc: RAPIER.KinematicCharacterController; private off: number;
  constructor(private phys: Physics, readonly radius: number, readonly height: number) {
    this.off = height / 2; const W = phys.world; this.col = W.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.05, height / 2 - radius), radius).setCollisionGroups(0x00020001));
    const k = (this.kcc = W.createCharacterController(0.03)); k.enableAutostep(0.45, 0.2, false); k.enableSnapToGround(0.35); k.setMaxSlopeClimbAngle(0.95); k.setMinSlopeSlideAngle(1.1); k.setApplyImpulsesToDynamicBodies(false);
  }
  teleport(x: number, y: number, z: number) { this.pos.x = x; this.pos.y = y; this.pos.z = z; this.vy = 0; this.col.setTranslation({ x, y: y + this.off, z }); }
  move(dx: number, dy: number, dz: number) {
    const p = this.pos, was = this.grounded; this.col.setTranslation({ x: p.x, y: p.y + this.off, z: p.z }); this.kcc.computeColliderMovement(this.col, { x: dx, y: dy, z: dz }, undefined, 0x00020001);
    const m = this.kcc.computedMovement(); let nx = p.x + m.x, ny = p.y + m.y, nz = p.z + m.z; const g0 = this.phys.groundAt(p.x, p.z); let g = this.phys.groundAt(nx, nz);
    // Terrain steeper than about 50 degrees cannot be walked up; slide along the contour instead.
    const hd = Math.hypot(nx - p.x, nz - p.z); if (hd > 1e-4 && ny <= g + 0.4 && (g - g0) / hd > 1.2) { const gx = this.phys.groundAt(p.x + 0.4, p.z) - this.phys.groundAt(p.x - 0.4, p.z), gz = this.phys.groundAt(p.x, p.z + 0.4) - this.phys.groundAt(p.x, p.z - 0.4), l = Math.hypot(gx, gz) || 1, k = ((nx - p.x) * gx + (nz - p.z) * gz) / l; nx -= (gx / l) * k; nz -= (gz / l) * k; g = this.phys.groundAt(nx, nz); if ((g - g0) / hd > 1.2) { nx = p.x; nz = p.z; g = g0; } }
    const kg = this.kcc.computedGrounded(); this.onTerrain = false;
    if (ny <= g + (was && this.vy <= 0 ? 0.32 : 0.02) && this.vy <= 0.01 && !(kg && ny > g + 0.05)) { ny = g; this.grounded = true; this.onTerrain = true; } else { if (ny < g) ny = g; this.grounded = kg && this.vy <= 0.01; }
    if (this.grounded && this.vy < 0) this.vy = 0; p.x = nx; p.y = ny; p.z = nz;
  }
  dispose() { this.phys.world.removeCollider(this.col, false); this.phys.world.removeCharacterController(this.kcc); }
}
