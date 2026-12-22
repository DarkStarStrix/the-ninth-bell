import { describe, expect, it } from 'vitest';
import { ATB, AtbGauge, linked, quickArts } from '../src/combat/Atb';
import { ART, WEAPON_IDS } from '../src/data/dragon';
const run = (g: AtbGauge, s: number, o = {}) => { for (let i = 0; i < Math.round(s * 60); i++) g.tick(1 / 60, { fight: true, speed: 1, guarding: false, held: false, ...o }); };
describe('ATB', () => {
  it('opens every fight with one charge and never takes away more', () => { const g = new AtbGauge(); g.tick(1 / 60, { fight: true, speed: 1, guarding: false, held: false }); expect(g.charge).toBeGreaterThanOrEqual(1); const h = new AtbGauge(); h.charge = 2.5; h.tick(1 / 60, { fight: true, speed: 1, guarding: false, held: false }); expect(h.charge).toBeGreaterThan(2.5); });
  it('fills by itself, faster with tempo, slower behind a guard, and not while committed', () => { const at = (tempo: number, o = {}) => { const g = new AtbGauge(); run(g, 1 / 60); g.quicken(tempo); const c = g.charge; run(g, 1, o); return g.charge - c; }; expect(at(0)).toBeCloseTo(ATB.rate, 2); expect(at(1)).toBeGreaterThan(at(0) * 2); expect(at(0, { guarding: true })).toBeLessThan(at(0) * 0.5); expect(at(1, { held: true })).toBe(0); });
  it('stops at three and does not run outside a fight', () => { const g = new AtbGauge(); run(g, 60); expect(g.charge).toBe(3); const h = new AtbGauge(); run(h, 60, { fight: false }); expect(h.charge).toBe(0); });
  it('loses tempo to a blow but keeps its charges', () => { const g = new AtbGauge(); g.charge = 2; g.quicken(1); g.falter(); expect(g.tempo).toBeCloseTo(0.4); expect(g.charge).toBe(2); });
  it('will not spend what it does not have', () => { const g = new AtbGauge(); g.charge = 0.9; expect(g.spend(1)).toBe(false); expect(g.charge).toBe(0.9); });
  it('links different arts inside the window only', () => { const g = new AtbGauge(); expect(g.begin('a')).toBe(0); g.finish(); expect(g.begin('b')).toBe(1); expect(g.begin('a')).toBe(2); expect(g.begin('b')).toBe(2); expect(g.begin('b')).toBe(0); run(g, 1.2); expect(g.begin('a')).toBe(0); });
  it('scales a linked art without touching the original', () => { const a = ART.dragon_fang, m = JSON.stringify(a), b = linked(a, 2); expect(JSON.stringify(a)).toBe(m); a.fx.forEach((f, i) => { const q = b.fx[i]; if ('m' in f && 'm' in q) expect(q.m).toBeCloseTo(f.m * (1 + 2 * ATB.bonus)); }); });
  it('offers quick arts that the blade and element allow', () => { for (const w of WEAPON_IDS) for (const el of [null, 'fire', 'ice', 'wind', 'thunder'] as const) { const Q = quickArts(w, el); expect(Q).toHaveLength(4); expect(Q[0]).toBeTruthy(); expect(Q[1]).toBeTruthy(); expect(Q[3]).toBeTruthy(); for (const a of Q) if (a) expect(a.weapon).toBe(w); if (Q[2]?.el) expect(Q[2].el).toBe(el); } });
});
