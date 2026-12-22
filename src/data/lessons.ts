import { ART, ELEMENTS, type Element } from './dragon';
import { keyLabel, type Action } from '../core/Settings';
import type { Tele } from '../combat/Telemetry';

/** Pell's lessons: what is asked, what counts as doing it, and everything worth looking up again. Holds no engine state. */
export type StrawId = 'straw' | 'straw_stick' | 'straw_guard';
export type Binds = Record<Action, string>;
/** A key as shown to the player. */
export const key = (b: Binds, a: Action) => `<span class="key">${keyLabel(b[a])}</span>`;
const K = (t: string) => `<span class="key">${t}</span>`, LMB = K('Left mouse'), RMB = K('Right mouse');
/** What one moment of a lesson looks like. Distances are metres covered by the player's own feet since the last look. */
export interface Frame { dt: number; turned: number; walked: number; ran: number; lock: string | null; /** Unbroken hits, and the different blades in them. */ hits: number; blades: number; atb: number; element: Element | null; /** The straw man's stance is broken. */ broken: boolean; /** Metres to the straw man in use. */ dist: number; /** It swung, and the player dodged and was not there. */ slipped: boolean }
/** Something that happened in the fight, as combat itself records it. */
export type Fact = Tele extends infer U ? (U extends { t: number } ? Omit<U, 't'> : never) : never;
/** What a step remembers: a count, two clocks and a word. */
interface Memo { n: number; t: number; w: number; s: string }
/** `true` when the step is done, `'back'` to return to the step before, a line of help, or nothing. */
type Verdict = boolean | string | void;
export interface Step { id: string; say: (b: Binds) => string; on?: (e: Fact, m: Memo, b: Binds) => Verdict; tick?: (f: Frame, m: Memo, b: Binds) => Verdict }
export interface Lesson { id: string; title: string; who: StrawId; /** What Pell says as it begins. Words belong to the story. */ pell: string; /** For the help page: the lesson in a sentence. */ gist: (b: Binds) => string; steps: Step[] }

