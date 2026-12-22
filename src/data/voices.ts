import type { Element } from './dragon';
/** Zones that exist in this build. The game fills it in from the dungeon registry; until a zone is here, the story takes the way round it. */
export const BUILT = new Set<string>(['vale', 'mine', 'undercroft']);
/** The four tongues of the Ninth Bell, and the element each one lends its voice to. */
export const VOICES = ['voice_root', 'voice_stone', 'voice_water', 'voice_flame'] as const;
export const VOICE_OF: Partial<Record<Element, string>> = { wind: 'voice_root', thunder: 'voice_stone', ice: 'voice_water', fire: 'voice_flame' };
/** A held voice shortens its element's chant; all four together ease the golden one. */
export const VOICE_CHANT = 0.85, GOLDEN_EASE = 0.8;
type Bag = { inv: { id: string }[] };
export const holds = (p: Bag, id?: string) => !!id && p.inv.some(s => s.id === id);
export const voicesHeld = (p: Bag) => VOICES.filter(v => holds(p, v)).length;
export const chantEase = (p: Bag, el: Element) => (holds(p, VOICE_OF[el]) ? VOICE_CHANT : 1);
export const mindEase = (p: Bag, el: Element) => (el === 'golden' && voicesHeld(p) === 4 ? GOLDEN_EASE : 1);
