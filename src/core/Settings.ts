export type Quality = 'low' | 'medium' | 'high';
export const ACTIONS = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', jump: 'Jump', dodge: 'Dodge', interact: 'Interact, execute', lock: 'Target lock', quick: 'Healing draught', command: 'Command menu', art: 'Weapon art, best for the moment', swap: 'Next blade', repeat: 'Repeat last art', bell: 'Ring the handbell',
  dispel: 'Dispel enchantment', sheath: 'Draw or sheathe sword', dive: 'Dive (hold), jump to surface',
  fire: 'Chant Fire', ice: 'Chant Ice', wind: 'Chant Wind', thunder: 'Chant Thunder', golden: 'Chant Golden', inventory: 'Belongings', arms: 'Dragon Arms', journal: 'Journal', map: 'Map', save: 'Quick save',
} as const;
export type Action = keyof typeof ACTIONS;
export const DEFAULT_BINDS: Record<Action, string> = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', dodge: 'ControlLeft', interact: 'KeyE', lock: 'KeyQ', quick: 'KeyR', command: 'KeyF', art: 'KeyT', swap: 'Tab', repeat: 'KeyY', bell: 'KeyH', dispel: 'KeyU', sheath: 'Backquote', dive: 'KeyO', fire: 'KeyZ', ice: 'KeyX', wind: 'KeyV', thunder: 'KeyB', golden: 'KeyG', inventory: 'KeyI', arms: 'KeyK', journal: 'KeyJ', map: 'KeyM', save: 'F5' };
/** Keys with a fixed meaning: the four blades and the two overlays. */
export const FIXED_KEY = /^Digit[1-4]$|^F[34]$/;
export type FpsCap = 30 | 60;
export interface SettingsData { quality: Quality; sensitivity: number; invertY: boolean; shake: boolean; numbers: boolean; volMaster: number; volMusic: number; volSfx: number; volAmbient: number; fov: number; /** Frame rate limit. Halving it keeps a laptop cool. */ fpsCap: FpsCap; /** Shows the next useful move during a fight. */ cues: boolean; autoLoot: boolean; binds: Record<Action, string> }
export const DEFAULTS: SettingsData = { quality: 'medium', sensitivity: 1, invertY: false, shake: true, numbers: true, volMaster: 0.8, volMusic: 0.55, volSfx: 0.8, volAmbient: 0.7, fov: 58, fpsCap: 60, cues: true, autoLoot: true, binds: { ...DEFAULT_BINDS } };
const KEY = 'ninthbell.settings';
/** Keeps saved keys for actions that still exist. If an old choice now collides with another action or a fixed key, all return to default. */
function mergeBinds(saved: unknown): Record<Action, string> {
  const out = { ...DEFAULT_BINDS }, o = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>; for (const a of Object.keys(out) as Action[]) { const c = o[a]; if (a === 'repeat' && c === 'KeyT' && !o.art) continue; if (typeof c === 'string') out[a] = c; }
  // Backfill new actions without discarding a player's previously remapped controls.
  for (const a of ['dispel', 'sheath', 'dive'] as const) {
    if (!(a in o) && Object.keys(out).some(k => k !== a && out[k as Action] === out[a])) {
      // Each displaced default can use an existing action's freed default.
      out[a] = Object.values(DEFAULT_BINDS).find(k => !Object.values(out).includes(k)) ?? out[a];
    }
  }
  const codes = Object.values(out); return new Set(codes).size < codes.length || codes.some(c => FIXED_KEY.test(c)) ? { ...DEFAULT_BINDS } : out;
}
// A lighter launch is an opt-in for this link, independent of the usual profile.
export const lowPowerLink = () => new URLSearchParams(globalThis.location?.search).has('cool');
export const streamLink = () => import.meta.env.MODE === 'stream' || new URLSearchParams(globalThis.location?.search).has('stream');
function storedSettings(): SettingsData {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...DEFAULTS, ...d, fpsCap: d.fpsCap === 30 ? 30 : 60, binds: mergeBinds(d.binds) }; } catch { return structuredClone(DEFAULTS); }
}
export function loadSettings(): SettingsData {
  const settings = storedSettings();
  if (lowPowerLink()) { settings.quality = 'low'; settings.fpsCap = 30; }
  else if (streamLink()) {
    if (settings.quality === 'high') settings.quality = 'medium';
    settings.fpsCap = 60;
  }
  return settings;
}
export function saveSettings(s: SettingsData) {
  try {
    if (lowPowerLink() || streamLink()) {
      const { quality, fpsCap } = storedSettings();
      s = { ...s, quality, fpsCap };
    }
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* storage unavailable: settings last for the session */ }
}
export interface QualityProfile { pixelRatio: number; shadow: number; shadowRange: number; grass: number; grassRange: number; msaa: number; reflections: boolean; shafts: boolean; treeNear: number; lights: number }
export const QUALITY: Record<Quality, QualityProfile> = {
  low: { pixelRatio: 0.8, shadow: 1024, shadowRange: 38, grass: 14000, grassRange: 38, msaa: 0, reflections: false, shafts: false, treeNear: 45, lights: 3 },
  medium: { pixelRatio: 1, shadow: 2048, shadowRange: 50, grass: 42000, grassRange: 56, msaa: 2, reflections: false, shafts: true, treeNear: 75, lights: 4 },
  high: { pixelRatio: 1.5, shadow: 3072, shadowRange: 62, grass: 85000, grassRange: 74, msaa: 4, reflections: true, shafts: true, treeNear: 110, lights: 6 },
};
export const keyLabel = (code: string) => code.replace(/^Key|^Digit/, '').replace('Backquote', '` (below Esc)').replace('ControlLeft', 'Ctrl').replace('ShiftLeft', 'Shift').replace('Escape', 'Esc');
