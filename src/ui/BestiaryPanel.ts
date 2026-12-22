import { RANKS } from '../progression/Trials';
import { isZone } from '../world/dungeons';
import type { Game } from '../core/Game';
import { ENEMIES, affinityOf } from '../data/enemies';
import { ELEMENTS, type Element } from '../data/dragon';
import { AFFINITY } from '../combat/formulas';
import { $$, icon } from './dom';

const ALL = Object.values(ENEMIES).filter(e => e.kind !== 'dragon' || isZone('belfry')).sort((a, b) => a.level - b.level), EL = Object.keys(ELEMENTS) as Element[];
/** What has been met, and what has been learned about it. Never shows an affinity the player has not discovered. */
export class BestiaryPanel {
  private sel: string | null = null;
  constructor(private g: Game, private redraw: () => void) {}
  html(): string {
    const B = this.g.save.player.bestiary, seen = ALL.filter(d => B[d.id]); if (!this.sel || !B[this.sel]) this.sel = seen[0]?.id ?? null; const d = this.sel ? ENEMIES[this.sel] : null, k = d ? B[d.id] : null;
    const list = ALL.map(e => (B[e.id] ? `<button class="qi ${e.id === this.sel ? 'on' : ''}" data-en="${e.id}">${e.name}<small>level ${e.level}${e.boss ? ', boss' : ''}</small></button>` : '<button class="qi unk" disabled>???<small>not yet met</small></button>')).join('');
    const record = d && this.g.save.player.trials[d.id];
    const best = record ? '<h5>Bell Trials · best times</h5>' + record.best.map((t, i) =>
      '<div class="st"><span>' + RANKS[i] + '</span><b>' + (t ? t.toFixed(1) + ' s' : '—') + '</b></div>').join('') : '';
    const page = !d || !k ? '<h2>Nothing met yet</h2><p>Anything that raises a hand against you will be written down here.</p>' : `<h2>${d.name}</h2>${d.title ? `<p class="sub">${d.title}</p>` : ''}<div class="facts"><div><b>${d.level}</b>level</div><div><b>${k.kills}</b>defeated</div><div><b>${EL.filter(x => k.el.includes(x)).length}/${EL.length}</b>elements tested</div></div>
<h5>Affinities</h5><div class="affs">${EL.map(x => { const a = k.el.includes(x) ? affinityOf(d, x) : null; return `<div class="aff ${a ?? 'unk'}" style="--ec:${ELEMENTS[x].color}">${icon(ELEMENTS[x].icon)}<span>${ELEMENTS[x].name}</span><b>${a ? AFFINITY[a].name : '?'}</b></div>`; }).join('')}</div>
${best}<h5>Notes</h5><p>${k.kills > 0 ? d.note : 'Defeat one to write down how it fights.'}</p><p class="fine">Strike with an element to learn how a foe takes it. A weakness that is not there can still be made: see Reactions under Dragon Arms.</p>`;
    return `<div class="body jr"><div style="display:flex;flex-direction:column;min-height:0"><h5>${seen.length} of ${ALL.length} met</h5><div class="scroll" style="flex:1">${list}</div></div><div class="page scroll">${page}</div></div>`;
  }
  bind(root: HTMLElement) { for (const e of $$(root, '[data-en]')) e.addEventListener('click', () => { this.sel = e.dataset.en!; this.redraw(); }); }
}
