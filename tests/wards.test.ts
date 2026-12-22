import { afterEach, describe, expect, it } from 'vitest';
import { AssetManager } from '../src/core/AssetManager';
import { EventBus } from '../src/core/EventBus';
import { newGame } from '../src/core/GameState';
import { FANGS } from '../src/data/fangs';
import { BUILT } from '../src/data/voices';
import { Physics } from '../src/physics/Physics';
import { QuestLog } from '../src/quests/QuestLog';
import { Builder } from '../src/world/Builder';
import { dungeon } from '../src/world/dungeons';
import { buildLair } from '../src/world/dungeons/elemental';
import { SCENES } from '../src/data/scenes';
import { viewOf } from '../src/data/dialogue';
import { settle } from '../src/quests/settle';
import { add } from '../src/inventory/Inventory';

describe('restoring the two dungeon gates', () => {
  it.each(FANGS.slice(2))('$zone keeps the keeper and the dragon behind separate barriers', async f => {
    const assets = new AssetManager(), phys = await Physics.create();
    try {
      const b = new Builder(assets, phys, () => 0);
      const job = buildLair({ def: dungeon(f.zone)!, b, phys, assets });
      let part = job.next();
      while (!part.done) part = job.next();
      // The branches in the stone point to unobstructed gaps between piers.
      // A person should fit all the way up to the two control plinths.
      phys.step();
      for (const sign of [-1,1]) {
        const z = f.zone === 'foundry' && sign>0 ? 66.1 : 78;
        const distance = phys.sweep(f.ox, 1.15, z, sign, 0, 0, .4, 12);
        expect(distance).toBeCloseTo(12);
        const front = f.zone === 'choir' ? 62.68 : 63.1;
        const x = f.ox+sign*6.5;
        expect(part.value.solid(x,front-.2)).toBe(true);
        expect(part.value.solid(x,front+.2)).toBe(false);
        expect(phys.ray(x,1,65,0,0,-1,8)).toBeCloseTo(65-front,1);
      }
      const restore = part.value.logic!.restore!;
      const west = f.zone + '_west', east = f.zone + '_east';
      const bars = () => phys.ray(f.ox, 1, 65, 0, 0, -1, 54);
      for (const flags of [{}, { [east]: 1 }, { [west]: 1 }]) {
        restore(flags);
        expect(bars()).toBeCloseTo(3.8, 1);
      }
      const both = { [west]: 1, [east]: 1 };
      restore(both);
      expect(bars()).toBeCloseTo(32.8, 1);
      const player = phys.body(0.38, 1.8);
      player.teleport(f.ox, 0, 35);
      const advance = () => { for (let frame = 0; frame < 135; frame++) {
        phys.step();
        player.move(0, -21 / 3600, -7 / 60);
      } };
      advance();
      expect(player.pos.z).toBeGreaterThan(32);
      expect(player.pos.z).toBeLessThan(33);
      restore({ ...both, [f.keeper + '_open']: 1 });
      expect(bars()).toBe(54);
      advance();
      expect(player.pos.z).toBeLessThan(18);
      player.dispose();
      restore({});
      expect(bars()).toBeCloseTo(3.8, 1);
    } finally { phys.world.free(); }
  });
});

describe('quest guidance in the branch the player actually entered', () => {
  const before = [...BUILT];
  afterEach(() => { BUILT.clear(); for (const id of before) BUILT.add(id); });
  it('tracks each local Fang ahead of an earlier objective and skips completed objectives', () => {
    for (const z of ['rootvault', ...FANGS.map(f => f.zone)]) BUILT.add(z);
    const s = newGame(), log = new QuestLog(s, new EventBus());
    const flags = s.world.flags;
    flags.root_open = flags.choir_open = 1;
    log.start('m2');
    const at = (z: string) => log.nextAim('m2', z)?.at;
    expect(at('vale')).toBe('gale/heart');
    expect(at('rootvault')).toBe('gale/heart');
    expect(at('mine')).toBe('storm/heart');
    expect(at('storm')).toBe('storm/heart');
    expect(at('choir')).toBe('choir/choir_west');
    flags.choir_west = 1;
    expect(at('choir')).toBe('choir/choir_east');
    flags.choir_east = 1;
    expect(at('choir')).toBe('choir/precentor');
    s.world.defeated.push('precentor');
    expect(at('choir')).toBe('choir/heart');
    s.quests.m2.progress[2] = 1;
    expect(at('choir')).toBe('gale/heart');
    s.quests.m2.progress[0] = 1;
    expect(at('gale')).toBe('storm/heart');
  });
});

it('lets a returning player hear Flame when earned and keeps the final choice clear of new voice memories', () => {
  const echo = SCENES.find(x => x.id === 'echo_flame')!;
  const fresh = newGame();
  add(fresh.player, 'voice_flame');
  expect(echo.when(viewOf(fresh))).toBe(true);
  const old = newGame();
  old.world.defeated.push('regent', 'kinryu');
  const before = BUILT.has('foundry');
  try {
    BUILT.add('foundry');
    settle(old);
    const v = viewOf(old);
    expect(v.has('voice_flame')).toBe(true);
    expect(echo.when(v)).toBe(false);
    expect(v.flag('heard_flame')).toBe(false);
  } finally { if (!before) BUILT.delete('foundry'); }
});

it('suspends the old Undercroft objective through the Foundry and resumes at the gate without losing its key', () => {
  const s = newGame(), before = BUILT.has('foundry'), bus = new EventBus();
  const log = new QuestLog(s, bus);
  s.world.flags.gate_open = 1;
  s.quests.m2 = { stage: 1, progress: [], done: true };
  s.quests.m3 = { stage: 1, progress: [0] };
  s.world.tracked = 'm3';
  add(s.player, 'undercroft_key');
  BUILT.add('foundry');
  try {
    for (const id of settle(s)) log.start(id);
    expect(s.quests.m3).toMatchObject({ stage: 1, progress: [0] });
    expect(log.active()).toEqual(['m_flame']);
    expect(log.isActive('m3')).toBe(false);
    expect(s.world.tracked).toBe('m_flame');
    expect(settle(s)).toEqual([]);
    expect(viewOf(s).has('voice_flame')).toBe(false);
    bus.emit('reach', { id: 'foundry' });
    add(s.player, 'voice_flame');
    bus.emit('collect', { id: 'voice_flame', qty: 1 });
    s.world.flags.anselm_met = 1;
    bus.emit('flag', { id: 'anselm_met' });
    expect(log.isDone('m_flame')).toBe(true);
    expect(log.isActive('m3')).toBe(true);
    expect(s.world.tracked).toBe('m3');
    expect(log.nextAim('m3', 'undercroft')?.at).toBe('innergate');
    expect(viewOf(s).has('undercroft_key')).toBe(true);
    expect(settle(s)).toEqual([]);
  } finally { if (!before) BUILT.delete('foundry'); }
});
