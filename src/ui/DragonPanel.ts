import type { Game } from '../core/Game';
import { ART, CHANT, CONFIGS, DRAGON_XP, ELEMENTS, ELEMENT_IDS, GOLDEN_CHANT, GOLDEN_HOLD, GOLDEN_TIER, REACTIONS, TIERS, WEAPONS, WEAPON_IDS, WEAPON_XP, artsOf, type ArtDef, type Element, type MasteryTier, type WeaponId } from '../data/dragon';
import { STATUS } from '../combat/formulas';
import { derive, dragonTier, weaponTier } from '../progression/Stats';
import { ITEMS } from '../data/items'; import { VOICE_OF, chantEase, holds, mindEase, voicesHeld } from '../data/voices';
import { keyLabel } from '../core/Settings';
import { $$, icon } from './dom';
import { ScrollPanel } from './ScrollPanel';
import { canFollow, teachers, bondProgress, chooseBond } from '../progression/Bonds';
import { QUEST } from '../data/quests';
import { ready } from '../progression/Scroll';
import { live } from '../progression/live';

type View = 'bonds' | 'scroll' | 'arts' | 'elements' | 'reactions' | 'mastery';
type Base = Exclude<Element, 'golden'>;
const VIEWS: [View, string][] = [['scroll', 'Dragon Scroll'], ['arts', 'Blades and arts'], ['elements', 'Enchantments'], ['reactions', 'Reactions'], ['mastery', 'Mastery'], ['bonds', 'Bonds']];
const pct = (n: number) => Math.round(n * 100) + '%', secs = (n: number) => Math.round(n * 10) / 10 + ' s';
const st = (k: string, v: string | number) => `<div class="st"><span>${k}</span><b>${v}</b></div>`;
const key = (c: string) => `<span class="key">${keyLabel(c)}</span>`;
/** Experience within the current tier, for a progress line. */
function progress(xp: number, table: number[], t: MasteryTier) { return t >= 3 ? { k: 1, text: 'Mastered' } : { k: (xp - table[t]) / (table[t + 1] - table[t]), text: `${Math.floor(xp)} of ${table[t + 1]} to ${TIERS[t + 1]}` }; }
const line = (k: number) => `<i class="pl"><i style="width:${(Math.min(1, Math.max(0, k)) * 100).toFixed(1)}%"></i></i>`;

