import { describe, expect, it } from 'vitest';
import { ARTS, WEAPONS, WEAPON_IDS, type Swing, type WeaponId } from '../src/data/dragon';
import { ENEMIES } from '../src/data/enemies';
import { BODY, CLIPS, PATHS } from '../src/data/blades';
import { Cut, aimAt, aimTilt, artTiming, attackTiming, between, bodyOf, clipAt, legsOf, pathOf, pounce, swordSpacing, touch, type Contact, type Pose, type Timing } from '../src/combat/swings';

const DT = 1 / 60, at = (x: number, z: number, o: Partial<Pose> = {}): Pose => ({ x, y: 0, z, yaw: 0, tilt: 0, hop: 0, ...o });
const swings = WEAPON_IDS.flatMap(w => [...WEAPONS[w].combo.map((s, i) => [`${w} light ${i + 1}`, w, s] as const), [`${w} heavy`, w, WEAPONS[w].heavy] as const, [`${w} draw`, w, WEAPONS[w].draw] as const]);
/** Plays a whole swing at the fixed step and returns every step at which it touched the target. */
function play(who: string, s: Timing, target: { id: string; p: Pose }, me: (t: number) => Pose = () => at(0, 0), pad = 0.12, dt = DT): { t: number; c: Contact }[] {
  const path = pathOf(who, s.clip)!, cut = new Cut(path, s), hits: { t: number; c: Contact }[] = []; for (let t = dt; t < s.dur; t += dt) { const m = me(t), e = cut.step(t, { ...m, yaw: m.yaw + path.turn }), c = [bodyOf(target.id, target.p, { r: 0.4, h: 1.8 }), ...legsOf(target.id, target.p)].map(b => touch(e, b, pad + path.r)).find(q => q); if (c) hits.push({ t, c }); } return hits;
}
const K = WEAPONS.katana.combo[0], front = (w: WeaponId, s: Swing) => pathOf(w, s.clip)!.front;

