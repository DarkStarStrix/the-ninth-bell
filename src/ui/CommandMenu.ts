import type { Game } from '../core/Game';
import { ELEMENTS, ELEMENT_IDS, TIERS, WEAPONS, artsOf, type Element } from '../data/dragon';
import { ITEMS } from '../data/items';
import { weaponTier } from '../progression/Stats';
import { keyLabel } from '../core/Settings';
import { el, esc, icon } from './dom';

const TABS = ['Arts', 'Dragon Arms', 'Items'] as const, SHOWN = 6;
interface Row { icon: string; color: string; name: string; note: string; cost: string; desc: string; /** Why it cannot be used now. */ block: string | null; go: () => boolean }
/** The command menu: arts, elements and items chosen by name while the fight crawls. Keyboard driven, since the pointer is locked. */
export class CommandMenu {
  open = false; private tab = 0; private at = [0, 0, 0]; private root: HTMLElement | null = null; private shown = '';
  constructor(private g: Game) {}
  toggle() { if (this.open) this.close(); else this.show(); }
  private show() { const g = this.g, s = g.player.state; if (!g.hudVisible || g.dialogueOpen || s === 'dead' || s === 'talk' || s === 'sleep') return; this.root ??= el('<div class="cmd"></div>', g.hud.root); this.open = true; this.shown = ''; g.hud.root.classList.add('cmdd'); this.root.classList.add('on'); this.refresh(); g.audio.play('page'); }
  close() { if (!this.open) return; this.open = false; this.root?.classList.remove('on'); this.g.hud.root.classList.remove('cmdd'); }
  private rows(): Row[] {
    const g = this.g, p = g.player, S = g.stats, P = g.save.player;
    if (this.tab === 0) return artsOf(p.weapon).map(a => { const locked = a.tier > weaponTier(P, a.weapon), block = locked ? `Needs ${TIERS[a.tier]} ${WEAPONS[a.weapon].kind} mastery` : p.artBlock(a.id), mind = Math.round(a.mind * S.mindCost); return { icon: a.icon, color: a.el ? ELEMENTS[a.el].color : '#ece2cb', name: a.name, note: locked ? block! : a.el ? `${ELEMENTS[a.el].name} blade` : 'Any blade', cost: `<i class="cpips">${'<s></s>'.repeat(a.atb)}</i>${mind ? `<span class="mind">${mind} Mind</span>` : ''}`, desc: a.desc, block, go: () => p.useArt(a.id) }; });
    if (this.tab === 1) return ([...ELEMENT_IDS, 'golden'] as Element[]).map(e => { const E = ELEMENTS[e], loose = e === 'golden' && p.arms.element === e; return { icon: E.icon, color: E.color, name: E.name, note: p.arms.chant?.el === e ? 'Spend a charge to quicken the chant' : loose ? 'Held: use it to release Sovereign Discharge' : p.arms.element === e ? 'In the blade now' : e === 'golden' ? 'Katana only' : 'Any blade', cost: loose ? '' : p.arms.chant?.el === e ? '<i class="cpips"><s></s></i>' : `<span class="mind">${p.chantCost(e)} Mind</span>`, desc: E.desc, block: loose ? null : p.chantBlock(e), go: () => p.chant(e) }; });
    const held = new Map<string, number>(); for (const s of P.inv) if (ITEMS[s.id]?.kind === 'consumable') held.set(s.id, (held.get(s.id) ?? 0) + s.qty);
    return [...held].map(([id, n]) => { const d = ITEMS[id]; return { icon: d.icon, color: d.use?.mp ? '#7fb0f0' : d.use?.buff ? '#ffcf80' : '#ef6a52', name: d.name, note: '', cost: `<span>${n} held</span>`, desc: d.desc, block: null, go: () => p.consume(id) }; });
  }
  /** Redraws if anything shown has changed. The HUD calls this ten times a second while the menu is open. */
  refresh() {
    if (!this.open) return; const R = this.rows(), n = R.length, i = (this.at[this.tab] = Math.max(0, Math.min(n - 1, this.at[this.tab]))), from = Math.max(0, Math.min(n - SHOWN, i - SHOWN + 1)), r = R[i], B = this.g.settings.binds;
    const html = `<div class="ct">${TABS.map((t, k) => `<b class="${k === this.tab ? 'on' : ''}">${t}</b>`).join('')}</div><div class="cl">${R.slice(from, from + SHOWN).map((q, k) => `<div class="cr${from + k === i ? ' on' : ''}${q.block ? ' no' : ''}" style="--c:${q.color}"><kbd>${k + 1}</kbd>${icon(q.icon)}<div>${esc(q.name)}${q.note ? `<small>${esc(q.note)}</small>` : ''}</div><div class="ccost">${q.cost}</div></div>`).join('') || '<p class="cnone">You are carrying nothing to use.</p>'}</div><div class="cd">${r ? `${esc(r.desc)}${r.block ? `<em>${esc(r.block)}</em>` : ''}` : ''}</div><div class="ck"><span class="key">${keyLabel(B.interact)}</span>Use<span class="key">${keyLabel(B.left)}</span><span class="key">${keyLabel(B.right)}</span>Tab<span class="key">${keyLabel(B.command)}</span>Close</div>`;
    if (html !== this.shown) { this.shown = html; this.root!.innerHTML = html; }
  }
  private move(d: number) { const n = this.rows().length; if (!n) return; this.at[this.tab] = (this.at[this.tab] + d + n) % n; this.g.audio.play('hover'); this.refresh(); }
  private turn(d: number) { this.tab = (this.tab + d + TABS.length) % TABS.length; this.g.audio.play('page'); this.refresh(); }
  private confirm() { const r = this.rows()[this.at[this.tab]]; if (!r) return; if (r.block) { this.g.warn(r.block); return; } if (r.go()) this.close(); else this.refresh(); }
  /** Handles one key press; false leaves it to the game. */
  key(code: string): boolean {
    if (!this.open) return false; const B = this.g.settings.binds, digit = /^(?:Digit|Numpad)([1-6])$/.exec(code);
    if (code === 'Escape' || code === B.command) this.close(); else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space' || code === B.interact) this.confirm();
    else if (digit) { const n = this.rows().length, from = Math.max(0, Math.min(n - SHOWN, this.at[this.tab] - SHOWN + 1)), i = from + Number(digit[1]) - 1; if (i < n) { this.at[this.tab] = i; this.refresh(); this.confirm(); } }
    else if (code === B.forward || code === 'ArrowUp') this.move(-1); else if (code === B.back || code === 'ArrowDown') this.move(1);
    else if (code === B.left || code === 'ArrowLeft') this.turn(-1); else if (code === B.right || code === 'ArrowRight') this.turn(1);
    // Q and E turn the tabs as a pair, unless E is the interact key, which confirms. Q alone then steps forward through all three.
    else if (code === 'KeyE') this.turn(1); else if (code === 'KeyQ') this.turn(B.interact === 'KeyE' ? 1 : -1); else return false; return true;
  }
  click() { if (this.open) this.confirm(); }
}
