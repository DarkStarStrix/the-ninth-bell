import { warningMark } from './warningMark';
import type { Game } from '../core/Game';
import { LESSONS, TOPICS } from '../data/lessons';
import { BLOW, type Blow } from '../combat/formulas';
import { $$ } from './dom';
import './lesson.css';

/** Everything Pell and the road have to teach, in one place to look things up. From the pause menu it can also start a lesson. */
export class HelpPanel {
  constructor(private g: Game) {}
  html(play: boolean): string {
    const g = this.g, b = g.settings.binds, f = g.save.world.flags, can = play && g.lessons.live, marks = (Object.keys(BLOW) as Blow[]).filter(k => BLOW[k].mark);
    const lessons = LESSONS.map((l, i) => `<div class="hl"><h5>${i + 1}. ${l.title}${can && f['lesson_ok_' + (i + 1)] ? '<small>done</small>' : ''}</h5><p>${l.gist(b)}</p>${can ? `<button class="btn" data-l="${i}">${i === LESSONS.length - 1 && f.lesson_rank ? 'Fight again' : 'Practise'}</button>` : ''}</div>`).join('');
    const topics = TOPICS.filter(t => !t.lesson && (!t.late || f['tip_' + t.id])).map(t => `<div class="hl"><h5>${t.title}</h5><p>${t.text(b)}</p></div>`).join('');
    return `<div class="screen veil center"><div class="help"><h1>Lessons and help</h1>${can ? "<p>Pell's straw men stand behind the inn in Wrenhollow. From here you are taken to them, and brought back afterwards.</p>" : ''}<div class="hcols scroll"><section><h3>Fighting</h3>${lessons}</section><section><h3>Marks above an enemy</h3><div class="hmarks">${marks.map(k => `<b>${warningMark(BLOW[k].mark, BLOW[k].name)}</b><span>${BLOW[k].name}</span><span>${BLOW[k].answer}</span>`).join('')}</div><h3>Also worth knowing</h3>${topics}</section></div><button class="btn" data-b>Back</button></div></div>`;
  }
  bind(root: HTMLElement, close: () => void) { for (const e of $$(root, '[data-l]')) e.addEventListener('click', () => { close(); void this.g.lessons.start(Number(e.dataset.l), true); }); }
}
