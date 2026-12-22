import { afterEach, describe, expect, it } from 'vitest';
import { newGame } from '../src/core/GameState';
import { FANGS, fangItem, canSummon, missingFangs } from '../src/data/fangs';
import { ENEMIES } from '../src/data/enemies';
import { BUILT } from '../src/data/voices';
import { dungeon, dungeonOfBell } from '../src/world/dungeons';
import { SaveStore, parseSave } from '../src/persistence/SaveStore';
import { add, count, sharpen } from '../src/inventory/Inventory';
import { trialRank, winTrial } from '../src/progression/Trials';
import { temper, legalTempers, sockets } from '../src/progression/Temper';
import { derive, MAX_SHARP } from '../src/progression/Stats';
import { nextJourney } from '../src/progression/Journey';
import { onJourney } from '../src/progression/Foes';
import { settle } from '../src/quests/settle';

describe('the four dragons', () => {
  const before = [...BUILT];
  afterEach(() => { BUILT.clear(); for (const id of before) BUILT.add(id); });
  it.each(FANGS)('$name owns one element, one unique Fang and one return bell', f => {
    expect(dungeon(f.zone)?.ox).toBe(f.ox);
    expect(dungeonOfBell('b_' + f.zone)?.id).toBe(f.zone);
    expect(ENEMIES[f.id].kind).toBe('dragon');
    expect(ENEMIES[f.id].drops.filter(([id]) => id === fangItem(f))).toEqual([[fangItem(f), 1, 1]]);
    expect(Object.values(ENEMIES[f.id].aff)).toContain('weak');
  });
  it('requires all four Fangs and the choice to hear Idony after Edric', () => {
    const s = newGame();
    for (const f of [...FANGS].reverse()) { expect(canSummon(s)).toBe(false); add(s.player, fangItem(f)); }
    expect(missingFangs(s)).toHaveLength(0); expect(canSummon(s)).toBe(false);
    s.world.flags.idony_asked = 1; expect(canSummon(s)).toBe(false);
    s.world.defeated.push('regent'); expect(canSummon(s)).toBe(true);
    for (const f of FANGS) {
      const one = structuredClone(s); one.player.inv = one.player.inv.filter(i => i.id !== fangItem(f));
      expect(canSummon(one)).toBe(false); expect(missingFangs(one)).toEqual([f]);
    }
  });
  it('recovers legacy victories without mistaking a glass tongue for Ice', () => {
    BUILT.add('foundry'); BUILT.add('choir');
    const s = newGame();
    s.world.opened.push('p_tongue'); add(s.player, 'dry_tongue');
    settle(s); expect(count(s.player, 'voice_water')).toBe(0); expect(count(s.player, 'voice_flame')).toBe(0);
    s.world.opened.push('p_root', 'p_water', 'p_stone'); s.world.defeated.push('regent'); s.world.flags.idony_asked = 1;
    settle(s); settle(s); expect(canSummon(s)).toBe(true);
    for (const f of FANGS) expect(count(s.player, fangItem(f))).toBe(1);
  });
  it('awards ranks in order and keeps the fastest time on a Gold repeat', () => {
    const p = newGame().player;
    expect(winTrial(p, 'rime', 2, 10)).toBe(false);
    for (const t of [NaN, -1, 0, Infinity]) expect(winTrial(p, 'rime', 1, t)).toBe(false);
    expect(p.trials).toEqual({});
    for (const n of [1, 2, 3]) {
      expect(trialRank(p, 'rime')).toBe(n);
      expect(winTrial(p, 'rime', n, 30 * n)).toBe(true);
    }
    expect(winTrial(p, 'rime', 1, 1)).toBe(false);
    winTrial(p, 'rime', 3, 105); expect(p.trials.rime.best).toEqual([30, 60, 90]);
    winTrial(p, 'rime', 3, 76);
    expect(p.trials.rime).toEqual({ rank: 3, best: [30, 60, 76] });
    expect(p.inv.some(stack => stack.id.startsWith('voice_'))).toBe(false);
  });
});
describe('Oswin', () => {
  it('installs only unlocked, distinct tempers and the active blade benefits', () => {
    const s = newGame(), p = s.player;
    const base = derive(p), other = derive(p, 'tanto');
    expect(temper(p, 'katana', 'still')).toBe(false);
    p.blades.katana = 7;
    expect(temper(p, 'katana', 'still')).toBe(true);
    expect(temper(p, 'katana', 'keen')).toBe(false);
    expect(derive(p).mindCost).toBeCloseTo(base.mindCost * 0.9);
    p.blades.katana = 10; expect(temper(p, 'katana', 'keen')).toBe(true);
    expect(derive(p).crit).toBe(base.crit + 4); expect(derive(p, 'tanto')).toEqual(other);
    expect(temper(p, 'katana', 'still')).toBe(true); expect(derive(p).mindCost).toBe(base.mindCost);
    expect(temper(p, 'katana', 'nothing')).toBe(false);
    expect(sockets(9)).toBe(1); expect(legalTempers(10, ['fake', 'light', 'light', 'heavy', 'keen'])).toEqual(['light', 'heavy']);
    p.tempers.katana = ['heavy', 'light', 'still', 'bad'];
    const saved = parseSave(JSON.stringify(s))!.player;
    expect(saved.tempers.katana).toEqual(['heavy', 'light']);
    expect(derive(saved).spRegen).toBe(base.spRegen + 3);
    expect(derive(saved).posture).toBeCloseTo(base.posture * 1.1);
  });
  it('a caller cannot bypass +10 by specifying a higher cap', () => {
    const p = newGame().player;
    p.blades.katana = MAX_SHARP; p.gold = 9000; add(p, 'iron_ore', 99); add(p, 'hush_shard', 30);
    const copy = structuredClone(p);
    expect(sharpen(p, 'katana', 11)).toBe(false); expect(p).toEqual(copy);
  });
});
const storage = (fault?: 'read' | 'archive' | 'auto') => {
  const m = new Map<string, string>(), store = new SaveStore({
    getItem: k => { if (fault === 'read') throw Error('blocked'); return m.get(k) ?? null; },
    setItem: (k, s) => {
      if (fault === 'auto' && k.endsWith('.auto')) throw Error('full');
      m.set(k, fault === 'archive' && k.endsWith('.slot1') ? 'damaged' : s);
    },
    removeItem: k => { m.delete(k); }
  });
  return { store, m };
};
describe('Second Journey', () => {
  it.each([1, 2])('keeps the hero, archives ending %i, resets story keys and starts on the surface', ending => {
    const { store } = storage(), old = newGame('legend');
    expect(nextJourney(old)).toBeNull(); expect(store.beginJourney('slot1', old)).toBe(false);
    old.world.flags.ending = ending; old.world.zone = 'belfry'; old.world.pos = [14, 118, -250];
    old.player.level = 14; old.player.blades.odachi = 7; old.player.seals.push('regent'); old.player.tempers.odachi.push('keen');
    add(old.player, 'voice_flame'); add(old.player, 'undercroft_key'); add(old.player, 'iron_ore', 8);
    old.quests.m1 = { done: true, stage: 2, progress: [] }; old.world.bells.push('b_belfry');
    old.player.trials.rime = { rank: 1, best: [91, 0, 0] };
    const copy = structuredClone(old);
    expect(store.beginJourney('slot1', old)).toBe(true); expect(old).toEqual(copy);
    const backup = store.read('slot1')!, next = store.read('auto')!;
    expect(backup.world.flags.ending).toBe(ending); expect(backup.world.pos).toEqual(old.world.pos);
    expect(count(backup.player, 'voice_flame')).toBe(1);
    expect(next.world.journey).toBe(1); expect(next.quests).toEqual({}); expect(next.world.flags).toEqual({});
    expect(next.world.zone).toBe('vale'); expect(next.world.bells).toEqual([]);
    expect(next.world.pos.every(Number.isNaN)).toBe(true); expect(next.player.difficulty).toBe('legend');
    expect(next.player.blades.odachi).toBe(7); expect(next.player.tempers.odachi).toEqual(['keen']);
    expect(next.player.level).toBe(14); expect(next.player.trials.rime).toEqual(old.player.trials.rime);
    expect(count(next.player, 'iron_ore')).toBe(8); expect(count(next.player, 'undercroft_key')).toBe(0);
    expect(count(next.player, 'voice_flame')).toBe(0);
    next.world.flags.ending = 2; expect(nextJourney(next)!.world.journey).toBe(2);
  });
  it('orders real millisecond timestamps correctly when choosing Continue', () => {
    const { store, m } = storage();
    const s = newGame(), first = 1800000000000;
    m.set('ninthbell.save.auto', JSON.stringify({ ...s, savedAt: first }));
    m.set('ninthbell.save.slot3', JSON.stringify({ ...s, savedAt: first + 1 }));
    expect(store.latest()?.slot).toBe('slot3');
    expect(store.read('auto')?.savedAt).toBe(first);
  });
  it('preserves occupied, damaged and backup-only slots', () => {
    const { m, store } = storage(), current = newGame(); current.world.flags.ending = 1;
    expect(store.beginJourney('auto', current)).toBe(false);
    store.write('slot1', current); m.set('ninthbell.save.slot2.bak', 'damaged'); m.set('ninthbell.save.slot3', '');
    expect(store.freeSlot()).toBeUndefined(); const before = [...m];
    for (const slot of ['slot1', 'slot2', 'slot3'] as const) expect(store.beginJourney(slot, current)).toBe(false);
    expect([...m]).toEqual(before);
  });
  it.each(['read', 'archive', 'auto'] as const)('fails closed on a failed %s without replacing the previous autosave', fault => {
    const { m, store } = storage(fault), current = newGame();
    current.world.flags.ending = 1; const original = JSON.stringify(current); m.set('ninthbell.save.auto', original);
    expect(store.beginJourney('slot1', current)).toBe(false);
    expect(m.get('ninthbell.save.auto')).toBe(original);
    if (fault === 'auto') expect(store.read('slot1')?.world.flags.ending).toBe(1);
  });
  it('adds a veteran opening and scales old bosses without changing their model or original definition', () => {
    const d = ENEMIES.wolf, old = structuredClone(d), enhanced = onJourney(d, 1, 0);
    expect(onJourney(d, 0, 0)).toBe(d); expect(enhanced.attacks.length).toBeGreaterThan(d.attacks.length);
    expect(enhanced.hp).toBeGreaterThan(d.hp); expect(enhanced.radius).toBe(d.radius); expect(d).toEqual(old);
    for (const id of ['regent', 'ember', 'kinryu']) expect(onJourney(ENEMIES[id], 1, -1).hp).toBeGreaterThan(ENEMIES[id].hp);
  });
});

