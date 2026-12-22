import { BODY, CLIPS, HZ, PATHS, type BladePath } from '../data/blades';
import type { ArtDef } from '../data/dragon';
import type { EnemyAttack, EnemyDef } from '../data/enemies';
import { angleDelta, clamp, lerp } from '../core/math';

/**
 * Centre distance at which the assisted step stops. Broad shoulders overhang
 * the feet. Aim for the chest, retaining 18 cm of braking room at the feet
 * where blade length allows. Dragons keep their own collision radius.
 */
export function swordSpacing(front: number, playerRadius: number, targetRadius: number, def?: Pick<EnemyDef, 'id' | 'kind'>) {
  const dragon = def?.kind === 'dragon';
  const width = dragon ? targetRadius : (def && BODY[def.id]?.r) ?? playerRadius;
  const stop = (front + width - playerRadius) * 0.86;
  if (dragon || width <= BODY.player.r) return { stop, brake: false };

  const chest = (front + BODY.player.r - playerRadius) * 0.86;
  const clearance = playerRadius + targetRadius + 0.18;
  return { stop: Math.min(stop, Math.max(clearance, chest)), brake: true };
}

/** One timed blow, by anyone. The blade is live between `from` and `to`; both are seconds into the action. */
export interface Timing { clip: string; dur: number; from: number; to: number }
/** Clip time in seconds at `t` seconds into a blow. Both the animation and the hit test read this, so they cannot drift apart.
 *  The part of the clip in which the blade really cuts is fitted to `from`..`to`; wind-up and recovery stretch around it. */
export function clipAt(s: Timing, t: number): number {
  const c = CLIPS[s.clip]; if (!c) return Math.max(0, t); if (t <= 0) return 0; if (t >= s.dur) return c.len;
  // The wind-up is quick to reach and then held, the cut runs at an even speed, and the follow-through lingers before the blade comes back.
  if (t < s.from) return (1 - (1 - t / s.from) ** 2.2) * c.a; if (t <= s.to) return c.a + ((t - s.from) / (s.to - s.from)) * (c.b - c.a); return c.b + ((t - s.to) / (s.dur - s.to)) ** 1.6 * (c.len - c.b);
}

/** An art's clip fitted to what the art does, so the blade comes down when the first cut or wave does. Null when the clip has no cut. */
export function artTiming(a: ArtDef): Timing | null {
  if (!CLIPS[a.clip]) return null; const at = a.fx.filter(f => f.k === 'cut' || f.k === 'burst' || f.k === 'wave' || f.k === 'line'); if (!at.length) return null; const cuts = at.filter(f => f.k === 'cut'), dur = a.dur + 0.08;
  // A cut lasts a moment; anything released from the blade leaves it as the stroke ends.
  if (cuts.length) return { clip: a.clip, dur, from: cuts[0].at, to: Math.min(dur - 0.05, cuts.at(-1)!.at + ART_CUT) }; const t = at[0].at; return { clip: a.clip, dur, from: Math.max(0.03, t - 0.1), to: t + 0.02 };
}
/** Seconds an art's cut stays live. */
export const ART_CUT = 0.12;
/** An enemy's attack as a timed blow. `hitAt` is when the blade meets someone standing in front, or when a slam lands, so tells, deflections and dodges are all judged against real contact. */
export function attackTiming(who: string, a: EnemyAttack): Timing | null {
  const c = CLIPS[a.clip]; if (!c) return null; if (a.hitEnd) return { clip: a.clip, dur: a.dur, from: a.hitAt, to: a.hitEnd }; const span = clamp(((c.b - c.a) * a.dur) / c.len, 0.1, 0.3), k = a.kind === 'melee' || a.kind === 'lunge' ? PATHS[pathKey(who, a.clip)]?.mid ?? 0.5 : 1, from = Math.max(0.05, a.hitAt - span * k); return { clip: a.clip, dur: a.dur, from, to: Math.min(a.dur - 0.05, from + span) };
}
export const pathKey = (who: string, clip: string) => `${who}/${clip}`;
export const pathOf = (who: string, clip: string): BladePath | null => PATHS[pathKey(who, clip)] ?? null;

