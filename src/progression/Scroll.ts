import type { WeaponId } from '../data/dragon';
import type { PlayerState } from '../core/GameState';
import { inscription, keeperOf, loose, sealsLeft } from './Seals';
/** The Dragon Scroll: five short pages. Points come from levels; what they buy changes how a move already known behaves. */
export type PageId = WeaponId | 'elements';
export interface Lesson { id: string; name: string; icon: string; /** The move it changes, and what happens before and after. */ move: string; was: string; now: string; /** Changes how something plays, rather than only a number. */ play: boolean }
/** One step of a page. Two lessons make a fork: only one of them can be held. */
export interface Step { cost: number; pick: Lesson[]; /** Beyond the Seal. */ deep?: boolean }
export interface Page { id: PageId; name: string; sub: string; icon: string; steps: Step[] }
const L = (id: string, name: string, icon: string, move: string, was: string, now: string, play = true): Lesson => ({ id, name, icon, move, was, now, play });
const page = (id: PageId, name: string, sub: string, icon: string, first: Lesson, a: [Lesson, Lesson], b: [Lesson, Lesson], last: Lesson): Page => ({ id, name, sub, icon, steps: [{ cost: 1, pick: [first] }, { cost: 2, pick: a }, { cost: 3, pick: b, deep: true }, { cost: 3, pick: [last], deep: true }] });
export const PAGES: Page[] = [
  page('katana', 'Precision', 'Katana', 'katana',
    L('k_echo', 'Homing Crescent', 'crescent-blade', 'Dragon Crescent', 'The crescent flies out and is gone.', 'Dragon Crescent turns at the end and cuts again on its way back.'),
    [L('k_pass', 'Passing Fang', 'sword-slice', 'Dragon Fang', 'You stop in front of the foe.', 'Dragon Fang cuts straight through the foe and leaves you behind it.'), L('k_answer', 'Answering Fang', 'sword-clash', 'Dragon Fang', 'It always costs a charge.', 'Right after a deflect or a counter, Dragon Fang costs nothing.')],
    [L('k_steel', 'Returning Steel', 'shield-reflect', 'Deflecting with the katana', 'A deflect wears down the attacker only.', 'A deflect also throws a small crescent ahead of you.'), L('k_wrist', 'Open Wrist', 'shield-echoes', 'Deflecting with the katana', 'An art after a deflect starts from nothing.', 'An art after a deflect counts as already linked once.')],
    L('k_third', 'The Long Sentence', 'dragon-spiral', 'Linking katana arts', 'Links stop growing at the third art.', 'A fourth art in a row links again, and hits harder still.')),
  page('odachi', 'Destruction', 'Ōdachi', 'two-handed-sword',
    L('o_plant', 'Planted Feet', 'stone-block', 'Cutting with the ōdachi', 'A blow taken stops your swing.', 'Only a broken guard stops your swing. You still take the damage.'),
    [L('o_gather', 'Gathering Sweep', 'tornado', 'Dragon Sweep', 'It throws foes away from you.', 'Dragon Sweep drags every foe it hits in close.'), L('o_twice', 'Second Turn', 'sword-spin', 'Dragon Sweep', 'One full turn.', 'Dragon Sweep turns twice. The second turn hits half as hard.')],
    [L('o_shock', 'Running Crack', 'burning-embers', 'Mountain Cleaver', 'It hits what is in front of you.', 'Mountain Cleaver also splits the ground ahead and hits a line of foes.'), L('o_refund', 'Clean Break', 'sword-clash', 'Mountain Cleaver', 'The charge is spent whatever happens.', 'If Mountain Cleaver breaks a stance, its charge comes back.')],
    L('o_wake', "Breaker's Wake", 'lightning-storm', 'Breaking a stance with the ōdachi', 'Only that foe is shaken.', 'When you break a stance, every other foe nearby loses a third of its own.')),
  page('wakizashi', 'Agility', 'Wakizashi', 'sai',
    L('w_spin', 'Out of the Roll', 'sword-spin', 'The first cut after a dodge', 'You begin the combo from its first cut.', 'The first cut after a dodge is the spinning last cut of the combo.'),
    [L('w_bite', 'Third Bite', 'snake-bite', 'Serpent Fang', 'It cuts twice.', 'Serpent Fang cuts three times.'), L('w_slip', 'Bite and Slip', 'shadow-follower', 'Serpent Fang', 'You stay where you struck.', 'Serpent Fang ends with a spring back out of reach, and nothing touches you on the way.')],
    [L('w_near', 'Near Thing', 'wind-hole', 'Dodging a blow in time', 'The blow misses, and that is all.', 'After dodging a blow, your next cut is a riposte.'), L('w_shade', 'Paid in Shadow', 'ghost-ally', 'Shadow Reversal', 'Catching a blow gives back part of a charge.', 'Shadow Reversal gives back a whole charge when it catches a blow.')],
    L('w_keep', 'Unhurried', 'electric-whip', 'Being struck, wakizashi in hand', 'Your combo ends.', 'When you are struck, your combo drops to half and goes on.')),
  page('tanto', 'Execution', 'Tantō', 'plain-dagger',
    L('t_dread', 'Seen by All', 'tired-eye', 'Executing with the tantō', 'The others keep coming.', 'When you execute, every other foe nearby falters for a moment.'),
    [L('t_thread', 'Needle and Thread', 'stiletto', 'Dragon Needle', 'It hits hardest where a weak point is already open.', 'On a foe under pressure, Dragon Needle opens a weak point itself.'), L('t_cast', 'Cast Needle', 'frozen-arrow', 'Dragon Needle', 'You must be close.', 'Dragon Needle also flies on ahead and hits at a distance.')],
    [L('t_blood', 'Blood Debt', 'bleeding-wound', 'Last Fang', 'It hits harder the lower your health.', 'Last Fang also heals you for a quarter of the damage it does.'), L('t_last', 'Nothing to Lose', 'dripping-blade', 'Last Fang', 'It always costs a charge.', 'Below a third of your health, Last Fang costs nothing.')],
    L('t_open', 'First Through the Door', 'fangs', 'Drawing the tantō in a combo', 'The drawing cut is a critical only by luck.', 'Drawn in a combo against a broken stance or a weak point, it is always a critical.')),
  page('elements', 'The Four Voices', 'Elements', 'dragon-head',
    L('e_carry', 'Warm Hands', 'small-fire', 'Changing blade with an element', 'The change costs a fifth of the enchantment.', 'Changing blade costs only a twentieth of the enchantment.', false),
    [L('e_burst', 'Open Voice', 'dragon-breath', 'Finishing a chant', 'The blade takes the element quietly.', 'A finished chant also bursts out and leaves its ailment on foes close by.'), L('e_feed', 'Second Breath', 'heart-organ', 'Executing with an element in the blade', 'The enchantment keeps running down.', 'Executing fills the enchantment again, unless it is golden.')],
    [L('e_wide', 'Spreading Reaction', 'fire-wave', 'Reactions between elements', 'Only some of them reach other foes.', 'Every reaction reaches other foes within five metres.'), L('e_chain', 'Unfinished Reaction', 'ring', 'Reactions between elements', 'The old ailment is used up and none follows.', 'After a reaction the new ailment takes hold at once, ready for a third element.')],
    L('e_return', 'What the Gold Remembers', 'dragon-spiral', 'Sovereign Discharge', 'The blade is left empty.', 'The element you held before the gold comes back to the blade.')),
];
export const PAGE = Object.fromEntries(PAGES.map(p => [p.id, p])) as Record<PageId, Page>;
interface Place { page: Page; step: number; lesson: Lesson }
export const LESSON: Record<string, Place> = Object.fromEntries(PAGES.flatMap(p => p.steps.flatMap((s, i) => s.pick.map(l => [l.id, { page: p, step: i, lesson: l }]))));
type P = Pick<PlayerState, 'level' | 'scroll' | 'pages' | 'seals' | 'blades'>;
export const knows = (p: Pick<PlayerState, 'scroll'>, id: string) => p.scroll.includes(id);
/** One point for every level reached. Worked out rather than stored, so none can be lost. */
export const pointsEarned = (p: P) => p.level;
export const pointsSpent = (p: P, page?: PageId) => p.scroll.reduce((n, id) => { const l = LESSON[id]; return n + (l && (!page || l.page.id === page) ? l.page.steps[l.step].cost : 0); }, 0);
export const pointsLeft = (p: P) => pointsEarned(p) - pointsSpent(p);
export const chosen = (p: P, pg: Page, i: number) => pg.steps[i].pick.find(l => knows(p, l.id)) ?? null;
/** Why a lesson cannot be learned now, or null. */
export function learnBlock(p: P, id: string): string | null {
  const q = LESSON[id]; if (!q) return 'No such lesson'; if (knows(p, id)) return 'Learned'; const s = q.page.steps[q.step], c = chosen(p, q.page, q.step);
  if (c) return `You chose ${c.name}. Clear this page to choose again.`; if (s.deep && !p.pages[q.page.id]) return 'This part of the page is under a Seal'; if (q.step && !chosen(p, q.page, q.step - 1)) return 'Learn the step above first';
  const n = pointsLeft(p); return n < s.cost ? `Costs ${s.cost} points; you have ${n}. Every level brings one.` : null;
}
export function learn(p: P, id: string): boolean { if (learnBlock(p, id)) return false; p.scroll.push(id); return true; }
export const openBlock = (p: P, id: PageId): string | null => (p.pages[id] ? 'Already open' : !chosen(p, PAGE[id], 1) ? 'Learn the two steps above it first' : sealsLeft(p) < 1 ? 'You have no Seal to spare. Great and named foes carry them.' : null);
/** Presses a Seal into a page: the lower half opens, and the keeper's mark stays there. */
export function openPage(p: P, id: PageId, seal: string): boolean { if (openBlock(p, id) || !loose(p).includes(seal)) return false; p.pages[id] = seal; return true; }
/** Does this keeper's mark work now, with this blade in hand and an element in it or not? */
export const marked = (p: Pick<PlayerState, 'pages' | 'active'>, keeper: string, lit: boolean) => (!!p.pages[p.active] && keeperOf(p.pages[p.active]!) === keeper) || (lit && !!p.pages.elements && keeperOf(p.pages.elements) === keeper);
export const markOf = (p: P, id: PageId) => { const s = p.pages[id]; return s ? inscription(s) : null; };
/** Takes back every point on a page, and the Seal that opened it. */
export function giveBack(p: P, id: PageId): number { const n = pointsSpent(p, id); p.scroll = p.scroll.filter(x => LESSON[x]?.page.id !== id); delete p.pages[id]; return n; }
/** Is there anything on the scroll that could be taken right now? */
export const ready = (p: P) => PAGES.some(pg => pg.steps.some(s => s.pick.some(l => !learnBlock(p, l.id))) || !openBlock(p, pg.id));
/** Keeps only what could have been learned in order and paid for. */
export function tidyScroll(p: P) {
  const had = p.scroll, open = p.pages; p.scroll = []; p.pages = {};
  for (const pg of PAGES) pg.steps.forEach((s, i) => { const seal = open[pg.id]; if (i === 2 && seal) openPage(p, pg.id, seal); const l = s.pick.find(x => had.includes(x.id)); if (l) learn(p, l.id); });
}