describe('clip timing', () => {
  it.each(swings)('%s: runs forwards, with the cutting part exactly on the live window', (_n, _w, s) => {
    const c = CLIPS[s.clip]; expect(c).toBeDefined(); expect(clipAt(s, 0)).toBe(0); expect(clipAt(s, s.from)).toBeCloseTo(c.a, 4); expect(clipAt(s, s.to)).toBeCloseTo(c.b, 4); expect(clipAt(s, s.dur)).toBeCloseTo(c.len, 4); let p = 0; for (let t = 0; t <= s.dur; t += 0.005) { const q = clipAt(s, t); expect(q).toBeGreaterThanOrEqual(p - 1e-9); p = q; }
  });
  it('every enemy blow with a blade or limb has a path, and meets the player when its tell runs out', () => {
    for (const d of Object.values(ENEMIES)) for (const a of d.kind === 'dragon' ? [] : d.attacks) { if (a.kind !== 'melee' && a.kind !== 'lunge') continue; const p = pathOf(d.id, a.clip); expect(p, `${d.id}/${a.id}`).toBeTruthy(); if (d.kind === 'wolf') continue; const T = attackTiming(d.id, a)!, z = Math.max(0.85, p!.front * 0.8); expect(p!.front, `${d.id}/${a.id}`).toBeGreaterThan(d.radius + 0.38);
      const path = p!, tilt = aimTilt(path, T, z, 0, 1.81, 0.45), h = play(d.id, T, { id: 'player', p: at(0, z) }, () => at(0, 0, { tilt }), -0.05); expect(h.length, `${d.id}/${a.id}`).toBeGreaterThan(0); expect(Math.abs(h[0].t - a.hitAt), `${d.id}/${a.id} at ${h[0].t}`).toBeLessThan(0.09); }
  });
  it('arts bring the blade down as the first cut or wave goes out', () => { for (const a of ARTS) { const T = artTiming(a); if (!T) continue; expect(T.from, a.id).toBeGreaterThan(0); expect(T.to, a.id).toBeGreaterThan(T.from); expect(T.to, a.id).toBeLessThan(T.dur); const f = a.fx.find(x => x.k === 'cut'); if (f) expect(T.from, a.id).toBeCloseTo(f.at); } });
});
describe('the blade hits what it passes through', () => {
  it.each(swings)('%s: lands inside its reach and not beyond it', (_n, w, s) => {
    const z = front(w, s); expect(play(w, s, { id: 'bandit', p: at(0, z * 0.85) }).length).toBeGreaterThan(0); expect(play(w, s, { id: 'bandit', p: at(0, z + 0.45) })).toHaveLength(0);
  });
  it('the edge of reach is where the tip is, give or take the forgiveness', () => { const p = pathOf('katana', K.clip)!; let tip = 0; for (let i = 0; i < p.d.length; i += 6) tip = Math.max(tip, Math.hypot(p.d[i + 3], p.d[i + 5]) / 100); let far = 0; for (let z = 0.5; z < 5; z += 0.02) for (let a = -1.5; a < 1.5; a += 0.1) if (play('katana', K, { id: 'bandit', p: at(Math.sin(a) * z, Math.cos(a) * z) }).length) far = Math.max(far, z); expect(far).toBeGreaterThan(tip); expect(far).toBeLessThan(tip + BODY.bandit.r + 0.12 + 0.08); });
  it('nobody behind the attacker is touched, except by a full turn', () => { for (const [n, w, s] of swings) { const h = play(w, s, { id: 'bandit', p: at(0, -1.1) }).length; if (/Spin/.test(s.clip)) expect(h, n).toBeGreaterThan(0); else expect(h, n).toBe(0); } });
  it('height counts: a target on a ledge above or in a pit below is missed', () => { for (const y of [3.2, -3.2]) expect(play('katana', K, { id: 'bandit', p: at(0, 1.4, { y }) })).toHaveLength(0); expect(play('katana', K, { id: 'bandit', p: at(0, 1.4, { y: 0.4 }) }).length).toBeGreaterThan(0); });
  it('leaning back brings the blade up to a wolf standing uphill', () => { const s = WEAPONS.katana.combo[0], p = pathOf('katana', s.clip)!, up = 0.8, m = aimAt('wolf', 1), tilt = aimTilt(p, s, 1.5, up + m.lo, up + m.hi, 0.3, 0.35); expect(tilt).toBeLessThan(-0.05); expect(play('katana', s, { id: 'wolf', p: at(0, 1.5, { y: up, yaw: Math.PI }) }, () => at(0, 0, { tilt })).length).toBeGreaterThan(0); });
  it('leaning brings the blade onto low ground and small creatures', () => { const s = WEAPONS.katana.combo[2], p = pathOf('katana', s.clip)!, low = -0.35, tilt = aimTilt(p, s, 1.7, low, low + 0.9, 0.3); expect(tilt).toBeGreaterThan(0.1); expect(play('katana', s, { id: 'wolf', p: at(0, 1.7, { y: low, yaw: Math.PI }) }, () => at(0, 0, { tilt })).length).toBeGreaterThan(0); });
  it('a fast swing cannot pass through a thin body between two steps', () => { for (const [n, w, s] of swings) for (const dt of [1 / 60, 1 / 30, 1 / 15]) { const quick = { ...s, to: s.from + 0.05 }; expect(play(w, quick, { id: 'drowned', p: at(0, front(w, s) * 0.8) }, undefined, 0, dt).length, `${n} at ${dt}`).toBeGreaterThan(0); } });
  it('is live only in its window', () => { for (const [n, w, s] of swings) for (const h of play(w, s, { id: 'bandit', p: at(0, front(w, s) * 0.8) })) { expect(h.t, n).toBeGreaterThan(s.from); expect(h.t, n).toBeLessThanOrEqual(s.to + DT); } });
  it('contact is on the skin of the body, on the attacker\'s side, moving with the blade', () => { const [h] = play('katana', K, { id: 'bandit', p: at(0, 1.6) }), { c } = h; expect(Math.hypot(c.x, c.z - 1.6)).toBeLessThanOrEqual(BODY.bandit.r + 1e-6); expect(c.z).toBeLessThan(1.6); expect(c.y).toBeGreaterThan(0.2); expect(Math.hypot(c.dx, c.dy, c.dz)).toBeCloseTo(1); });
  it('follows the attacker through turning and travel', () => { const me = (t: number) => at(t * 6 * Math.sin(2), t * 6 * Math.cos(2), { yaw: 2 }), d = 0.24 * 6 + 1.6; expect(play('katana', K, { id: 'bandit', p: at(Math.sin(2) * d, Math.cos(2) * d) }, me).length).toBeGreaterThan(0); expect(play('katana', K, { id: 'bandit', p: at(0, d) }, me)).toHaveLength(0); });
});
describe('geometry', () => {
  it('closest distance of segments', () => { const e = (...v: number[]) => ({ ax: v[0], ay: v[1], az: v[2], bx: v[3], by: v[4], bz: v[5] }); expect(between(e(0, 0, 0, 2, 0, 0), e(1, 1, -1, 1, 1, 1)).d).toBeCloseTo(1); expect(between(e(0, 0, 0, 1, 0, 0), e(3, 0, 0, 4, 0, 0)).d).toBeCloseTo(2); expect(between(e(0, 0, 0, 1, 0, 0), e(0, 2, 0, 1, 2, 0)).d).toBeCloseTo(2); expect(between(e(1, 1, 1, 1, 1, 1), e(0, 0, 0, 0, 0, 0)).d).toBeCloseTo(Math.sqrt(3)); });
  it('all paths have whole samples and every body has a size', () => { for (const [k, p] of Object.entries(PATHS)) { expect(p.d.length % 6, k).toBe(0); expect(p.d.length, k).toBeGreaterThanOrEqual(12); expect(p.d.every(Number.isFinite), k).toBe(true); } /* The dragon is many bodies: tests/dragon.test.ts. */ for (const id of ['player', ...Object.keys(ENEMIES).filter(k => ENEMIES[k].kind !== 'dragon')]) expect(BODY[id]?.r, id).toBeGreaterThan(0.2); });
  it('a wolf leaves the ground after crouching and is back on it by the end', () => { const w = ENEMIES.wolf.attacks[0]; expect(pounce(w, 0).hop).toBeCloseTo(0); expect(pounce(w, w.hitAt).hop).toBeGreaterThan(0.3); expect(pounce(w, w.dur).hop).toBeCloseTo(0); let p = pounce(w, 0); for (let t = 0; t < w.dur; t += DT) { const q = pounce(w, t); expect(Math.abs(q.hop - p.hop)).toBeLessThan(0.2); p = q; } });
});