/** The Dragon Arms screen: four blades and their arts, sixteen enchantments, reactions and mastery. */
export class DragonPanel {
  private view: View = 'arts'; private w: WeaponId | null = null; private art = 'dragon_fang'; private el: Base = 'fire';
  private scroll: ScrollPanel;
  constructor(private g: Game, private redraw: () => void) { this.scroll = new ScrollPanel(g, redraw); }
  /** Which view is showing, so that scrolling is only kept within one. */
  get at() { return this.view; }
  /** Called when the screen is opened from play: starts from the blade in hand. */
  opened() { this.pick(this.g.save.player.active); this.scroll.opened(); if (live('scroll') && ready(this.g.save.player)) this.view = 'scroll'; }
  key(code: string, root: HTMLElement) { return this.view === 'scroll' && this.scroll.key(code, root); }
  private bonds() {
    const save = this.g.save, player = save.player;
    const fighting = this.g.combat.inCombat > 0;
    const cards = teachers.map(b => {
      const unlocked = canFollow(save,b.id), active = player.bond === b.id;
      const clue = 'Finish “' + QUEST[b.quest].name + '”';
      const { rank, xp, next } = bondProgress(player, b.track);
      const track = b.track === 'elements' ? 'Dragon Arms' : WEAPONS[b.track].kind;
      const amount = Math.round(b.step * rank * 100);
      const status = active ? 'Active · Release' : unlocked ? 'Choose' : 'Locked';
      return `<button class="bond-card ${active ? 'on' : ''}" data-bond="${b.id}" aria-pressed="${active}" ${!unlocked || fighting ? 'disabled' : ''}>
        <span class="bond-title"><b>${b.name}</b><small>${status}</small></span>
        <span>${amount > 0 ? '+' : ''}${amount}% ${b.effect}</span>
        <small>${unlocked ? 'Rank ' + rank + ' of 4' : clue}</small>
        <small>${track} · ${next ? Math.ceil(next - xp) + ' mastery to next rank' : 'Mastered'}</small>
      </button>`;
    });
    return `<div class="scroll"><div class="da-head"><h2>Bonds of the Vale</h2>
      <p class="sub">Help someone to earn their trust. Carry one bond at a time. Its strength follows your mastery and stays with you across blade changes.</p>
      <p>${fighting ? 'Finish the fight before changing bonds.' : 'Switch freely outside combat.'}</p></div>
      <div class="bond-grid">${cards.join('')}</div></div>`;
  }
  private pick(w: WeaponId) { this.w = w; if (ART[this.art].weapon !== w) this.art = artsOf(w)[0].id; }
  html(): string {
    if (!this.w) this.opened();
    return `<div class="body da"><div class="filters">${VIEWS.filter(([k]) => k !== 'scroll' || live('scroll')).map(([k, n]) => `<button data-v="${k}" class="${k === this.view ? 'on' : ''}">${n}</button>`).join('')}</div>${{ bonds: () => this.bonds(), scroll: () => this.scroll.html(), arts: () => this.arts(), elements: () => this.elements(), reactions: () => this.reactions(), mastery: () => this.mastery() }[this.view]()}</div>`;
  }
  bind(root: HTMLElement) {
    if (this.view === 'scroll') this.scroll.bind(root);
    const on = (s: string, f: (d: DOMStringMap) => void) => { for (const e of $$(root, s)) e.addEventListener('click', () => { f(e.dataset); this.redraw(); }); };
    on('[data-bond]', d => {
      if (!chooseBond(this.g.save, d.bond!, this.g.combat.inCombat > 0)) return;
      this.g.refreshStats();
      this.g.audio.play('page');
      this.g.autosave();
    });
    on('[data-v]', d => { this.view = d.v as View; }); on('[data-w]', d => this.pick(d.w as WeaponId)); on('[data-art]', d => { this.art = d.art!; }); on('[data-cfg]', d => { const [w, e] = d.cfg!.split(':'); this.pick(w as WeaponId); this.el = e as Base; });
  }
  // ---------- blades and their arts
  private arts() {
    const P = this.g.save.player, w = this.w!, W = WEAPONS[w], t = weaponTier(P, w), D = derive(P, w), pr = progress(P.wm[w], WEAPON_XP, t);
    const rows = ([0, 1, 2] as MasteryTier[]).map(r => { const open = t >= r, L = artsOf(w).filter(a => a.tier === r); return `<div class="da-tier ${open ? '' : 'shut'}"><h6>${TIERS[r]}</h6><div>${L.map(a => `<button class="da-art ${open ? 'got' : ''} ${a.id === this.art ? 'on' : ''}" data-art="${a.id}" style="--ec:${a.el ? ELEMENTS[a.el].color : 'var(--bone)'}">${icon(a.icon)}<span>${a.name}<small>${open ? (a.el ? ELEMENTS[a.el].name + ' only' : 'Any element or none') : 'Needs ' + TIERS[r]}</small></span></button>`).join('')}</div></div>`; }).join('');
    return `<div class="da-arts"><div class="scroll da-ws">${WEAPON_IDS.map((x, i) => { const q = weaponTier(P, x); return `<button class="da-w ${x === w ? 'on' : ''}" data-w="${x}">${icon(WEAPONS[x].icon)}<span>${WEAPONS[x].name}${P.blades[x] ? ` +${P.blades[x]}` : ''}<small>${WEAPONS[x].kind}, ${TIERS[q]}</small></span><kbd>${i + 1}</kbd>${line(progress(P.wm[x], WEAPON_XP, q).k)}</button>`; }).join('')}<p class="fine">Variety teaches a blade most: change blades, deflect, and follow one art with a different one, against foes who can still hurt you.</p></div>
<div class="scroll da-tree"><div class="da-head"><h2>${W.name}</h2><p class="sub">${W.kind}, ${W.spec}. Path of ${W.tree}.</p><p>${W.desc}</p><div class="da-prog">${line(pr.k)}<span>${TIERS[t]}. ${pr.text}</span></div></div>${rows}<div class="da-tier ${t >= 3 ? '' : 'shut'}"><h6>${TIERS[3]}</h6><p>No new art, only certainty. Every tier with a blade adds 5% to critical damage, 5% to posture damage and 12 ms to its deflections.</p></div></div>
<div class="scroll">${this.artCard(ART[this.art], t, D.mindCost)}<div class="detail slim"><h5>In the hand</h5>${st('Attack', Math.round(D.phys))}${st('Critical', Math.round(D.crit) + '%')}${st('Deflect window', Math.round(D.deflect * 1000) + ' ms')}${st('Guard', pct(D.guard))}${st('Reach', W.combo[0].range.toFixed(1) + ' m')}</div></div></div>`;
  }
  private artCard(a: ArtDef, t: MasteryTier, mc: number) {
    const open = t >= a.tier, c = a.el ? ELEMENTS[a.el].color : 'var(--bronze-hi)'; return `<div class="detail" style="--c:${c}"><h3>${a.name}</h3><div class="r">${TIERS[a.tier]} ${WEAPONS[a.weapon].kind} art</div><div class="d">${a.desc}</div>${st('ATB', a.atb + (a.atb > 1 ? ' charges' : ' charge'))}${a.mind ? st('Mind', Math.round(a.mind * mc)) : ''}${st('Element', a.el ? `<span style="color:${c}">${ELEMENTS[a.el].name} on the blade</span>` : 'Any or none')}${st('Enchantment spent', a.spend + '%')}${a.release ? '<div class="r" style="margin-top:9px">Stronger the more enchantment it lets go</div>' : ''}${open ? '' : `<div class="lock">${icon('padlock')}Reach ${TIERS[a.tier]} with the ${WEAPONS[a.weapon].kind.toLowerCase()} to learn this</div>`}</div>`;
  }
  // ---------- sixteen enchantments
  private elements() {
    const P = this.g.save.player, w = this.w!, e = this.el, c = CONFIGS[w][e], E = ELEMENTS[e], D = derive(P, w), b = this.g.settings.binds, dt = dragonTier(P), L = artsOf(w).filter(a => a.el === e);
    return `<div class="da-el"><div class="scroll"><div class="cfg"><span></span>${ELEMENT_IDS.map(x => `<div class="ch" style="--ec:${ELEMENTS[x].color}">${icon(ELEMENTS[x].icon)}${ELEMENTS[x].name}</div>`).join('')}${WEAPON_IDS.map(x => `<div class="rh">${icon(WEAPONS[x].icon)}${WEAPONS[x].kind}</div>${(ELEMENT_IDS as Base[]).map(y => `<button class="cc ${x === w && y === e ? 'on' : ''}" data-cfg="${x}:${y}" style="--ec:${ELEMENTS[y].color}">${CONFIGS[x][y].name}<small>${CONFIGS[x][y].fn}</small></button>`).join('')}`).join('')}</div><p class="fine">One blade holds one element at a time. Changing either lets the enchantment go.</p></div>
<div class="scroll"><div class="detail" style="--c:${E.color}"><h3>${c.name}</h3><div class="r">${E.name} on the ${WEAPONS[w].kind.toLowerCase()}</div><div class="d">${c.fn}. ${E.desc}</div>${st('Elemental damage', pct(c.elem))}${st('Posture damage', pct(c.posture))}${st('Ailment buildup', pct(c.build))}${st('Ailment', `<span style="color:${STATUS[E.status].color}">${STATUS[E.status].name}</span>`)}${st('Mind to chant', Math.round(E.mind * D.mindCost))}${st('Chant', secs(CHANT[dt].time * chantEase(P, e)))}${st('Holds for', secs(CHANT[dt].hold))}${st('Bell voice', holds(P, VOICE_OF[e]) ? `${ITEMS[VOICE_OF[e]!].name}: chants 15% quicker` : 'Not found yet')}${L.length ? st('Unlocks', L.map(a => a.name).join(', ')) : ''}<div class="how">Draw with ${key('Digit' + (WEAPON_IDS.indexOf(w) + 1))}, chant with ${key(b[e])}. Press ${key(b.dispel)} to dispel it or stop a chant.</div></div></div></div>`;
  }
  // ---------- reactions
  private reactions() {
    const from = (id: string) => ELEMENT_IDS.find(x => ELEMENTS[x].status === id)!;
    return `<div class="scroll"><div class="da-intro"><h2>Making a weakness</h2><p>Leave one element's ailment on a foe, then strike with a second while it lasts. The two meet, stance breaks faster, and the foe lies open to a third for a while. What was immune only becomes resistant.</p></div><div class="rx">${REACTIONS.map(r => { const a = ELEMENTS[from(r.from)], b = ELEMENTS[r.by]; return `<div class="rr"><span class="mix"><b style="color:${a.color}">${icon(a.icon)}${STATUS[r.from].name}</b><em>then</em><b style="color:${b.color}">${icon(b.icon)}${b.name}</b></span><span class="nm">${r.name}<small>${r.text}</small></span><span class="ef"><b>Opens to ${r.expose.map(x => `<span style="color:${ELEMENTS[x].color}">${ELEMENTS[x].name}</span>`).join(', ')}</b><small>${[`${pct(r.posture)} of its posture`, r.crack && `armour cracked ${r.crack} s`, r.area && `spreads ${r.area} m`].filter(Boolean).join(', ')}</small></span></div>`; }).join('')}</div><p class="fine">Ailments last ${ELEMENT_IDS.map(x => `${STATUS[ELEMENTS[x].status].name.toLowerCase()} ${STATUS[ELEMENTS[x].status].time} s`).join(', ')}. Bosses take less posture damage from a reaction.</p></div>`;
  }
  // ---------- mastery, passives, golden
  private mastery() {
    const P = this.g.save.player, t = dragonTier(P), pr = progress(P.dm, DRAGON_XP, t), D = derive(P), G = ELEMENTS.golden, b = this.g.settings.binds, gold = t >= GOLDEN_TIER;
    const rule = (i: number) => { const c = CHANT[i]; return `<div class="cr ${i === t ? 'on' : i > t ? 'shut' : ''}"><b>${TIERS[i]}<small>${i === t ? 'now' : i === t + 1 ? 'next' : i < t ? 'passed' : DRAGON_XP[i] + ' experience'}</small></b><span>${c.say}<small>Chant ${secs(c.time)}, holds ${secs(c.hold)}. ${[c.move < 0.5 ? 'Slow steps' : c.move < 1 ? 'Walk' : 'Move freely', c.dodge && 'dodge', c.guard && 'guard', c.attack && 'attack'].filter(Boolean).join(', ')}.</small></span></div>`; };
    return `<div class="da-m"><div class="scroll"><h5>Dragon Arms mastery</h5><div class="da-prog">${line(pr.k)}<span>${TIERS[t]}. ${pr.text}</span></div>${[0, 1, 2, 3].map(rule).join('')}<p class="fine">Two elements meeting teach the most, then a fresh chant that finds a foe, then striking what is weak to it. A blow while you chant can break it, and a chant broken near its end turns on you.</p></div>
<div class="scroll"><h5>Passives</h5><div class="pas">${icon('heart-organ')}<div><b>Dragon Heart</b><p>Against a much stronger foe, or a boss, the body's abilities rise by 18%. Exertion costs more while it lasts.</p></div></div><div class="pas">${icon('dragon-spiral')}<div><b>Dragon Veins</b><p>Dragon Arms mastery makes chants quicker and Mind costs lighter.</p>${st('Mind costs', pct(D.mindCost))}${st('Enchantment strength', pct(D.enchant))}</div></div></div>
<div class="scroll"><div class="detail gold" style="--c:${G.color}"><h3>${icon(G.icon)}The Golden element</h3><div class="r">${gold ? `Chant with ${keyLabel(b.golden)}` : `Needs ${TIERS[GOLDEN_TIER]} Dragon Arms mastery`}</div><div class="d">${G.desc}</div><h6>Sovereign Enchantment</h6><p>Only ${WEAPONS.katana.name} can hold it. The full chant takes ${secs(GOLDEN_CHANT)}, standing still and undefended. It then stays for ${GOLDEN_HOLD} s, far stronger than any single element.</p><h6>Sovereign Discharge</h6><p>Press ${key(b.golden)} again while the blade is golden to release everything at once. Exhaustion follows, so be sure.</p>${st('Mind', Math.round(G.mind * D.mindCost * mindEase(P, 'golden')))}${st('Bell voices', voicesHeld(P) === 4 ? 'All four: costs 20% less Mind' : `${voicesHeld(P)} of 4. All four make this 20% lighter`)}${st('Your Mind', D.maxMp)}</div></div></div>`;
  }
}
