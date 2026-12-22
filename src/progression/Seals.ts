import type { PlayerState } from '../core/GameState';
/** Seals: one from each great or named foe. Pressed into a page of the scroll, a Seal leaves its keeper's mark there: one thing that happens while that page is in use. */
export interface Keeper { name: string; mark: string; text: string }
export const SEALS: Record<string, Keeper> = {
  alpha: { name: 'the Grey Matron', mark: 'Her Grudge', text: 'At every fifteenth hit of a combo, a grey wolf that is not there leaps at your foe.' },
  marl: { name: 'Red Marl', mark: 'A Third Opinion', text: 'Every third deflect is answered by a red greatsword, swung by nobody.' },
  guardian: { name: 'the Stone Listener', mark: 'Patience, Lost', text: 'If your guard is broken, the ground answers and throws everyone back.' },
  keysinger: { name: 'the singer with the key', mark: 'Half a Lullaby', text: 'When a chant is finished, foes close by forget what they were doing.' },
  regent: { name: 'Edric Carrow', mark: 'By Order', text: 'Breaking a stance tolls a bell, and every attack nearby stops at once.' },
  warden: { name: 'the Antlered Warden', mark: 'Listening Roots', text: 'A deflect rings like a chime, and roots catch the nearest other foe.' },
  precentor: { name: 'the Drowned Precentor', mark: 'Tenth Note', text: 'Every tenth hit of a combo sounds a note that makes your foe lose its place.' },
  founder: { name: 'the Founder', mark: 'The Ladle', text: 'A heavy cut held to the full splashes molten bronze where it lands.' },
  kinryu: { name: 'the Golden Dragon', mark: 'A Smaller Sun', text: 'Your executions are finished by a very small golden dragon.' },
};
export function inscription(id: string): Keeper {
  return SEALS[keeperOf(id)];
}

type P = Pick<PlayerState, 'seals' | 'pages' | 'blades'>;
/** The smith breaks one Seal to take a blade past +5, and another past +8. */
export const SEAL_STEPS = [5, 8];
export const sealsAtSmith = (p: P) => Object.values(p.blades).reduce((n, b) => n + SEAL_STEPS.filter(s => b > s).length, 0);
export const sealsLeft = (p: P) => p.seals.length - Object.keys(p.pages).length - sealsAtSmith(p);
/** Whose Seal it is. The same foe can give another on a later journey or in a trial. */
export const keeperOf = (seal: string) => seal.split('@')[0];
export const sealId = (foe: string, from: string | number = 0) => (from ? `${foe}@${from}` : foe);
export function addSeal(p: P, id: string): boolean { if (p.seals.includes(id) || !SEALS[keeperOf(id)]) return false; p.seals.push(id); return true; }
/** Seals not pressed into any page. */
export const loose = (p: P) => p.seals.filter(s => !Object.values(p.pages).includes(s));