// ---------- where the steel is
/** Base and tip of a blade, or the two ends of a body's axis. */
export interface Edge { ax: number; ay: number; az: number; bx: number; by: number; bz: number }
/** Where someone stands. `tilt` leans the whole body forward about the feet, `hop` lifts it. */
export interface Pose { x: number; y: number; z: number; yaw: number; tilt: number; hop: number }
/** Blade in character space at a clip time inside the baked part. `long` stretches it from the hand. */
export function bladeAt(p: BladePath, clip: string, ct: number, long = 1): Edge {
  const n = p.d.length / 6 - 1, f = clamp((ct - CLIPS[clip].a) * HZ, 0, n), i = Math.min(n - 1, Math.floor(f)), k = f - i, v = (j: number) => lerp(p.d[i * 6 + j], p.d[i * 6 + 6 + j], k) / 100, e = { ax: v(0), ay: v(1), az: v(2), bx: v(3), by: v(4), bz: v(5) };
  if (long !== 1) { e.bx = e.ax + (e.bx - e.ax) * long; e.by = e.ay + (e.by - e.ay) * long; e.bz = e.az + (e.bz - e.az) * long; } return e;
}
/** Character space to world: lean, then turn, then place. Matches how Actor.render poses the model. */
export function toWorld(e: Edge, p: Pose): Edge {
  const c = Math.cos(p.tilt), s = Math.sin(p.tilt), C = Math.cos(p.yaw), S = Math.sin(p.yaw), f = (x: number, y: number, z: number) => { const Y = y * c - z * s, Z = y * s + z * c; return [p.x + x * C + Z * S, p.y + p.hop + Y, p.z - x * S + Z * C]; };
  const a = f(e.ax, e.ay, e.az), b = f(e.bx, e.by, e.bz); return { ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2] };
}
const mix = (p: Pose, q: Pose, k: number): Pose => ({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), yaw: p.yaw + angleDelta(p.yaw, q.yaw) * k, tilt: lerp(p.tilt, q.tilt, k), hop: lerp(p.hop, q.hop, k) });
/** Furthest the tip may move between two tests. Well under the thinnest body, so nothing slips between them. */
const GAP = 0.12;
/** One blow in flight. Each step returns every position the blade passed through since the last one, in the world. */
export class Cut {
  private t = -1; private pose: Pose | null = null;
  constructor(readonly path: BladePath, readonly s: Timing, readonly long = 1) {}
  /** Not started, live, or over at `t`. */
  live(t: number) { return t > this.s.from && this.t < this.s.to; }
  step(t: number, now: Pose): Edge[] {
    const was = this.pose ?? now, t0 = this.t < 0 ? t : this.t; this.pose = { ...now }; const go = this.live(t); this.t = t; if (!go) return []; const a = clamp(t0, this.s.from, this.s.to), b = clamp(t, this.s.from, this.s.to);
    const at = (k: number) => { const q = lerp(a, b, k); return toWorld(bladeAt(this.path, this.s.clip, clipAt(this.s, q), this.long), mix(was, now, t > t0 ? (q - t0) / (t - t0) : 1)); };
    // The tip runs in an arc, so measure the way through the middle rather than the chord.
    const p = at(0), m = at(0.5), q = at(1), run = Math.hypot(m.bx - p.bx, m.by - p.by, m.bz - p.bz) + Math.hypot(q.bx - m.bx, q.by - m.by, q.bz - m.bz), n = Math.min(40, Math.max(1, Math.ceil((run * 1.1) / GAP))); const out = [p]; for (let i = 1; i <= n; i++) out.push(i === n ? q : at(i / n)); return out;
  }
}

