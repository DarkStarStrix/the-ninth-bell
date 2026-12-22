import type { DView } from './dialogue';
import type { SceneDef } from './stage';
import { VOICES } from './voices';
/** Voices whose memory has been heard. */
const heard = (v: DView) => VOICES.filter(x => v.flag('heard_' + x.slice(6))).length, met = (v: DView) => v.n('ido'), three = (v: DView) => v.has('voice_root') && v.has('voice_stone') && v.has('voice_water');
const alive = (v: DView) => !v.s.world.defeated.includes('regent');
// A late save from a build without the Foundry can gain Flame on load.
// Once the dragon has yielded, leave the final choice uninterrupted.
const GOLD = 0xffcf80, VIOLET = 0xa07aff, echo = (id: string, name: string): SceneDef => ({ id: 'echo_' + id, talk: 'echo_' + id, name, title: 'It remembers', when: v => v.has('voice_' + id) && !v.flag('heard_' + id) && !v.s.world.defeated.includes('kinryu'), wait: 1.4, sets: { ['heard_' + id]: 1 }, open: { shot: { on: 'player', r: 2.3 }, glow: { at: 'player', color: GOLD } } });
const bell = (n: number, when: (v: DView) => boolean): SceneDef => ({ id: 'edric_' + n, talk: 'edric', title: 'Through the bell', when: v => alive(v) && when(v), zone: 'vale', near: { at: 'bell', r: 14 }, wait: 1.6, sets: { edric: n }, open: { shot: { on: 'bell', r: 4.6 }, sound: 'toll', from: 'bell', glow: { at: 'bell', color: VIOLET } } });
const idony = (n: number, zone: string, when: (v: DView) => boolean): SceneDef => ({ id: 'idony_' + n, talk: 'idony', when: v => alive(v) && met(v) < n && when(v), zone, near: { at: 'idony', r: 6 }, wait: 0.3, sets: { ido: n } });
/**
 * Scenes that open by themselves between fights, the first that fits first. Each plays once, can be left with Escape, and waits for a quiet
 * moment: no menu, no fight, nothing hostile close by, nothing else opened in the last twenty seconds.
 */
export const SCENES: SceneDef[] = [
  { id: 'hum', talk: 'hum', name: 'Higashi no Kinryū', title: 'At your hip', when: v => v.flag('rang_village') && !v.flag('hummed') && !v.done('m1'), wait: 1.2, sets: { hummed: 1 }, open: { shot: { on: 'player', r: 2.1 }, glow: { at: 'player', color: GOLD } } },
  echo('root', 'The Voice of Root'), echo('stone', 'The Voice of Stone'), echo('water', 'The Voice of Water'), echo('flame', 'The Voice of Flame'),
  idony(1, 'vale', v => v.active('m2') && !three(v)), idony(2, 'vale', three), idony(3, 'undercroft', () => true),
  // Edric introduces himself once, and after that speaks to how many voices have been heard.
  bell(1, v => heard(v) > 0 && !v.n('edric')), bell(2, v => heard(v) === 2 && v.n('edric') === 1), bell(3, v => heard(v) === 3 && v.n('edric') > 0 && v.n('edric') < 3),
  { ...bell(4, v => heard(v) === 4 && v.n('edric') < 4), title: 'From under the Keep', near: { at: 'keep_gate', r: 70 }, open: { shot: { on: 'player', r: 3.4 }, sound: 'toll', glow: { at: 'player', color: VIOLET } } },
];
