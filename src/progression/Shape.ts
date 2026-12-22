import type { ArtDef, ArtEffect } from '../data/dragon';
/** What the Dragon Scroll does to the arts themselves. The list in data/dragon.ts stays as it is; a learned lesson changes the copy that is performed. */
type Cut = Extract<ArtEffect, { k: 'cut' }>;
export function shaped(a: ArtDef, knows: (id: string) => boolean): ArtDef {
  const cut = a.fx.find((f): f is Cut => f.k === 'cut');
  switch (a.id) {
    case 'dragon_crescent': return knows('k_echo') ? { ...a, fx: a.fx.map(f => (f.k === 'wave' ? { ...f, back: true } : f)) } : a;
    case 'dragon_fang': return knows('k_pass') ? { ...a, fx: a.fx.map(f => (f.k === 'dash' ? { ...f, safe: 0.3 } : f.k === 'cut' ? { ...f, at: 0.27 } : f)), dur: 0.68 } : a;
    case 'dragon_sweep': return knows('o_twice') ? { ...a, clip: '2H_Melee_Attack_Whirl', dur: 1.7, fx: [cut!, { ...cut!, at: 1.05, m: cut!.m / 2, e: cut!.e / 2, p: cut!.p / 2 }] } : knows('o_gather') ? { ...a, fx: [{ ...cut!, knock: -7 }] } : a;
    case 'mountain_cleaver': return knows('o_shock') ? { ...a, fx: [...a.fx, { k: 'line', at: 0.62, n: 5, gap: 1.5, r: 1.2, step: 0.07, m: 0.9, e: 0.6, p: 20, look: 'rock' }] } : a;
    case 'serpent_fang': { let b = a; if (knows('w_bite')) b = { ...b, dur: 0.6, fx: [...b.fx, { ...cut!, at: 0.38 }] }; if (knows('w_slip')) b = { ...b, dur: 0.58, fx: [...b.fx, { k: 'dash', at: 0.36, time: 0.18, speed: -17, safe: 0.45 }] }; return b; }
    case 'dragon_needle': return knows('t_cast') ? { ...a, fx: [...a.fx, { k: 'wave', at: 0.33, speed: 30, life: 0.4, width: 0.7, m: 2.2, e: 2, p: 14, past: true }] } : a;
  }
  return a;
}
