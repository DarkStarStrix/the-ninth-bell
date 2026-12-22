import * as THREE from 'three';
import type { Ctx } from '../core/Ctx';
import { bodyOf, type Contact, type Edge } from './swings';

const MAX = 6000;
/** Development overlay: the bodies that can be hit, the space each blade swept, and where they met. Toggle with F6 in a page opened with ?dev. */
export class HitView {
  private live: { e: Edge; c: THREE.Color; t: number }[] = []; private readonly mesh: THREE.LineSegments; private pos = new Float32Array(MAX * 3); private col = new Float32Array(MAX * 3); private n = 0;
  constructor(private c: Ctx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, fog: false })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.layers.set(1); c.world.scene.add(this.mesh); }
  blade(edges: Edge[], color: number) { const c = new THREE.Color(color); for (const e of edges) this.live.push({ e, c, t: 0.7 }); }
  spot(p: Contact) { const c = new THREE.Color(0xff3040), r = 0.12; for (const [x, y, z] of [[r, 0, 0], [0, r, 0], [0, 0, r]]) this.live.push({ e: { ax: p.x - x, ay: p.y - y, az: p.z - z, bx: p.x + x, by: p.y + y, bz: p.z + z }, c, t: 1.5 }); }
  private line(e: Edge, c: THREE.Color) { if (this.n + 2 > MAX) return; this.pos.set([e.ax, e.ay, e.az, e.bx, e.by, e.bz], this.n * 3); for (let i = 0; i < 2; i++) c.toArray(this.col, (this.n + i) * 3); this.n += 2; }
  /** A capsule as four lengthwise lines and hoops at both ends of its axis. */
  private body(b: { e: Edge; r: number }, c: THREE.Color) {
    const A = new THREE.Vector3(b.e.ax, b.e.ay, b.e.az), B = new THREE.Vector3(b.e.bx, b.e.by, b.e.bz), d = B.clone().sub(A).normalize(), u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = u.clone().cross(d).normalize(), v = d.clone().cross(s), S = Math.PI / 8, back = d.clone().negate();
    const at = (o: THREE.Vector3, k: number, x: THREE.Vector3, y: THREE.Vector3) => o.clone().addScaledVector(x, Math.cos(k) * b.r).addScaledVector(y, Math.sin(k) * b.r), L = (p: THREE.Vector3, q: THREE.Vector3) => this.line({ ax: p.x, ay: p.y, az: p.z, bx: q.x, by: q.y, bz: q.z }, c);
    for (let i = 0; i < 16; i++) { L(at(A, i * S, s, v), at(A, (i + 1) * S, s, v)); L(at(B, i * S, s, v), at(B, (i + 1) * S, s, v)); if (i % 4 === 0) L(at(A, i * S, s, v), at(B, i * S, s, v)); if (i < 8) for (const w of [s, v]) { L(at(A, i * S, w, back), at(A, (i + 1) * S, w, back)); L(at(B, i * S, w, d), at(B, (i + 1) * S, w, d)); } }
  }
  update(dt: number) {
    this.n = 0; const p = this.c.player, me = new THREE.Color(0x60a8ff), foe = new THREE.Color(0xffc850); this.body(bodyOf('player', p.stand(), { r: p.radius, h: p.height }), me); for (const e of this.c.enemies) if (e.active && !e.dead && e.distTo(p) < 30) for (const b of e.bodies()) this.body(b, foe);
    for (const l of this.live) { l.t -= dt; this.line(l.e, l.c); } this.live = this.live.filter(l => l.t > 0); const g = this.mesh.geometry; g.setDrawRange(0, this.n); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
