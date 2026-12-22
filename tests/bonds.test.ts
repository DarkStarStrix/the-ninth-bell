import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/GameState';
import { QUESTS } from '../src/data/quests';
import { parseSave } from '../src/persistence/SaveStore';
import { BONDS, bondProgress, chooseBond } from '../src/progression/Bonds';
import { derive } from '../src/progression/Stats';
import { LIVE } from '../src/progression/live';

describe('Bonds of the Vale', () => {
  it('gives each side quest one bond and enables the tested chapter bands', () => {
    expect(BONDS.map(b => b.quest).sort()).toEqual(QUESTS.filter(q => !q.main).map(q => q.id).sort());
    expect(LIVE).toEqual({ scroll: true, foes: true });
  });

  it.each(BONDS)('$name follows the relevant mastery without spending it', b => {
    const s = newGame(), p = s.player;
    s.quests[b.quest] = { stage: 0, progress: [] };
    expect(chooseBond(s, b.quest, false)).toBe(false);
    s.quests[b.quest].done = true;
    expect(chooseBond(s, b.quest, true)).toBe(false);
    const base = derive(p);
    expect(chooseBond(s, b.quest, false)).toBe(true);
    expect(derive(p)[b.stat]).not.toEqual(base[b.stat]);
    const thresholds = b.track === 'elements' ? [110, 320, 760] : [90, 260, 620];
    for (const [i, xp] of thresholds.entries()) {
      if (b.track === 'elements') p.dm = xp; else p.wm[b.track] = xp;
      expect(bondProgress(p, b.track).rank).toBe(i + 2);
    }
    const saved = parseSave(JSON.stringify(s))!;
    expect(saved.player.bond).toBe(b.quest);
    const powered = derive(saved.player);
    expect(chooseBond(saved, b.quest, false)).toBe(true);
    const plain = derive(saved.player);
    const value = plain[b.stat] * (1 + 4 * b.step);
    expect(powered).toEqual({ ...plain, [b.stat]: b.stat === 'maxPosture' ? Math.round(value) : value });
  });

  it('replaces the previous bond and rejects unavailable or invalid saved choices', () => {
    const s = newGame();
    expect(parseSave(JSON.stringify(s))!.player.bond).toBeUndefined();
    for (const quest of ['s_iron', 's_wolf']) {
      s.quests[quest] = { stage: 0, progress: [], done: true };
      chooseBond(s, quest, false);
    }
    expect(chooseBond(s, 's_iron', true)).toBe(false);
    expect(s.player.bond).toBe('s_wolf');
    expect(derive(s.player).maxPosture).toBe(derive(newGame().player).maxPosture);
    for (const bond of ['s_petal', 'missing', null, {}]) {
      const restored = parseSave(JSON.stringify({ ...s, player: { ...s.player, bond } }))!;
      expect(restored.player.bond).toBeUndefined();
    }
  });
});