// ---------- bodies
/** Axis and radius of a body. People are upright; wolves lie along their backs. */
export function bodyOf(who: string, p: Pose, fallback: { r: number; h: number }): { e: Edge; r: number } {
  const b = BODY[who] ?? fallback; if (b.back !== undefined) return { r: b.r, e: toWorld({ ax: 0, ay: b.h, az: b.back, bx: 0, by: b.h, bz: b.front! }, p) }; const r = Math.min(b.r, b.h / 2); return { r, e: toWorld({ ax: 0, ay: r, az: 0, bx: 0, by: b.h - r, bz: 0 }, p) };
}
/** A wolf's legs, fore and hind, so that a low cut through them counts. Nobody else needs more than `bodyOf`. */
export function legsOf(who: string, p: Pose): Body[] {
  const b = BODY[who]; return b?.back === undefined ? [] : [b.front! * 0.36, b.back * 1.14].map(z => ({ r: b.h * 0.22, e: toWorld({ ax: 0, ay: b.h * 0.3, az: z, bx: 0, by: b.h, bz: z }, p) }));
}
/** Feet and head to aim between, above the target's feet. A wolf is struck along its back, not under its belly. */
export function aimAt(who: string, height: number): { lo: number; hi: number } { const b = BODY[who], h = b?.h ?? height; return b?.back !== undefined ? { lo: h * 0.6, hi: h * 0.767 } : { lo: 0, hi: h }; }
/** A capsule that can be struck. */
export interface Body { e: Edge; r: number }
/** A part of a foe as distances see it: feet, thickness and height. */
export interface Part { x: number; y: number; z: number; radius: number; height: number }
/** Closest points of two segments: distance, and how far along each. */
export function between(p: Edge, q: Edge): { d: number; s: number; t: number } {
  const ux = p.bx - p.ax, uy = p.by - p.ay, uz = p.bz - p.az, vx = q.bx - q.ax, vy = q.by - q.ay, vz = q.bz - q.az, wx = p.ax - q.ax, wy = p.ay - q.ay, wz = p.az - q.az, a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, b = ux * vx + uy * vy + uz * vz, c = ux * wx + uy * wy + uz * wz, f = vx * wx + vy * wy + vz * wz; let s = 0, t = 0;
  if (a < 1e-9) t = e < 1e-9 ? 0 : clamp(f / e); else if (e < 1e-9) s = clamp(-c / a); else { const D = a * e - b * b; s = D > 1e-9 ? clamp((b * f - c * e) / D) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); } }
  return { d: Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t, wz + uz * s - vz * t), s, t };
}
/** Where a blade met a body, on the body's surface, and the way the blade was travelling. */
export interface Contact { x: number; y: number; z: number; dx: number; dy: number; dz: number }
/** First touch of a swept blade against a body. `pad` widens (or, when negative, narrows) the body. */
export function touch(edges: Edge[], body: { e: Edge; r: number }, pad: number): Contact | null {
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i], q = between(e, body.e); if (q.d > body.r + pad) continue; const A = body.e, x = lerp(A.ax, A.bx, q.t), y = lerp(A.ay, A.by, q.t), z = lerp(A.az, A.bz, q.t), px = lerp(e.ax, e.bx, q.s), py = lerp(e.ay, e.by, q.s), pz = lerp(e.az, e.bz, q.s), k = q.d > body.r ? body.r / q.d : 1;
    const o = edges[i ? i - 1 : 1] ?? e, m = i ? 1 : -1, dx = (px - lerp(o.ax, o.bx, q.s)) * m, dy = (py - lerp(o.ay, o.by, q.s)) * m, dz = (pz - lerp(o.az, o.bz, q.s)) * m, l = Math.hypot(dx, dy, dz) || 1; return { x: x + (px - x) * k, y: y + (py - y) * k, z: z + (pz - z) * k, dx: dx / l, dy: dy / l, dz: dz / l };
  } return null;
}
/** Lean that brings a blade onto a target standing higher or lower, or too short to be reached upright. `lo` and `hi` are the target's feet and head above the attacker's feet; `most` and `back` are the furthest lean forward and back. */
export function aimTilt(p: BladePath, s: Timing, dist: number, lo: number, hi: number, most: number, back = 0.2): number {
  const c = CLIPS[s.clip], e = bladeAt(p, s.clip, lerp(c.a, c.b, p.mid)), d = Math.max(0.6, dist), za = Math.hypot(e.ax, e.az), zb = Math.hypot(e.bx, e.bz), k = clamp((d - za) / (zb - za || 1)), y = lerp(e.ay, e.by, k), h = hi - lo; return clamp((y - clamp(y, lo + h * 0.25, lo + h * 0.72)) / Math.min(d, Math.max(za, zb)), -back, most);
}
/** A wolf's leap: how high and at what angle it flies at `t`. Shared by the picture and the bite. */
export function pounce(a: { hitAt: number; dur: number }, t: number): { hop: number; tilt: number } {
  const t0 = a.hitAt * 0.6, k = clamp((t - t0) / (a.dur * 0.45)); if (t < t0) { const c = Math.sin((t / t0) * 1.57); return { hop: -0.06 * c, tilt: 0.1 * c }; } const up = clamp((t - t0) / 0.07); return { hop: lerp(-0.06, Math.sin(k * Math.PI) * 0.62, up), tilt: k >= 1 ? 0 : lerp(0.1, -Math.cos(k * Math.PI) * 0.42, up) * (k > 0.85 ? (1 - k) / 0.15 : 1) };
}
