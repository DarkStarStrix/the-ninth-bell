import { MAX_SHARP } from '../progression/Temper';
import type { WeaponId } from '../data/dragon';
import { SEAL_STEPS, sealsLeft } from '../progression/Seals';
import { ITEMS, MAX_UPGRADE, RECIPES, SHOPS, SLOTS, upgradeCost, type Slot, type StatBlock } from '../data/items';
import type { PlayerState, Stack } from '../core/GameState';
/** All inventory, equipment, trade and crafting transactions. Pure functions over PlayerState; each either fully applies or changes nothing. */

export const count = (p: PlayerState, id: string) => p.inv.reduce((n, s) => n + (s.id === id ? s.qty : 0), 0);
export function add(p: PlayerState, id: string, qty = 1, up?: number) {
  const def = ITEMS[id]; if (!def || qty <= 0) return;
  const max = def.stack ?? 1;
  if (max > 1) for (const s of p.inv) if (s.id === id && s.qty < max && qty > 0) { const n = Math.min(max - s.qty, qty); s.qty += n; qty -= n; }
  while (qty > 0) { const n = Math.min(max, qty); p.inv.push(up ? { id, qty: n, up } : { id, qty: n }); qty -= n; }
}
export function remove(p: PlayerState, id: string, qty = 1): boolean {
  if (count(p, id) < qty) return false;
  for (let i = p.inv.length - 1; i >= 0 && qty > 0; i--) { const s = p.inv[i]; if (s.id !== id) continue; const n = Math.min(s.qty, qty); s.qty -= n; qty -= n; if (s.qty === 0) p.inv.splice(i, 1); }
  return true;
}
export function equip(p: PlayerState, index: number): boolean {
  const s = p.inv[index], def = s && ITEMS[s.id];
  if (!def || !SLOTS.includes(def.kind as Slot)) return false;
  const slot = def.kind as Slot, old = p.equip[slot];
  p.inv.splice(index, 1); if (old) p.inv.push(old); p.equip[slot] = s;
  return true;
}
export function unequip(p: PlayerState, slot: Slot): boolean { const s = p.equip[slot]; if (!s) return false; delete p.equip[slot]; p.inv.push(s); return true; }

/** Item stats including upgrade bonus (+12% per level on primary numbers). */
export function itemStats(s: Stack): StatBlock {
  const out: StatBlock = { ...ITEMS[s.id].stats }, k = 1 + (s.up ?? 0) * 0.12;
  for (const f of ['phys', 'elem', 'defense'] as const) if (out[f]) out[f] = Math.round(out[f]! * k * 10) / 10;
  return out;
}
export const buyPrice = (shop: string, id: string, discount = 0) => Math.ceil(ITEMS[id].value * SHOPS[shop].markup * (1 - discount));
export const sellPrice = (s: Stack) => Math.floor(ITEMS[s.id].value * 0.5 * (1 + (s.up ?? 0) * 0.3));
export function buy(p: PlayerState, shop: string, id: string, discount = 0, qty = 1): boolean {
  if (!SHOPS[shop]?.stock.includes(id) || !Number.isSafeInteger(qty) || qty < 1 || qty > (ITEMS[id].stack ?? 1)) return false;
  const price = qty * buyPrice(shop, id, discount);
  if (!Number.isSafeInteger(price) || price < 0 || p.gold < price) return false;
  p.gold -= price; add(p, id, qty); return true;
}
export function sell(p: PlayerState, index: number, qty = 1): boolean {
  const s = p.inv[index]; if (!s || ITEMS[s.id].kind === 'quest' || s.qty < qty || qty < 1) return false;
  p.gold += sellPrice(s) * qty; s.qty -= qty; if (!s.qty) p.inv.splice(index, 1); return true;
}
export function canCraft(p: PlayerState, recipeId: string, station: string) {
  const r = RECIPES.find(x => x.id === recipeId);
  return !!r && (r.station === 'any' || r.station === station) && p.gold >= r.gold && Object.entries(r.needs).every(([id, n]) => count(p, id) >= n);
}
export function craft(p: PlayerState, recipeId: string, station: string): boolean {
  if (!canCraft(p, recipeId, station)) return false;
  const r = RECIPES.find(x => x.id === recipeId)!;
  p.gold -= r.gold; for (const id in r.needs) remove(p, id, r.needs[id]); add(p, r.out, r.qty); return true;
}
export function canUpgrade(p: PlayerState, s?: Stack) {
  if (!s || (s.up ?? 0) >= MAX_UPGRADE || ITEMS[s.id].kind === 'charm') return false;
  const c = upgradeCost(s.up ?? 0); return p.gold >= c.gold && count(p, 'iron_ore') >= c.iron_ore && count(p, 'hush_shard') >= c.hush_shard;
}
export function upgrade(p: PlayerState, s?: Stack): boolean {
  if (!s || !canUpgrade(p, s)) return false;
  const c = upgradeCost(s.up ?? 0); p.gold -= c.gold; remove(p, 'iron_ore', c.iron_ore); if (c.hush_shard) remove(p, 'hush_shard', c.hush_shard);
  s.up = (s.up ?? 0) + 1; return true;
}
/** The four blades are sharpened, never replaced. */
/** Past +5 the smith needs a Seal to break at +6 and at +9. `max` stays at +5 until those steps are ready for the shop. */
export function canSharpen(p: PlayerState, w: WeaponId, max = MAX_UPGRADE) { const lv = p.blades[w], c = upgradeCost(lv); return lv < Math.min(max, MAX_SHARP) && (!SEAL_STEPS.includes(lv) || sealsLeft(p) > 0) && p.gold >= c.gold && count(p, 'iron_ore') >= c.iron_ore && count(p, 'hush_shard') >= c.hush_shard; }
export function sharpen(p: PlayerState, w: WeaponId, max = MAX_UPGRADE): boolean { if (!canSharpen(p, w, max)) return false; const c = upgradeCost(p.blades[w]); p.gold -= c.gold; remove(p, 'iron_ore', c.iron_ore); if (c.hush_shard) remove(p, 'hush_shard', c.hush_shard); p.blades[w]++; return true; }
