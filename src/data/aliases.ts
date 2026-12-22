/**
 * Old names for things that were renamed, so that saves made before still open. Write `old: 'new'` here whenever an id changes; an id that
 * is dropped for good needs no entry. Applied to every save as it is read. Titles, names and text are not ids and can change freely.
 */
export const ALIASES: Record<'quests' | 'flags' | 'items' | 'foes' | 'places' | 'bells' | 'things' | 'zones', Record<string, string>> = { quests: {}, flags: {}, items: {}, foes: {}, places: {}, bells: {}, things: {}, zones: {} };
type Loose = Record<string, any>;
/** Renames in place. Leaves anything malformed alone: the reader deals with that. */
export function renameSave(d: Loose, A = ALIASES): Loose {
  const keys = (o: unknown, m: Record<string, string>) => { if (!o || typeof o !== 'object' || Array.isArray(o)) return; const r = o as Loose; for (const k in m) if (Object.hasOwn(r, k)) { r[m[k]] ??= r[k]; delete r[k]; } };
  const list = (o: Loose, k: string, m: Record<string, string>) => { if (Array.isArray(o[k])) o[k] = o[k].map((x: unknown) => (typeof x === 'string' ? m[x] ?? x : x)); }, one = (s: Loose | null) => { if (s && typeof s === 'object' && A.items[s.id]) s.id = A.items[s.id]; };
  const p = d.player, w = d.world; keys(d.quests, A.quests); if (typeof w.tracked === 'string') w.tracked = A.quests[w.tracked] ?? w.tracked; keys(w.flags, A.flags); keys(w.harvested, A.things); list(w, 'opened', A.things); list(w, 'defeated', A.foes); list(w, 'discovered', A.places); list(w, 'bells', A.bells); if (typeof w.lastBell === 'string') w.lastBell = A.bells[w.lastBell] ?? w.lastBell; if (typeof w.zone === 'string') w.zone = A.zones[w.zone] ?? w.zone;
  if (Array.isArray(p.inv)) p.inv.forEach(one); if (p.equip && typeof p.equip === 'object') Object.values(p.equip as Loose).forEach(one); for (const k of ['bestiary', 'trials']) keys(p[k], A.foes); return d;
}