describe('sword footwork', () => {
  const player = 0.38, warden = ENEMIES.warden;
  it('steps inside a broad shoulder at full reach', () => {
    const step = swordSpacing(2.2, player, warden.radius, warden);
    expect(step.stop).toBeCloseTo((2.2 + BODY.player.r - player) * 0.86);
    expect(step.stop).toBeLessThan((2.2 + BODY.warden.r - player) * 0.86);
    expect(step.brake).toBe(true);
  });
  it('leaves braking room when closing the distance with a short sword', () => {
    const step = swordSpacing(1.5, player, warden.radius, warden);
    expect(step.stop).toBeCloseTo(player + warden.radius + 0.18);
  });
  it('never widens an already short approach', () => {
    const step = swordSpacing(1.1, player, warden.radius, warden);
    expect(step.stop).toBeCloseTo((1.1 + BODY.warden.r - player) * 0.86);
  });
  it.each(['wolf', 'briar'])('keeps the natural step for %s', id => {
    const step = swordSpacing(2, player, ENEMIES[id].radius, ENEMIES[id]);
    expect(step.brake).toBe(false);
    expect(step.stop).toBeCloseTo((2 + BODY[id].r - player) * 0.86);
  });
  it('uses the physical radius of a dragon, even on a shared skin', () => {
    const step = swordSpacing(2, player, 3, { id: warden.id, kind: 'dragon' });
    expect(step.brake).toBe(false);
    expect(step.stop).toBeCloseTo((2 + 3 - player) * 0.86);
  });
  it('keeps ordinary reach for unrecognised targets', () => {
    expect(swordSpacing(2, player, 1).stop).toBeCloseTo(1.72);
    expect(swordSpacing(2, player, 1, {id: 'unknown', kind: 'wolf'}).brake).toBe(false);
  });
});