describe('verified saves after the credits', () => {
  it('can read the primary slot back with the same ending and position', () => {
    const { store } = storage(), data = newGame();
    data.world.flags.ending = 2;
    data.world.pos = [0, 8, 108.6];
    expect(store.writeVerified('auto', data)).toBe(true);
    const saved = store.read('auto')!;
    expect(saved.world.flags.ending).toBe(2);
    expect(saved.world.pos).toEqual(data.world.pos);
  });

  it.each(['missing', 'stale', 'damaged', 'blocked'])('refuses a %s primary even with a readable backup', fault => {
    const old = newGame(), data = newGame();
    data.world.flags.ending = 1;
    const key = 'ninthbell.save.auto', raw = JSON.stringify(old);
    const slots = new Map([[key, raw]]);
    let attempted = false;
    const store = new SaveStore({
      getItem: k => {
        if (k === key && attempted && fault === 'blocked') throw Error('read denied');
        return slots.get(k) ?? null;
      },
      setItem: (k, s) => {
        if (k !== key) { slots.set(k, s); return; }
        attempted = true;
        if (fault === 'missing') slots.delete(k);
        if (fault === 'damaged') slots.set(k, '{');
        if (fault === 'blocked') slots.set(k, s);
      },
      removeItem: k => { slots.delete(k); },
    });
    expect(store.writeVerified('auto', data)).toBe(false);
    expect(attempted).toBe(true);
    expect(slots.get(key + '.bak')).toBe(raw);
  });
});
