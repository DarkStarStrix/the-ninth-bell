import type { Game } from '../core/Game';
import { PAGES, PAGE, LESSON, chosen, giveBack, knows, learn, learnBlock, markOf, openBlock, openPage, pointsLeft, pointsSpent, type Lesson, type PageId } from '../progression/Scroll';
import { inscription, loose, sealsLeft } from '../progression/Seals';
import { $$, icon } from './dom';
import './scroll.css';

const num = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** The Dragon Scroll: five pages of four steps. Reads top to bottom; whatever is lit has been learned. */
export class ScrollPanel {
  private page: PageId = 'katana'; private at = 'k_echo'; /** The Seal row is being looked at instead of a lesson. */ private sealing = false; private asked = false;
  constructor(private g: Game, private redraw: () => void) {}
  private get P() { return this.g.save.player; }
  /** Starts from the blade in hand, at the first step still to be taken. */
  opened() { this.turn(this.P.active); }
  private turn(id: PageId) { this.page = id; this.sealing = false; this.asked = false; const pg = PAGE[id], i = pg.steps.findIndex((_, n) => !chosen(this.P, pg, n)); if (i === 2 && !this.P.pages[id]) this.sealing = true; const s = pg.steps[i < 0 ? 0 : i]; this.at = (chosen(this.P, pg, i < 0 ? 0 : i) ?? s.pick[0]).id; }
  private get canRefund() {
    const g = this.g, p = g.player;
    if (g.combat.inCombat > 0) return false;
    return g.world.things.some(t => t.kind === 'bell' && g.save.world.bells.includes(t.id) &&
      Math.hypot(t.x - p.x, t.z - p.z) < 8 && Math.abs(t.y - p.y) < 5);
  }
  html() {
    const P = this.P, left = pointsLeft(P), seals = sealsLeft(P), pg = PAGE[this.page], mark = markOf(P, this.page), spent = pointsSpent(P, this.page);
    const pages = PAGES.map(p => { const n = p.steps.filter((_, i) => chosen(P, p, i)).length; return `<button class="da-w ${p.id === this.page ? 'on' : ''}" data-p="${p.id}">${icon(p.icon)}<span>${p.sub}<small>${n ? `${n} of 4 learned` : 'Untouched'}</small></span><i class="sc-pips">${p.steps.map((_, i) => `<i class="${chosen(P, p, i) ? 'on' : ''}"></i>`).join('')}</i></button>`; }).join('');
    const card = (l: Lesson, cost: number) => { const has = knows(P, l.id), no = learnBlock(P, l.id); return `<button class="sc-l ${has ? 'has' : no ? 'shut' : 'can'} ${!this.sealing && l.id === this.at ? 'on' : ''}" data-l="${l.id}">${icon(l.icon)}<span><b>${l.name}</b><small>${l.now}</small></span><em>${has ? 'Learned' : num(cost, 'point')}</em></button>`; };
    const seal = `<button class="sc-seal ${mark ? 'has' : openBlock(P, this.page) ? 'shut' : 'can'} ${this.sealing ? 'on' : ''}" data-seal="1">${icon('wax-seal')}<span>${mark ? `<b>${mark.mark}</b><small>${mark.text}</small>` : '<b>Sealed</b><small>A Seal opens the lower half, and its keeper leaves a mark.</small>'}</span></button>`;
    const path = pg.steps.map((s, i) => `${i === 2 ? seal : ''}<div class="sc-step ${s.pick.length > 1 ? 'two' : ''}">${s.pick.map(l => card(l, s.cost)).join('<i class="or">or</i>')}</div>`).join('');
    return `<div class="sc"><div class="scroll">${pages}<div class="sc-purse"><b>${left}</b><span>Dragon ${left === 1 ? 'Point' : 'Points'}<small>One for every level</small></span></div><div class="sc-purse"><b>${seals}</b><span>${seals === 1 ? 'Seal' : 'Seals'} to spare<small>From great and named foes</small></span></div></div>
<div class="scroll"><div class="da-head"><h2>${pg.name}</h2><p class="sub">${this.page === 'elements' ? 'Works whenever an element is in the blade.' : `Works while the ${pg.sub.toLowerCase()} is in your hand.`} Where the path forks, choose one.</p></div>${path}</div>
<div class="scroll">${this.sealing ? this.sealCard() : this.lessonCard()}${spent || this.P.pages[this.page] ? this.back(spent) : ''}</div></div>`;
  }
  private lessonCard() {
    const P = this.P, { lesson: l, page, step } = LESSON[this.at], no = learnBlock(P, l.id), cost = page.steps[step].cost, has = knows(P, l.id);
    return `<div class="detail" style="--c:var(--bronze-hi)"><h3>${l.name}</h3><div class="r">${l.move}</div><h6>Before</h6><p class="sc-was">${l.was}</p><h6>After</h6><p class="sc-now">${l.now}</p>${has ? '<div class="r">Learned</div>' : no ? `<div class="lock">${icon('padlock')}${no}</div>` : `<div class="acts"><button class="btn" data-learn="${l.id}">Learn for ${num(cost, 'point')}</button></div>`}</div>`;
  }
  private sealCard() {
    const P = this.P, m = markOf(P, this.page), no = openBlock(P, this.page), when = this.page === 'elements' ? 'While an element is in the blade' : `While the ${PAGE[this.page].sub.toLowerCase()} is in your hand`;
    if (m) return `<div class="detail" style="--c:var(--red)"><h3>${m.mark}</h3><div class="r">The Seal of ${m.name}</div><div class="d">${m.text}</div><p class="sc-was">${when}.</p></div>`;
    const L = loose(P); return `<div class="detail" style="--c:var(--red)"><h3>Press a Seal</h3><div class="r">Opens the lower half of this page</div>${no && L.length ? `<div class="lock">${icon('padlock')}${no}</div>` : ''}${L.length ? `<p class="sc-was">${when}, its keeper lends you one thing:</p>${L.map(s => { const k = inscription(s); return `<button class="sc-k" data-press="${s}" ${no ? 'disabled' : ''}><b>${k.mark}</b><small>${k.name[0].toUpperCase() + k.name.slice(1)}. ${k.text}</small></button>`; }).join('')}` : `<div class="lock">${icon('padlock')}You have no Seal to spare. Great and named foes carry them.</div>`}</div>`;
  }
  private back(spent: number) { const near = this.canRefund, had = this.P.pages[this.page]; return `<div class="detail slim">${this.asked && near ? `<p>Forget everything on this page and take back ${[spent && num(spent, 'point'), had && 'the Seal'].filter(Boolean).join(' and ')}?</p><div class="acts"><button class="btn" data-back="yes">Take them back</button><button class="btn" data-back="no">Keep the page</button></div>` : `<div class="acts" style="margin:0"><button class="btn" data-back="ask" ${near ? '' : 'disabled'}>Clear this page</button></div><p class="fine" style="margin-top:8px">${near ? 'Costs nothing. You can spend them again at once.' : 'Free, beside any bell you have rung.'}</p>`}</div>`; }
  bind(root: HTMLElement) {
    const on = (s: string, f: (v: string) => void) => { for (const e of $$(root, s)) e.addEventListener('click', () => { f(Object.values(e.dataset)[0]!); this.redraw(); }); };
    on('[data-p]', v => this.turn(v as PageId)); on('[data-l]', v => this.pick(v)); on('[data-seal]', () => { this.sealing = true; this.asked = false; }); on('[data-learn]', v => this.learn(v)); on('[data-press]', v => this.press(v)); on('[data-back]', v => { if (v === 'yes' && this.asked && this.canRefund) { giveBack(this.P, this.page); this.g.audio.play('page'); this.g.refreshStats(); this.g.autosave(); this.turn(this.page); } else this.asked = v === 'ask'; });
  }
  private pick(id: string) { this.at = id; this.sealing = false; this.asked = false; }
  private learn(id: string) { if (!learn(this.P, id)) return false; this.g.audio.play('level'); this.g.refreshStats(); this.g.autosave(); return true; }
  private press(s: string) { if (!openPage(this.P, this.page, s)) return; this.g.audio.play('anvil'); this.g.audio.play('bellshrine'); this.g.autosave(); this.pick(PAGE[this.page].steps[2].pick[0].id); this.sealing = true; }
  /** Arrows walk the page, Enter learns what is lit up. */
  key(code: string, root: HTMLElement): boolean {
    const f = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null; if (code === 'Enter' && f?.dataset.l === this.at && !this.sealing) { if (this.learn(this.at)) this.redraw(); else this.g.audio.play('deny'); return true; }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[code]; if (!d) return false;
    const L = $$(root, '.sc button:not(:disabled)'), from = f && L.includes(f) ? f : null; if (!from) { this.go($$(root, '.sc-l.on, .sc-seal.on')[0], root); return true; } const a = from.getBoundingClientRect(), mid = (r: DOMRect) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2], [ax, ay] = mid(a); let best: HTMLElement | null = null, s = 1e9;
    for (const e of L) { if (e === from) continue; const r = e.getBoundingClientRect(), [x, y] = mid(r), along = (x - ax) * d[0] + (y - ay) * d[1], gap = d[0] ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right); if (along < 6 || (d[0] ? (d[0] > 0 ? r.left < a.right - 6 : r.right > a.left + 6) : gap > 60)) continue; const v = along + gap * 3; if (v < s) { s = v; best = e; } }
    if (best) this.go(best, root); return true;
  }
  /** Moves the keyboard to `e`; lessons and the Seal are shown at once. */
  private go(e: HTMLElement | undefined, root: HTMLElement) { if (!e) return; e.focus(); this.g.audio.play('hover'); void root; if (e.dataset.l) { this.pick(e.dataset.l); this.redraw(); } else if (e.dataset.seal) { this.sealing = true; this.redraw(); } }
}
