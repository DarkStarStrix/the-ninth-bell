import { describe, expect, it, vi } from 'vitest';
import { Scene } from 'three';
import type { Game } from '../src/core/Game';
import { emptyTally } from '../src/combat/Battle';
import { Interactions } from '../src/game/Interactions';

function setup() {
  const game = {
    player: { x: 0, y: 0, z: 0, state: 'move', busy: 0, dead: false, facing: () => 1 },
    world: { scene: new Scene(), particles: { emit: vi.fn() }, things: [] },
    settings: { autoLoot: true }, phys: { los: vi.fn(() => true) },
    combat: { tally: emptyTally(100), inCombat: 2 },
    audio: { play: vi.fn() }, gold: vi.fn(), give: vi.fn(), npcs: [],
  };
  const loot = new Interactions(game as unknown as Game);
  return { game, loot };
}
describe('enemy purses', () => {
  it('credits nearby drops while the killing blow and its battle are still current', () => {
    const { game, loot } = setup();
    loot.drop(3.99, 1.79, 0, [['iron_ore', 2]], 11);
    expect(game.give).toHaveBeenCalledWith('iron_ore', 2);
    expect(game.gold).toHaveBeenCalledWith(11);
    expect(game.combat.tally.gold).toBe(11);
    expect(loot.drops).toHaveLength(0);
    expect(game.world.scene.children).toHaveLength(0);
    loot.update(2);
    expect(game.gold).toHaveBeenCalledTimes(1);
    expect(game.give).toHaveBeenCalledTimes(1);
  });

  it.each([[4, 0], [0, 1.8], [0, -1.8]])('leaves a bag at x=%s, y=%s until the player approaches', (x, y) => {
    const { game, loot } = setup();
    loot.drop(x, y, 0, [], 8);
    loot.update(1);
    expect(game.gold).not.toHaveBeenCalled();
    expect(game.world.scene.children).toHaveLength(1);
    game.player.x = x; game.player.y = y;
    loot.update(1 / 60);
    expect(game.gold).toHaveBeenCalledWith(8);
    expect(game.combat.tally.gold).toBe(8);
    expect(game.world.scene.children).toHaveLength(0);
  });

  it('honours walls and death, even for the interact prompt', () => {
    const { game, loot } = setup();
    game.phys.los.mockReturnValue(false);
    loot.drop(1, 0, 0, [], 5);
    loot.update(1);
    expect(loot.target).toBeNull();
    game.player.dead = true;
    game.phys.los.mockReturnValue(true);
    loot.update(1);
    expect(game.gold).not.toHaveBeenCalled();
    expect(loot.target).toBeNull();
    game.player.dead = false;
    loot.update(1);
    expect(game.gold).toHaveBeenCalledTimes(1);
  });

  it('keeps manual loot on the ground and prevents a stale click or later fight taking credit', () => {
    const { game, loot } = setup();
    game.settings.autoLoot = false;
    const first = game.combat.tally;
    loot.drop(1, 0, 0, [], 12);
    loot.update(1);
    expect(game.gold).not.toHaveBeenCalled();
    const target = loot.target!;
    expect(target.label).toBe('Pick up coins');
    game.combat.tally = emptyTally(100);
    target.go(); target.go();
    expect(game.gold).toHaveBeenCalledTimes(1);
    expect(first.gold).toBe(0);
    expect(game.combat.tally.gold).toBe(0);
    expect(game.world.scene.children).toHaveLength(0);
  });

  it('does not award a cleared purse after leaving the area', () => {
    const { game, loot } = setup();
    game.settings.autoLoot = false;
    loot.drop(1, 0, 0, [], 8);
    loot.update(1);
    const target = loot.target!;
    loot.clearDrops();
    target.go();
    expect(game.gold).not.toHaveBeenCalled();
    expect(game.world.scene.children).toHaveLength(0);
  });
});
