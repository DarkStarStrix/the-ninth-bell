import { nextJourney } from '../progression/Journey';
import { legalTempers } from '../progression/Temper';
import { DIFFICULTY, SAVE_VERSION, newGame, type SaveData } from '../core/GameState';
import { ITEMS, SLOTS as WORN } from '../data/items';
import { WEAPON_IDS } from '../data/dragon';
import { ENEMIES } from '../data/enemies';
import { QUEST } from '../data/quests';
import { renameSave } from '../data/aliases';
import { MAX_LEVEL, MAX_SHARP } from '../progression/Stats';
import { SEALS, addSeal, keeperOf } from '../progression/Seals';
import { canFollow } from '../progression/Bonds';
import { tidyScroll } from '../progression/Scroll';

export const SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SaveSlot = (typeof SLOTS)[number];
export type Migration = (d: any) => any;
/** migrations[n] upgrades a version-n save to version n+1. */
export const migrations: Record<number, Migration> = {
  1: d => { d.world.bells ??= []; d.world.harvested ??= {}; return d; },
  2: d => { d.player.origin ??= 'watch'; d.world.tracked ??= null; return d; },
  // Dragon Arms: found weapons become fittings, seals and tsuba; points already spent become growth.
  3: d => {
    const p = d.player, up = (s: any) => (s && RENAMED[s.id] !== undefined ? (RENAMED[s.id] ? { ...s, id: RENAMED[s.id] } : null) : s), old = p.attrs ?? {}, g = (k: string) => Math.max(0, (Number(old[k]) || 5) - 5);
    p.inv = (Array.isArray(p.inv) ? p.inv : []).map(up).filter(Boolean); const eq: any = {}; for (const k in p.equip ?? {}) { const s = up(p.equip[k]), kind = s && ITEMS[s.id]?.kind; if (!s) continue; if (WORN.includes(kind as never) && !eq[kind]) eq[kind] = s; else p.inv.push(s); } p.equip = eq; p.attrs = { str: 10 + g('str') * 2, end: 10 + (g('vit') + g('end')) * 1.5, dex: 10 + g('dex') * 2, agi: 10 + g('end'), mag: 10 + (g('int') + g('mnd')) * 1.5 };
    p.name = 'Alaric Veyne'; delete p.look; delete p.skills; delete p.hotbar; delete p.skillPoints; delete p.attrPoints; delete p.origin; p.wm = Object.fromEntries(WEAPON_IDS.map(w => [w, Math.min(260, (p.level ?? 1) * 22)])); p.dm = Math.min(320, (p.level ?? 1) * 24); return d;
  },
  // The story learned to speak between chapters. Whoever is already past a scene is not shown it out of order; the voices themselves still have their say.
  4: d => {
    const w = d.world, f = (w.flags = w.flags && typeof w.flags === 'object' ? w.flags : {}), inv = Array.isArray(d.player.inv) ? d.player.inv : [], n = ['voice_root', 'voice_stone', 'voice_water'].filter(v => inv.some((s: any) => s?.id === v)).length;
    if (n) f.edric = n; if (f.ending) { f.ido = 3; f.edric = 4; f.heard_root = f.heard_stone = f.heard_water = 1; } else if (f.gate_open) f.ido = 2; else if (n) f.ido = 1; return d;
  },
  // Levels go on, points come from levels, and every great foe already laid to rest has left its Seal.
  5: d => {
    const p = d.player, w = d.world, down = Array.isArray(w.defeated) ? w.defeated : []; p.scroll = []; p.pages = {}; p.trials = {}; p.tempers = {}; p.seals = Object.keys(SEALS).filter(k => down.includes(k) || (k === 'marl' && w.flags?.marl_peace)); p.news = 1; return d;
  },
};
const RENAMED: Record<string, string> = { ringers_blade: '', wood_axe: 'iron_menuki', fennick_sabre: 'fennick_cord', bone_blade: 'bone_menuki', marl_cleaver: 'marl_knot', cinder_edge: 'cinder_habaki', hollow_axe: 'hollow_habaki', birch_staff: 'birch_seal', hush_staff: 'hush_seal', hunting_crossbow: 'wind_seal', corin_bow: 'corin_seal', bone_arbalest: 'ossuary_seal', round_shield: 'oak_tsuba', square_shield: 'watch_tsuba', spike_shield: 'thorn_tsuba', regent_shield: 'regent_tsuba' };
const num = (v: unknown, dflt: number, lo = -1e9, hi = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/** Parses, migrates and sanitises a save. Returns null when it cannot be trusted at all. */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    let d = JSON.parse(raw);
    if (!d || typeof d !== 'object' || typeof d.version !== 'number' || !d.player || !d.world) return null;
    if (d.version > SAVE_VERSION) return null;
    while (d.version < SAVE_VERSION) { const m = migrations[d.version]; if (!m) return null; d = m(d); d.version++; }
    renameSave(d);
    const base = newGame(DIFFICULTY[d.player.difficulty as 'story'] ? d.player.difficulty : 'adventurer');
    const p = { ...base.player, ...d.player, name: base.player.name, look: base.player.look, difficulty: base.player.difficulty, attrs: { ...base.player.attrs } }, w = { ...base.world, ...d.world };
    p.level = Math.floor(num(p.level, 1, 1, MAX_LEVEL)); p.xp = num(p.xp, 0, 0); p.gold = Math.floor(num(p.gold, 0, 0)); p.hp = num(p.hp, 9999, 1); p.mp = num(p.mp, 9999, 0); p.sp = num(p.sp, 9999, 0);
    p.inv = (Array.isArray(p.inv) ? p.inv : []).filter((s: any) => s && ITEMS[s.id] && s.qty > 0);
    if (!p.equip || typeof p.equip !== 'object') p.equip = {}; for (const k in p.equip) if (!p.equip[k] || ITEMS[p.equip[k].id]?.kind !== k) delete p.equip[k];
    for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = num(d.player.attrs?.[k], 10, 10, 60);
    p.blades = { ...base.player.blades }; p.wm = { ...base.player.wm }; for (const k of WEAPON_IDS) { p.blades[k] = Math.floor(num(d.player.blades?.[k], 0, 0, MAX_SHARP)); p.wm[k] = num(d.player.wm?.[k], 0, 0); } p.dm = num(d.player.dm, 0, 0); if (!WEAPON_IDS.includes(p.active)) p.active = 'katana';
    p.bestiary = Object.fromEntries(Object.entries(d.player.bestiary ?? {}).filter(([k, v]: [string, any]) => ENEMIES[k] && v && Array.isArray(v.el)).map(([k, v]: [string, any]) => [k, { seen: num(v.seen, 0, 0), kills: num(v.kills, 0, 0), el: v.el.map(String) }]));
    const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []), rec = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
    // A save from another campaign must never replace a Vale slot.
    if ('watch' in w) return null;
    p.seals = [];
    const earned = list(d.player.seals).filter(s => !s.includes('@ren_'));
    for (const s of earned) addSeal(p,s);
    p.scroll = list(d.player.scroll); p.pages = Object.fromEntries(Object.entries(rec(d.player.pages)).filter(([, s]) => typeof s === 'string' && SEALS[keeperOf(s)])); p.tempers = Object.fromEntries(WEAPON_IDS.map(k => [k, legalTempers(p.blades[k], list(rec(d.player.tempers)[k]))])) as typeof p.tempers; tidyScroll(p);
    p.trials = Object.fromEntries(Object.entries(rec(d.player.trials)).filter(([k, t]) => ENEMIES[k] && t && Array.isArray(t.best)).map(([k, t]) => [k, { rank: Math.floor(num(t.rank, 0, 0, 3)), best: [0, 1, 2].map(i => num(t.best[i], 0, 0)) }])); if (p.news) p.news = 1; else delete p.news;
    const quests: SaveData['quests'] = {};
    for (const id in d.quests ?? {}) { const q = d.quests[id]; if (QUEST[id] && q && !q.done && typeof q.at === 'string') { const k = QUEST[id].stages.findIndex(s => s.id === q.at); if (k >= 0 && k !== q.stage) { q.stage = k; q.progress = QUEST[id].stages[k].objectives.map((_: unknown, i: number) => (typeof q.progress?.[i] === 'number' ? q.progress[i] : 0)); } } if (QUEST[id] && q && (q.done || (q.stage >= 0 && q.stage < QUEST[id].stages.length))) quests[id] = { stage: q.stage, progress: Array.isArray(q.progress) ? q.progress : [], ...(typeof q.at === 'string' && !q.done ? { at: q.at } : {}), ...(q.done ? { done: true } : {}) }; }
    for (const k of ['discovered', 'bells', 'opened', 'defeated', 'seen'] as const) if (!Array.isArray(w[k])) w[k] = [];
    for (const k of ['flags', 'harvested'] as const) if (!w[k] || typeof w[k] !== 'object') w[k] = {}; w.hours = num(w.hours, 7, 0, 24); w.yaw = num(w.yaw, 0); w.day = Math.floor(num(w.day, 1, 1)); for (const k of ['playSeconds', 'deaths', 'kills'] as const) w[k] = num(w[k], 0, 0);
    if ('journey' in w) w.journey = Math.floor(num(w.journey, 0, 0, 999999));
    if (!Array.isArray(w.pos) || w.pos.some((v: unknown) => typeof v !== 'number' || !Number.isFinite(v))) w.pos = [NaN, NaN, NaN];
    if (!canFollow({ quests }, p.bond)) delete p.bond;
    return { version: SAVE_VERSION, savedAt: num(d.savedAt, 0, 0, 8640000000000000), player: p, quests, world: w };
  } catch { return null; }
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Browsers may block storage outright. The game then plays normally and says so when a save fails. */
const browserStore = (): Store => { try { return localStorage; } catch { return { getItem: () => null, setItem: () => { throw new Error('storage blocked'); }, removeItem: () => {} }; } };
export class SaveStore {
  constructor(private ls: Store = browserStore()) {}
  private key(s: SaveSlot) { return 'ninthbell.save.' + s; }
  private decode(text: string | null) {
    return parseSave(text);
  }
  write(slot: SaveSlot, d: SaveData): boolean {
    if ('watch' in d.world) return false;
    try {
      const raw = JSON.stringify({ ...d, savedAt: Date.now() }), prev = this.ls.getItem(this.key(slot));
      if (prev && this.decode(prev)) this.ls.setItem(this.key(slot) + '.bak', prev);
      this.ls.setItem(this.key(slot), raw); return true;
    } catch { return false; }
  }
  /** A damaged or backup-only slot is still somebody's save. */
  freeSlot(): SaveSlot | undefined {
    try { return SLOTS.find(s => s !== 'auto' && this.ls.getItem(this.key(s)) === null && this.ls.getItem(this.key(s) + '.bak') === null); }
    catch { return undefined; }
  }
  /** Before leaving a finished game, verify the primary copy, never its backup. */
  writeVerified(slot: SaveSlot, data: SaveData): boolean {
    if (!this.write(slot, data)) return false;
    try {
      const raw = this.ls.getItem(this.key(slot)), loaded = this.decode(raw);
      return !!loaded && JSON.stringify({ ...data, savedAt: loaded.savedAt }) === raw;
    } catch { return false; }
  }
  /** A failed second write leaves the verified manual archive in place. */
  beginJourney(archive: SaveSlot, current: SaveData): boolean {
    if (archive === 'auto' || archive !== this.freeSlot()) return false;
    const next = nextJourney(current);
    return !!next && this.writeVerified(archive, current) && this.writeVerified('auto', next);
  }
  /** Falls back to the previous good copy when the newest one is damaged. */
  read(slot: SaveSlot): SaveData | null { return this.decode(this.ls.getItem(this.key(slot))) ?? this.decode(this.ls.getItem(this.key(slot) + '.bak')); }
  remove(slot: SaveSlot) { this.ls.removeItem(this.key(slot)); this.ls.removeItem(this.key(slot) + '.bak'); }
  latest(): { slot: SaveSlot; data: SaveData } | null { return SLOTS.map(slot => ({ slot, data: this.read(slot)! })).filter(x => x.data).sort((a, b) => b.data.savedAt - a.data.savedAt)[0] ?? null; }
}