const ours = (foe: string) => foe.startsWith('straw'), isArt = (src: string) => Object.values(ART).some(a => a.name === src);
const more = (goal: number, by: (f: Frame) => number) => (f: Frame, m: Memo) => (m.n += by(f)) >= goal;
/** Out of reach for a while: say so. */
const near = (f: Frame, m: Memo): Verdict => { if (f.dist < 2.2) { m.w = 0; return; } if ((m.w += f.dt) > 4) { m.w = -4; return 'It cannot reach you there. Step closer.'; } };
export const LESSONS: Lesson[] = [
  { id: 'move', title: 'Finding your feet', who: 'straw', pell: "First you have to be able to walk about. Some people can't even do that.", gist: b => `${key(b, 'forward')}${key(b, 'left')}${key(b, 'back')}${key(b, 'right')} move and the mouse looks. Hold ${key(b, 'sprint')} to run. ${key(b, 'lock')} keeps your eyes on one enemy; press it again to change or let go.`, steps: [
    { id: 'look', say: () => 'Move the mouse to look around.', tick: more(1.4, f => f.turned) },
    { id: 'walk', say: b => `Walk about with ${key(b, 'forward')}${key(b, 'left')}${key(b, 'back')}${key(b, 'right')}`, tick: more(5, f => f.walked) },
    { id: 'run', say: b => `Hold ${key(b, 'sprint')} while you move to run.`, tick: more(8, f => f.ran) },
    { id: 'lock', say: b => `Look at a straw man and press ${key(b, 'lock')} to keep your eyes on it.`, tick: f => !!f.lock && ours(f.lock) },
  ] },
  { id: 'cut', title: 'Cutting', who: 'straw', pell: "Now hit it. It can't feel it. I asked.", gist: () => `${LMB} cuts. Keep clicking and the cuts run together. The count at the left is your chain, and a longer chain hits harder.`, steps: [
    { id: 'cut', say: () => `Go up to the straw man and press ${LMB} to cut it.`, on: e => e.k === 'hit' && ours(e.foe) },
    { id: 'combo', say: () => `Keep clicking ${LMB}. Land four cuts in a row.`, tick: (f, m) => { if (f.hits >= 4) return true; const lost = m.n >= 1 && !f.hits; m.n = f.hits; if (lost) return 'The count ran out. Cut again a little sooner.'; } },
  ] },
  { id: 'defend', title: 'Dodge, then deflect', who: 'straw_stick', pell: 'This one hits back. I pull the string.', gist: b => `${key(b, 'dodge')} dodges. Holding ${RMB} guards; pressed just as a blow lands it deflects, which wears down the enemy's stance. The weapon flashes when it is time.`, steps: [
    { id: 'dodge', say: b => `Stand close. When the stick flashes, press ${key(b, 'dodge')} to dodge.`, tick: (f, m) => f.slipped || near(f, m), on: (e, _m, b) => { if (e.k !== 'defence' || !ours(e.foe)) return; if (e.how === 'evade' || e.how === 'step' || e.how === 'leap') return true; return e.how === 'hit' ? `It got you. Watch for the flash, then ${key(b, 'dodge')}` : `That was a guard, and a good one. Now try stepping away: ${key(b, 'dodge')}`; } },
    { id: 'deflect', say: () => `Now stand still, and press ${RMB} just as the stick flashes.`, tick: near, on: e => { if (e.k !== 'defence' || !ours(e.foe)) return; if (e.how === 'deflect') return true; return e.how === 'guard' ? 'A little early. Let go, wait for the flash, then press.' : e.how === 'hit' ? 'A little late. Press as the stick flashes.' : 'A good dodge. This time, stand still and deflect.'; } },
  ] },
  { id: 'art', title: 'The gold bars', who: 'straw', pell: "See the gold bars? When there's one of those, you're allowed to show off.", gist: b => `The gold bars are ATB. They fill as you fight, and faster while you attack. ${key(b, 'art')} spends one on the weapon art that suits the moment.`, steps: [
    { id: 'fill', say: () => 'Cut until one of the gold bars at the lower left is full.', on: (e, m) => { if (e.k === 'hit' && ours(e.foe)) m.n++; }, tick: (f, m) => m.n >= 3 && f.atb >= 1 },
    { id: 'art', say: b => `A full bar pays for a weapon art. Press ${key(b, 'art')}`, on: (e, m) => { if (e.k === 'atb' && e.n < 0 && ART[e.src]) { m.s = e.src; m.w = 0; } return e.k === 'hit' && ours(e.foe) && isArt(e.src); },
      tick: (f, m, b) => { if (m.s) { if ((m.w += f.dt) > 2.4) { m.s = ''; m.w = 0; return `It has to reach. Stand closer, then ${key(b, 'art')}`; } return; } if (f.atb < 1 && (m.t += f.dt) > 2) { m.t = 0; return `Cut until a gold bar is full, then press ${key(b, 'art')}`; } } },
  ] },
  { id: 'swap', title: 'Four blades', who: 'straw', pell: "You've got four swords. It's silly to only use one.", gist: b => `${key(b, 'swap')} draws the blade that suits the moment, and ${K('1')} to ${K('4')} draw one by name. Drawn in the middle of a chain, the draw is a cut of its own and fills the gold bars.`, steps: [
    { id: 'swap', say: b => `Cut a few times, and without stopping press ${key(b, 'swap')} to change blade.`, on: (e, _m, b) => { if (e.k !== 'swap') return; return e.how === 'transition' ? true : `You had already stopped. Cut first, then ${key(b, 'swap')} straight away.`; } },
    { id: 'three', say: b => `Cut, ${key(b, 'swap')} cut, ${key(b, 'swap')} cut. Use three blades without a pause.`, tick: (f, m) => { if (f.blades >= 3) return true; const lost = m.n >= 1 && !f.hits; m.n = f.hits; if (lost) return 'The count stopped. Start again, and keep cutting between changes.'; } },
  ] },
  { id: 'element', title: 'Fire and straw', who: 'straw', pell: "Straw doesn't like fire. Nobody likes fire, but straw really doesn't.", gist: b => `${key(b, 'fire')}${key(b, 'ice')}${key(b, 'wind')}${key(b, 'thunder')} chant fire, ice, wind or thunder into the blade. Stand still until it is said. Most enemies fear one of them; lock on to see what you have learned.`, steps: [
    { id: 'chant', say: b => `Press ${key(b, 'fire')} to chant fire, and stand still until it is said.`, on: (e, _m, b) => { if (e.k !== 'chant') return; if (e.to === 'enchanted') return e.el === 'fire' ? true : `That is ${ELEMENTS[e.el].name.toLowerCase()}. Straw is afraid of fire: ${key(b, 'fire')}`; if (e.to === 'broken' || e.to === 'fatuus') return `The words broke off. Stand still and start again: ${key(b, 'fire')}`; } },
    { id: 'weak', say: () => 'Now cut the straw man while the blade burns.', on: e => e.k === 'hit' && ours(e.foe) && e.aff === 'weak', tick: (f, _m, b) => (f.element !== 'fire' ? `The fire has gone out. Light it again: ${key(b, 'fire')}` : undefined) },
  ] },
  { id: 'break', title: 'Breaking a stance', who: 'straw_guard', pell: "Everybody falls over if you're rude to them for long enough.", gist: b => `The thin bar under an enemy's health is its stance. Hits and deflections fill it, heavy blades fastest. When it breaks, stand close and press ${key(b, 'interact')} to finish.`, steps: [
    { id: 'break', say: () => 'Keep hitting. Fill the thin bar under its health to break its stance.', on: e => e.k === 'state' && e.to === 'stagger' && ours(e.foe) },
    { id: 'finish', say: b => `Its stance is broken. Stand beside it and press ${key(b, 'interact')}`, on: e => { if (e.k !== 'state' || !ours(e.foe)) return; return e.to === 'execute' ? true : e.to === 'dead' ? 'back' : undefined; }, tick: (f, m) => { if (f.broken) m.w = 0; else if ((m.w += f.dt) > 0.8) return 'back'; } },
  ] },
  { id: 'bout', title: 'The Straw Captain', who: 'straw_guard', pell: "Now a proper fight. I'm the captain. The captain is made of straw but I do his voice.", gist: () => 'Cut to open, change blades to keep the chain, deflect or dodge, break the stance, finish. In a fight, the line above your blades names a good next move. Settings can turn it off.', steps: [
    { id: 'bout', say: () => 'Beat the captain. Use anything you have learned.', on: e => { if (e.k !== 'state' || !ours(e.foe)) return; return e.to === 'execute' || e.to === 'dead'; } },
  ] },
];
/** The lessons that make up the basics. After them the player is asked whether to go on. */
export const BASICS = 4;
/** Pell's other lines. Words belong to the story. */
export const PELL = {
  offer: "You were asleep for AGES. I threw gravel. Come behind the inn, I've got straw men, and I'll show you how swords work.",
  basics: "That's the basics. There's more, if you're not tired.", won: "You won! He's never lost before. He's never had a fight before, but still.", again: 'Stop, stop! Breathe. Now again.', bye: "All right. They'll still be here. They're straw.",
};

