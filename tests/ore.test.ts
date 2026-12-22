import { it, expect } from 'vitest';
import { newGame } from '../src/core/GameState';
import { add, buy, count } from '../src/inventory/Inventory';

it('quotes a batch at the same rounded per-piece price as the shop', () => {
  const p = newGame().player;
  p.gold = 36;
  add(p, 'iron_ore', 97);
  // Four at 6 gold each with a 50% shop markup and 10% discount. Round each up to 9.
  expect(buy(p, 'oswin', 'iron_ore', 0.1, 4)).toBe(true);
  expect(p.gold).toBe(0);
  expect(count(p, 'iron_ore')).toBe(101);
  expect(p.inv.filter(i => i.id === 'iron_ore').map(i => i.qty)).toEqual([99, 2]);
});

it('never buys a partial order or treats an invalid amount as a sale', () => {
  const p = newGame().player;
  p.gold = 35;
  const before = structuredClone(p);
  for (const qty of [4, 0, -2, 0.5, NaN, Infinity]) {
    expect(buy(p, 'oswin', 'iron_ore', 0, qty)).toBe(false);
    expect(p).toEqual(before);
  }
  expect(buy(p, 'bettany', 'iron_ore', 0, 2)).toBe(false);
  expect(p).toEqual(before);
});

it('keeps the single item price, including actual discounts', () => {
  const p = newGame().player;
  p.gold = 23;
  expect(buy(p, 'oswin', 'iron_ore', 0.2)).toBe(true);
  expect(buy(p, 'oswin', 'iron_ore', 0.2, 2)).toBe(false);
  expect(p.gold).toBe(15);
  expect(count(p, 'iron_ore')).toBe(1);
});