/** Follows one lesson: takes what happened, and says when each step has really been done. */
export class Course {
  step = 0; /** The last piece of help, until the next step. */ note = ''; /** How often help has been given. */ helped = 0; private m = Course.memo();
  constructor(readonly lesson: Lesson, private binds: () => Binds) {}
  private static memo(): Memo { return { n: 0, t: 0, w: 0, s: '' }; }
  get now(): Step | null { return this.lesson.steps[this.step] ?? null; }
  get over() { return this.step >= this.lesson.steps.length; }
  get text() { return this.now?.say(this.binds()) ?? ''; }
  /** True when this ended a step. */
  tell(e: Fact) { return this.judge(this.now?.on?.(e, this.m, this.binds())); }
  tick(f: Frame) { return this.judge(this.now?.tick?.(f, this.m, this.binds())); }
  skip() { this.go(this.step + 1); }
  restart() { this.go(0); }
  private go(n: number, note = '') { this.step = Math.max(0, n); this.note = note; if (note) this.helped++; this.m = Course.memo(); }
  private judge(v: Verdict) { if (v === true) { this.go(this.step + 1); return true; } if (v === 'back') this.go(this.step - 1, 'It has steadied itself. Break it once more.'); else if (typeof v === 'string') { this.note = v; this.helped++; } return false; }
}

/** Things taught once, the first time they matter and never during a fight. All of them stay on the help page. */
export interface Topic { id: string; title: string; text: (b: Binds) => string; /** Already covered by this lesson, counted from one. */ lesson?: number; /** Kept off the help page until it has been met. */ late?: boolean; /** Pressing one of these is doing it, so the hint can go. */ act?: Action[] }
export const TOPICS: Topic[] = [
  { id: 'journey', title: 'Second Journey', text: () => 'After an ending, open the pause menu to start again with stronger foes. The old journey needs an empty manual slot. Your level, scroll, Seals, gear and trial records carry over. Rebuild bonds and gather the four Fangs again.' },
  { id: 'forge', title: 'The smith and the four blades', text: () => 'Bring iron, shards and gold to Oswin. A blade needs a free Seal to reach +6 and +9. Choose a temper at +7 and another at +10. The smith can lift them for free. Worn gear stops at +5.' },
  { id: 'fangs', title: 'Four Fangs', text: () => 'Sedgewing roosts beyond the Rootvault. Ironclap waits in Deepdelve. Take the glass tongue to the chapel for Stillwater, and the courtyard lift for Cinderwake. Sound their Fangs together in the Belfry.' },
  { id: 'trials', title: 'Bell Trials', text: () => 'Return to the small crystal by a dragon’s bell after earning its Fang. Defeat its stronger echo for Bronze, Silver and Gold. A Gold fight can be repeated for a better time. Rest before the fight to withdraw.' },
  { id: 'swim', title: 'Under the lake', text: b => `Hold ${key(b, 'dive')} to dive. Let go to glide. Hold ${key(b, 'jump')} to surface. Look for the red float between the ferry and the chapel.` },
  { id: 'blade', title: 'Caring for your blade', text: b => `${key(b, 'sheath')} draws or sheathes your blade. ${key(b, 'dispel')} cancels a chant or dispels the enchantment already on the blade.` },
  { id: 'fight', title: 'A first fight', lesson: 3, act: ['swap'], text: b => `${LMB} cuts, and ${key(b, 'swap')} changes blade without breaking the chain. ${RMB} guards; press it just as a blow lands to deflect.` },
  { id: 'atb', title: 'Weapon arts', lesson: 4, act: ['art'], text: b => `The gold bars fill as you fight. Press ${key(b, 'art')} to spend one on a weapon art.` },
  { id: 'chant', title: 'Chanting', lesson: 6, act: ['fire', 'ice', 'wind', 'thunder'], text: b => `Most enemies fear an element. ${key(b, 'fire')}${key(b, 'ice')}${key(b, 'wind')}${key(b, 'thunder')} chant one into the blade; stand still until it is said.` },
  { id: 'broken', title: 'Broken stances', lesson: 7, text: b => `An enemy whose stance breaks is open. Stand beside it and press ${key(b, 'interact')} to finish it, or spend your arts on it. The great ones only bleed for it, but badly.` },
  { id: 'heavy', title: 'Raised shields', text: () => `A raised shield stops light cuts. Hold ${LMB} and let go for a heavy blow, or bring the ōdachi.` },
  { id: 'link', title: 'Choosing and linking arts', text: () => `Hold ${RMB} and press ${K('1')} to ${K('4')} to choose an art yourself. A different art straight after another links to it, and hits harder.` },
  { id: 'free', title: 'Breaking free', act: ['dodge'], text: b => `Knocked reeling? Press ${key(b, 'dodge')} before you recover to break free, for one gold bar.` },
  { id: 'react', title: 'Reactions', text: () => 'An element leaves its mark on an enemy: burning, chilled, shocked, windswept. Strike the mark with a different element and the two react. Some reactions leave a new weakness behind.' },
  { id: 'golden', title: 'The Golden element', act: ['golden'], text: b => `With the katana drawn, ${key(b, 'golden')} chants all four powers at once. Nothing protects you while you say it. Press it again while the blade is golden to let everything go.` },
  { id: 'scroll', title: 'The Dragon Scroll', late: true, act: ['arms'], text: b => `Every level brings a point for the Dragon Scroll. Press ${key(b, 'arms')} to choose what it teaches you. Any bell will give the points back if you change your mind.` },
  { id: 'seal', title: 'Seals', late: true, act: ['arms'], text: b => `A Seal remembers whoever carried it. Press one into a page of the Dragon Scroll with ${key(b, 'arms')}.` },
  { id: 'yard', title: 'Straw men', late: true, text: () => `Pell has set up straw men behind the inn in Wrenhollow, for anyone who likes to practise. Ask Pell, or press ${K('Esc')} and open Lessons and help.` },
  { id: 'command', title: 'Time to think', act: ['command'], text: b => `${key(b, 'command')} opens the command menu and slows time. Arts, elements and items can all be chosen there.` },
  { id: 'dead', title: 'The handbell', act: ['bell'], text: b => `The dead lose their footing at the sound of your handbell, and hidden things answer it. Press ${key(b, 'bell')} to ring it.` },
  { id: 'gear', title: 'Belongings', act: ['inventory'], text: b => `Press ${key(b, 'inventory')} to equip gear. Enemy drops collect automatically nearby. Turn off Collect nearby drops in Settings to pick them up with ${key(b, 'interact')}.` },
  { id: 'map', title: 'Bells and the map', act: ['map'], text: b => `Open the map with ${key(b, 'map')}. Any bell you have rung under open sky can call you back to it.` },
];
export const TOPIC: Record<string, Topic> = Object.fromEntries(TOPICS.map(t => [t.id, t]));
/** Should this be taught to someone with these flags? Not twice, and not after the lesson that covers it. */
export const untold = (id: string, flags: Record<string, number>) => !flags['tip_' + id] && !flags['lesson_ok_' + TOPIC[id]?.lesson];
/** The first of these keys that the player has not given another job. */
export const spare = (b: Binds, wish: string[]) => wish.find(c => !Object.values(b).includes(c)) ?? wish[0];
