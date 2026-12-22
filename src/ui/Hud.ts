import { warningMark } from './warningMark';
import * as THREE from 'three';
import './hud.css';
import type { Game } from '../core/Game';
import type { Enemy } from '../entities/Enemy';
import { RARITY_COLOR } from '../data/items';
import { ART, CHANT, ELEMENTS, ELEMENT_IDS, WEAPONS, WEAPON_IDS, type Element } from '../data/dragon';
import { speaker } from '../data/cast';
import { QUEST, chapterOf } from '../data/quests';
import { AFFINITY, BLOW, STATUS, type Blow } from '../combat/formulas';
import type { BattleTally, Rank } from '../combat/Battle';
import type { ChantState } from '../combat/DragonArms';
import { quickArts } from '../combat/Atb';
import { cueFor } from '../combat/Flow';
import { count } from '../inventory/Inventory';
import { configName, dragonTier, xpToNext, MAX_LEVEL } from '../progression/Stats';
import { keyLabel } from '../core/Settings';
import { HALF } from '../data/locations';
import { $, $$, el, esc, icon } from './dom';

const ELS: Element[] = [...ELEMENT_IDS, 'golden'], QUIET = new Set(['Pressured', 'Interrupted', 'Reeling', 'Weak point']), LESSONS = 4, CHANT_LESSONS = 3, MAX_NUMS = 48;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
interface Num { e: HTMLElement; p: THREE.Vector3; t: number; vx: number; life: number }
/** A horizontal fill that writes to the page only when it has visibly moved. */
class Meter { private v = -1; constructor(private e: HTMLElement) {} set(n: number) { const v = Math.round(clamp01(n) * 400) / 400; if (v !== this.v) { this.v = v; this.e.style.transform = `scaleX(${v})`; } } }
interface FoeBar { root: HTMLElement; hp: Meter; ghost: Meter; post: Meter; broken: boolean }
interface Warning { root: HTMLElement; k: Meter; blow: Blow; last: number; seen: boolean }
/** In-play overlay. Reads game state each frame and only touches the DOM when a value changes. */
export class Hud {
  readonly root: HTMLElement; private nums: Num[] = []; private pool: HTMLElement[] = []; private bars = new Map<Enemy, FoeBar>(); private warnings = new Map<Enemy, Warning>(); private plates = new Map<object, HTMLElement>(); private v = new THREE.Vector3(); private cache: Record<string, string | number | boolean> = {}; private mini: CanvasRenderingContext2D; private layer: HTMLElement; private box: HTMLElement; private lockEl: HTMLElement; private way: HTMLElement; private bt = 0; private bq: { title: string; sub?: string }[] = []; private hintT = 0; private miniT = 0; private slowT = 0; private w = innerWidth; private h = innerHeight;
  private refs = new Map<string, HTMLElement>(); private meters = new Map<string, Meter>(); private atb: { e: HTMLElement; m: Meter }[] = []; private chant: ChantState | null = null; private foe: Enemy | null = null; private voice = ''; private resultT = 0; private tele: HTMLElement | null = null; private teleT = 0;
  // Keep DOM measurements off the frame loop. Transforming a label does not
  // change its layout size, so only new text and window resizes need a read.
  private corners: DOMRect[] = [];
  private labelBoxes = new WeakMap<globalThis.Element, DOMRectReadOnly>();
  private labels = new ResizeObserver(entries => {
    for (const row of entries) if (row.contentRect.width) this.labelBoxes.set(row.target, row.contentRect);
  });
  constructor(private g: Game, ui: HTMLElement) {
    this.root = el(`<div class="hud off"><div class="lay"></div>
      <div class="vit"><div class="fx"></div><div class="vr"><div class="bar hp"><u></u><i></i></div><b class="hpn"></b></div><div class="vr"><div class="bar mp"><i></i></div><b class="mpn"></b></div><div class="bar sp"><i></i></div><div class="atb"></div><div class="xpline"><b></b><div class="x"><i></i></div><span></span></div></div>
      <div class="combo"><b></b><span></span></div><div class="cue"></div><div class="hmid"><div class="chant"><h4></h4><p></p><div class="cb"><i></i></div><small></small></div><div class="pose"><i></i></div></div>
      <div class="hblades"><div class="qa"></div><div class="ench"><b></b><div class="eb"><i></i></div><span></span></div><div class="ws">${WEAPON_IDS.map((w, i) => `<div class="wslot" data-w="${w}"><kbd>${i + 1}</kbd>${icon(WEAPONS[w].icon)}<small>${WEAPONS[w].kind}</small></div>`).join('')}</div></div>
      <div class="kit"><div class="cap"></div><div class="els"></div></div>
      <div class="mini"><canvas width="352" height="352"></canvas><div class="clock"></div></div><div class="track"></div><div class="prompt"></div><div class="banner"></div>
      <div class="htop"><div class="foe"><h3></h3><p></p><div class="bar fhp"><u></u><i></i></div><div class="fpost"><i></i></div><div class="faff"></div><div class="fstate"></div></div><div class="hint"></div></div><div class="spoken"></div><div class="fres"></div></div>`, ui);
    this.box = el('<div class="toasts"></div>', ui); this.layer = this.r('.lay'); this.mini = $<HTMLCanvasElement>(this.root, 'canvas').getContext('2d')!; this.lockEl = el('<div class="fl"><div class="lockr"></div></div>', this.layer); this.way = el('<div class="fl way"></div>', this.layer); addEventListener('resize', () => { this.w = innerWidth; this.h = innerHeight; });
    const panels = [this.r('.mini'), this.r('.track')];
    const sizes = new ResizeObserver(() => { this.corners = panels.map(p => p.getBoundingClientRect()); });
    for (const pane of [this.root, ...panels]) sizes.observe(pane);
    this.labels.observe(this.way);
    const b = g.bus; b.on('toast', t => this.toast(t.text, t.kind, t.icon, t.rarity)); b.on('banner', t => { if (!this.bq.some(x => x.title === t.title)) this.bq.push(t); }); b.on('questStarted', e => { this.bq.push({ title: QUEST[e.id].name, sub: QUEST[e.id].main ? `Chapter ${chapterOf(e.id)}` : 'Side quest' }); g.audio.play('quest'); }); b.on('questStage', e => { if (e.id !== g.save.world.tracked) this.toast(`Journal updated: ${QUEST[e.id].name}`, 'quest', 'scroll-quill'); }); b.on('questDone', e => { this.bq.push({ title: QUEST[e.id].name, sub: 'Complete' }); g.audio.play('questdone'); });
  }
  // ---------- helpers
  /** Element inside the overlay, looked up once. */
  private r(s: string) { let e = this.refs.get(s); if (!e) this.refs.set(s, (e = $(this.root, s))); return e; }
  private m(s: string, v: number) { let m = this.meters.get(s); if (!m) this.meters.set(s, (m = new Meter(this.r(s)))); m.set(v); }
  private set(k: string, v: string | number | boolean, f: () => void) { if (this.cache[k] !== v) { this.cache[k] = v; f(); } }
  private text(s: string, v: string | number) { this.set(s, v, () => (this.r(s).textContent = String(v))); }
  private html(s: string, v: string) { this.set(s, v, () => (this.r(s).innerHTML = v)); }
  private on(s: string, cls: string, v: boolean) { this.set(s + ' ' + cls, v, () => this.r(s).classList.toggle(cls, v)); }
  /** Counts how often something has been explained; true while it still should be. */
  private lesson(id: string, times: number) { const f = this.g.save.world.flags, n = f[id] ?? 0; if (n >= times) return false; f[id] = n + 1; return true; }
  // ---------- messages
  /** News that can wait until the fight is over. */ private later: [string, string, string?, string?][] = [];
  private get fighting() { return this.g.mode === 'play' && this.g.combat.inCombat > 0; }
  get hinting() { return this.hintT > 0 || !!this.held; }
  toast(text: string, kind = 'info', ic?: string, rarity?: string) { if (kind === 'react') { if (!this.lesson('react', 3)) return; } else if (kind !== 'warn' && this.fighting) { this.later.push([text, kind, ic, rarity]); return; } const box = this.box, last = box.lastElementChild as HTMLElement | null; if (last && last.dataset.t === text && kind === 'warn') return; const e = el(`<div class="toast ${kind}" data-t="${esc(text)}"${rarity ? ` style="color:${RARITY_COLOR[rarity as never]}"` : ''}>${ic ? icon(ic) : ''}<span>${esc(text)}</span></div>`, box); while (box.children.length > 6) box.firstElementChild!.remove(); setTimeout(() => e.classList.add('out'), 3600); setTimeout(() => e.remove(), 4200); }
  /** News about the game itself. Shown over everything, fight or menu. */
  notice(text: string) { const e = el(`<div class="notice">${icon('ringing-bell')}<span>${esc(text)}</span></div>`, this.box.parentElement!); this.g.audio.play('quest'); setTimeout(() => e.remove(), 9000); }
  /** Something to read in peace. A fight holds it back until afterwards, and it goes as soon as `done` says the player has done it. */
  hint(html: string, t = 7, done?: () => boolean) { if (this.fighting) { this.held = { html, t, done }; return; } const h = this.r('.hint'); h.innerHTML = html; h.classList.add('on'); this.hintT = t; this.tip = { html, t, done }; }
  /** Something said aloud in the middle of a fight: one low line that gets in nobody's way. */
  speak(html: string, t = 5) { const e = this.r('.spoken'); e.innerHTML = html; e.classList.add('on'); clearTimeout(this.spokenT); this.spokenT = window.setTimeout(() => e.classList.remove('on'), t * 1000); } private spokenT = 0;
  /** Takes the hint away, now or before it was ever shown. */
  hush() { this.held = this.tip = null; this.hintT = 0; this.r('.hint').classList.remove('on'); }
  private tip: { html: string; t: number; done?: () => boolean } | null = null; private held: Hud['tip'] = null;
  private hints(dt: number) {
    if (this.held && !this.fighting) { const q = this.held; this.held = null; if (!q.done?.()) this.hint(q.html, q.t, q.done); } if (this.hintT <= 0) return;
    if (this.tip?.done?.()) return this.hush(); if (this.fighting) { const q = this.tip!, left = Math.max(4, this.hintT); this.hush(); this.held = { ...q, t: left }; return; } if ((this.hintT -= dt) <= 0) this.hush();
  }
  number(x: number, y: number, z: number, text: string, cls: string, color?: number, big = false) {
    if ((!this.g.settings.numbers && /^\d/.test(text)) || (QUIET.has(text) && this.fighting)) return; if (this.nums.length >= MAX_NUMS) this.drop(0); const e = this.pool.pop() ?? document.createElement('div'), word = cls === 'react' || cls === 'press'; e.className = `fl num ${cls}${big ? ' big' : ''}`; e.style.color = color === undefined ? '' : '#' + color.toString(16).padStart(6, '0'); e.textContent = text; this.layer.appendChild(e);
    const k = word ? 0 : 0.6; this.nums.push({ e, p: new THREE.Vector3(x + (Math.random() - 0.5) * k, y, z + (Math.random() - 0.5) * k), t: 0, vx: word ? 0 : (Math.random() - 0.5) * 34, life: cls === 'react' ? 1.6 : big || cls === 'crit' || cls === 'good' || cls === 'press' ? 1.25 : 0.95 });
  }
  private drop(i: number) { const n = this.nums[i]; n.e.remove(); this.pool.push(n.e); this.nums.splice(i, 1); }
  /** Results of a fight. Stays about five seconds and never takes control away. */
  result(t: BattleTally, rank: Rank) {
    const s = Math.round(t.time), row = (n: string, v: string | number) => `<span>${n}</span><b>${v}</b>`, e = this.r('.fres'); e.innerHTML = `<div class="rk ${rank}"><small>Rank</small>${rank}</div><div class="rs">${row('Time', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)}${row('Deflections', t.deflects)}${row('Experience', Math.round(t.xp))}${row('Counters', t.counters)}${row('Gold', Math.round(t.gold))}${row('Stances broken', t.staggers)}${row('Damage taken', Math.round(t.taken))}${row('Executions', t.executions)}</div>`; e.classList.add('on'); this.resultT = 5;
  }
  toggleTelemetry() { if (this.tele) { this.tele.remove(); this.tele = null; } else { this.tele = el('<div class="tele"></div>', this.root); this.teleT = 0; } this.root.classList.toggle('teled', !!this.tele); return !!this.tele; }
  private telemetry() {
    const s = this.g.combat.tele.summary(), pad = (k: string, v: string | number, n = 22) => k.padEnd(n) + String(v).padStart(7), rows = (p: string, n: number) => Object.entries(s.by).filter(([k]) => k.startsWith(p)).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, n).map(([k, q]) => `${(ART[k.slice(p.length)]?.name ?? k.slice(p.length)).slice(0, 17).padEnd(17)}${String(q.hits).padStart(5)}${String(Math.round(q.dmg)).padStart(7)}${String(Math.round(q.posture)).padStart(8)}`);
    const t = [`COMBAT TELEMETRY  ${s.seconds} s`, pad('dealt / taken', `${Math.round(s.dealt)} / ${Math.round(s.taken)}`, 18), pad('damage per second', s.dps), pad('ATB gained / spent', `${s.atbGained} / ${s.atbSpent}`, 18), ...Object.entries(s.counts).filter(([, v]) => v).map(([k, v]) => pad(k, v)), `${''.padEnd(17)} hits damage posture`, ...rows('weapon ', 4), ...rows('element ', 6), ...rows('move ', 6)].join('\n');
    const say = 'game' in window ? 'In the console, game.combat.tele.json() exports the log.' : 'Add ?dev to the address, then game.combat.tele.json() in the console exports the log.', full = `${t}\n\n${say}`; if (this.tele!.textContent !== full) this.tele!.textContent = full;
  }
  // ---------- placement
  private project(x: number, y: number, z: number) { return this.v.set(x, y, z).project(this.g.camera.cam); }
  /** The next thing to do, as last announced. */ private aim: string | null = null;
  private place(e: HTMLElement, x: number, y: number, z: number, dx = 0, dy = 0, center = true) {
    const v = this.project(x, y, z), vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    e.style.display = vis ? '' : 'none';
    if (!vis) return false;
    const sx = (v.x + 1) * .5 * this.w + dx, sy = (1 - v.y) * .5 * this.h + dy;
    const box = this.labelBoxes.get(e);
    if (box) {
      const w = box.width / 2, h = box.height / 2;
      const covered = this.corners.some(c => c.height && sx+w > c.left && sx-w < c.right && sy+h > c.top && sy-h < c.bottom);
      e.style.visibility = covered ? 'hidden' : '';
    }
    e.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)${center ? ' translate(-50%,-50%)' : ''}`;
    return true;
  }
  // ---------- frame
  update(dt: number) {
    const g = this.g; this.set('vis', g.hudVisible, () => this.root.classList.toggle('off', !g.hudVisible)); if (!g.hudVisible || g.dialogueOpen) { if (g.command?.open) g.command.close(); } if (!g.hudVisible) return; this.set('talk', g.dialogueOpen, () => this.root.classList.toggle('talk', g.dialogueOpen));
    this.vitals(); this.chanting(); this.panel(); this.slowT -= dt; if (this.slowT <= 0) { this.slowT = 0.1; this.slow(); g.command?.refresh(); } if (this.tele && (this.teleT -= dt) <= 0) { this.teleT = 0.5; this.telemetry(); }
    const ex = !g.command?.open && g.enemies.some(e => e.broken) ? g.combat.executable() : null, pr = g.command?.open ? null : ex ? 'Execute' : g.prompt; this.set('pr', `${pr ?? ''}|${!!ex}|${g.settings.binds.interact}`, () => { const e = this.r('.prompt'); e.classList.toggle('on', !!pr); e.classList.toggle('exec', !!ex); if (pr) e.innerHTML = `<span class="key">${keyLabel(g.settings.binds.interact)}</span>${esc(pr)}`; });
    if (this.bt > 0) { this.bt -= dt; if (this.bt <= 0.9) this.on('.banner', 'on', false); } else if (this.bq.length && !g.uiOpen) { const b = this.bq.shift()!; this.r('.banner').innerHTML = `<h2>${esc(b.title)}</h2>${b.sub ? `<p>${esc(b.sub)}</p>` : ''}`; this.on('.banner', 'on', true); this.bt = 4; }
    this.hints(dt); if (this.resultT > 0 && (this.resultT -= dt) <= 0) this.r('.fres').classList.remove('on');
    this.anchored(dt);
  }
  private vitals() {
    const p = this.g.player, S = this.g.stats, n = S.maxAtb; this.m('.hp i', p.hp / S.maxHp); this.m('.hp u', p.hp / S.maxHp); this.m('.mp i', p.mp / S.maxMp); this.m('.sp i', p.sp / S.maxSp); this.text('.hpn', Math.max(0, Math.ceil(p.hp))); this.text('.mpn', Math.floor(p.mp)); this.on('.hpn', 'low', p.hp < S.maxHp * 0.3); this.on('.bar.sp', 'low', p.weary > 0);
    this.set('atbn', n, () => { const box = this.r('.atb'); box.innerHTML = '<div class="seg"><i></i></div>'.repeat(n) + '<span>ATB</span><em></em>'; this.atb = $$(box, '.seg').map(e => ({ e, m: new Meter($(e, 'i')) })); for (let i = 0; i < n; i++) delete this.cache['atb' + i]; });
    for (let i = 0; i < this.atb.length; i++) { const a = this.atb[i], f = p.atb - i; a.m.set(f); this.set('atb' + i, f >= 0.999, () => a.e.classList.toggle('ready', f >= 0.999)); }
    this.r('.atb').style.setProperty('--tempo', p.gauge.tempo.toFixed(2)); this.set('link', p.gauge.window > 0 && p.atb >= 1 && p.lastArt ? Math.min(3, p.gauge.link + 2) : 0, () => { const n = Number(this.cache.link), e = this.r('.atb em'); e.textContent = n ? `Link ${n}` : ''; });
    const k = p.posture / S.maxPosture; this.on('.pose', 'on', p.posture > 0.5); if (p.posture > 0.5) { this.m('.pose i', k); this.on('.pose', 'hi', k > 0.7); }
    const A = p.arms; if (A.element) { this.m('.eb i', A.energy / 100); this.text('.ench span', `${Math.ceil(A.left)} s`); }
    this.set('wp', `${p.weapon}|${A.element}`, () => { const c = A.element ? ELEMENTS[A.element].color : ''; this.r('.hblades').style.setProperty('--c', c || '#ece2cb'); this.r('.ench').classList.toggle('lit', !!A.element); for (const e of $$(this.root, '.wslot')) e.classList.toggle('on', e.dataset.w === p.weapon); });
  }
  /** The incantation, one line at a time, with marks where each line ends. */
  private chanting() {
    const g = this.g, A = g.player.arms, c = A.chant;
    if (c !== this.chant) { this.chant = c; this.r('.chant').classList.toggle('on', !!c); if (c) { const E = ELEMENTS[c.el], t = dragonTier(g.save.player), gold = c.el === 'golden', n = A.lines.length; this.r('.chant').style.setProperty('--c', E.color); this.r('.chant h4').innerHTML = `${icon(E.icon)}<span>${E.name}</span>`; this.r('.cb').querySelectorAll('s').forEach(s => s.remove()); for (let i = 1; i < n; i++) el(`<s style="left:${(i / n) * 100}%"></s>`, this.r('.cb')); this.r('.chant small').textContent = this.lesson(gold ? 'chant_golden' : 'chant_' + t, CHANT_LESSONS) ? `${gold ? 'Golden allows no movement and no defence.' : CHANT[t].say} ${keyLabel(g.settings.binds[c.el])} again spends an ATB charge to quicken it.` : ''; delete this.cache.line; } }
    if (!c) return; const k = c.t / c.dur, L = A.lines, i = Math.min(L.length - 1, Math.floor(k * L.length)); this.m('.cb i', k); this.set('line', i, () => { const p = this.r('.chant p'); p.textContent = L[i]; p.classList.toggle('odd', i % 2 === 1); });
  }
  /** Boss bar, or the same panel for a locked target. */
  private panel() {
    const g = this.g, f = g.enemies.find(e => e.def.boss && e.engaged && !e.dead && e.active) ?? (g.combat.lock && !g.combat.lock.dead ? g.combat.lock : null);
    if (f !== this.foe) { this.foe = f; this.voice = '-'; const e = this.r('.foe'); e.classList.toggle('on', !!f); if (f) { const d = f.def; e.classList.toggle('big', !!d.boss); this.r('.foe h3').innerHTML = `${esc(d.name)}<small>Level ${d.level}</small>`; this.r('.foe p').textContent = d.boss ? d.title ?? '' : ''; e.querySelectorAll('s').forEach(s => s.remove()); if (d.id === 'regent') for (const x of [67, 34]) el(`<s style="left:${x}%"></s>`, this.r('.foe .fhp')); } }
    if (!f) return; const q = f.bars, sig = q ? `${q.at}${q.voice}` : ''; if (sig !== this.voice) { this.voice = sig; const e = this.r('.foe'); e.querySelector('.fbars')?.remove(); e.style.setProperty('--voice', q ? `#${q.color.toString(16).padStart(6, '0')}` : ''); e.classList.toggle('many', !!q); if (q) { this.r('.foe p').textContent = q.voice; this.r('.foe .fhp').before(el(`<div class="fbars">${Array.from({ length: q.of }, (_, i) => `<b class="${i < q.at ? 'gone' : i === q.at ? 'now' : ''}"></b>`).join('')}</div>`)); } } this.m('.foe .fhp i', f.hp / f.maxHp); this.m('.foe .fhp u', f.ghostHp); this.m('.foe .fpost i', f.broken ? 1 : f.posture / f.def.posture); this.on('.foe', 'broken', f.broken);
    const known = g.save.player.bestiary[f.def.id]?.el; let k = f.def.id; for (const x of ELS) k += `|${known?.includes(x) ? f.affinity(x) : '?'}${Math.ceil(f.open.get(x) ?? 0)}`;
    this.set('aff', k, () => (this.r('.faff').innerHTML = ELS.map(x => { const a = known?.includes(x) ? f.affinity(x) : null, s = Math.ceil(f.open.get(x) ?? 0); return `<span class="${a ?? 'unk'}${s ? ' open' : ''}" style="--c:${ELEMENTS[x].color}">${icon(ELEMENTS[x].icon)}${a ? AFFINITY[a].name : '?'}${s ? ` <b>${s}</b>` : ''}</span>`; }).join('')));
    let c = `${f.broken}${f.pressure > 0}${f.weakT > 0}${f.crack > 0}`; for (const s of f.status) c += s.id; this.set('chips', c, () => (this.r('.fstate').innerHTML = (f.broken ? '<span class="gold">Stance broken</span>' : '') + (f.pressure > 0 ? '<span>Pressured</span>' : '') + (f.weakT > 0 ? '<span class="gold">Weak point</span>' : '') + (f.crack > 0 ? '<span>Armour cracked</span>' : '') + f.status.map(s => `<em style="color:${STATUS[s.id].color}">${icon(STATUS[s.id].icon)}${STATUS[s.id].name}</em>`).join('')));
  }
  /** The chain so far, and the one move worth making next. */
  private guide() {
    const g = this.g, p = g.player, B = g.settings.binds, c = p.chain, fight = this.fighting; this.root.classList.toggle('fight', fight); if (!fight && this.later.length) for (const t of this.later.splice(0).slice(-6)) this.toast(...t);
    this.on('.combo', 'on', c.hits >= 2); if (c.hits >= 2) { this.text('.combo b', c.hits); this.html('.combo span', `hits${c.power > 1.05 ? `<br>+${Math.round((c.power - 1) * 100)}%` : ''}`); }
    const m = fight && g.settings.cues && g.lessons.cues && !g.command?.open && ['move', 'attack', 'art'].includes(p.state) ? p.moment : null, q = m && cueFor(m, { execute: !!g.combat.executable(), art: p.suited(m) }); this.html('.cue', q && q.act !== 'interact' ? `<span class="key">${keyLabel(B[q.act])}</span>${esc(q.text)}` : '');
  }
  /** Things that do not need to be right to the frame. */
  private slow() {
    this.guide(); const g = this.g, p = g.player, S = g.stats, P = g.save.player, W = g.save.world, B = g.settings.binds, A = p.arms;
    this.set('hpw', S.maxHp, () => (this.r('.bar.hp').style.width = Math.min(262, 170 + S.maxHp / 7) + 'px')); this.set('mpw', S.maxMp, () => (this.r('.bar.mp').style.width = Math.min(236, 140 + S.maxMp / 5) + 'px'));
    this.set('lv', `${P.level}|${P.xp}`, () => { const top = P.level >= MAX_LEVEL; this.r('.xpline b').textContent = String(P.level); this.r('.xpline .x i').style.width = (top ? 100 : (P.xp / xpToNext(P.level)) * 100) + '%'; this.r('.xpline span').textContent = top ? 'Highest level' : `${P.xp} / ${xpToNext(P.level)} xp`; });
    const tag = (c: string, ic: string, t: string) => `<span class="tag" style="color:${c}">${ic}${t}</span>`; this.html('.fx', (p.riposte > 0 ? tag('#ffd692', icon('sword-clash'), 'Riposte') : '') + (p.weary > 0 ? tag('#b9a7c9', icon('tired-eye'), `Weary ${Math.ceil(p.weary)}`) : '') + (p.heart ? tag('#ff7d62', icon('dragon-spiral'), 'Dragon Heart') : '') + (p.fort.left > 0 ? tag('#8fdcff', icon('ice-cube'), `Fortress ${p.fort.hits}`) : '') + p.status.map(s => `<span style="color:${STATUS[s.id].color}">${icon(STATUS[s.id].icon)}</span>`).join('') + (p.fed > 0 ? `<span style="color:#ffcf80">${icon('cauldron')}</span>` : ''));
    this.set('els', ELS.map(x => B[x]).join() + B.quick, () => { this.r('.els').innerHTML = ELS.map(x => `<div class="es" data-e="${x}" style="--c:${ELEMENTS[x].color}"><kbd>${keyLabel(B[x])}</kbd>${icon(ELEMENTS[x].icon)}<small></small></div>`).join('') + `<div class="es pot"><kbd>${keyLabel(B.quick)}</kbd>${icon('health-potion')}<small></small></div>`; for (const k in this.cache) if (k.startsWith('es ')) delete this.cache[k]; for (const x of [...ELS.map(q => `[data-e=${q}]`), '.pot']) { this.refs.delete('.es' + x); this.refs.delete(`.es${x} small`); } });
    for (const x of ELS) { const now = A.chant?.el === x, held = A.element === x, no = !now && !held && !!p.chantBlock(x), s = now ? 'Quicken' : held && x === 'golden' ? 'Release' : String(p.chantCost(x)); this.set('es ' + x, `${no}${held}${now}${s}`, () => { const e = this.r(`.es[data-e=${x}]`); e.classList.toggle('low', no); e.classList.toggle('on', held || now); this.r(`.es[data-e=${x}] small`).textContent = s; }); }
    const pots = count(P, 'potion_hp') + count(P, 'potion_hp2'); this.set('es pot', pots, () => { this.r('.es.pot').classList.toggle('low', !pots); this.r('.es.pot small').textContent = String(pots); });
    this.on('.hblades', 'arts', p.blocking && g.combat.inCombat > 0); this.html('.qa', quickArts(p.weapon, A.element).map((a, i) => `<div class="wslot${!a || p.artBlock(a.id) ? ' no' : ''}" style="--c:${a?.el ? ELEMENTS[a.el].color : '#ece2cb'}"><kbd>${i + 1}</kbd>${icon(a?.icon ?? 'dragon-spiral')}<small>${a ? esc(a.name) : 'No element'}</small></div>`).join(''));
    const last = p.lastArt ? ART[p.lastArt] : null;
    if (p.swimming) {
      const depth = Math.max(0, g.world.waterAt(p.x,p.z)-p.y-1.22);
      this.text('.ench b', depth < .25 ? 'Surface' : depth.toFixed(1)+' m deep');
      const key = (bind: string) => `<span class="key">${esc(bind==='Backquote' ? '`' : keyLabel(bind))}</span>`;
      this.html('.cap', `${key(B.dive)}Dive ${key(B.jump)}Rise`);
    } else {
      this.text('.ench b',configName(p.weapon,A.element));
      this.html('.cap', `<span class="key">${keyLabel(B.command)}</span>Commands${last && last.weapon === p.weapon ? `<span class="key">${keyLabel(B.repeat)}</span>${esc(last.name)}` : ''}`);
    }
    const hh = Math.floor(W.hours), mm = Math.floor((W.hours % 1) * 6) * 10; this.text('.clock', `Day ${W.day}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
    const tr = W.tracked && QUEST[W.tracked] && g.quests.isActive(W.tracked) ? W.tracked : null; const next = g.quests.waiting(), more = g.quests.active().filter(i => i !== tr).length, lines = tr ? g.quests.objectives(tr) : []; if (next) lines.length = 0;
    // Whatever is to be done next is said once, when it changes, and stays at the side.
    const current = tr && !next ? g.quests.nextAim(tr, g.world.zone) : undefined;
    const aim = next ? `Talk to ${speaker(next.giver).name}, who knows what comes next` : current?.text ?? ''; if (!g.dialogueOpen && aim !== this.aim) { if (aim && this.aim !== null) this.toast(`Next: ${aim}`, 'quest', 'scroll-quill'); this.aim = aim; }
    const progress = lines.length > 1 ? ' · ' + lines.filter(o => o.ok).length + '/' + lines.length : '';
    const quantity = current && current.need > 1 ? ' <b>' + current.have + '/' + current.need + '</b>' : '';
    const journal = more || lines.length > 1 ? `<small>${keyLabel(B.journal)} · Journal</small>` : '';
    const title = next ? 'What now?' : tr ? QUEST[tr].name + progress : '';
    this.html('.track', title && aim ? `<h4>${esc(title)}</h4><p>${esc(aim)}${quantity}</p>${journal}` : '');
  }
  /** Everything pinned to a place in the world. */
  private anchored(dt: number) {
    const g = this.g, p = g.player; for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]; n.t += dt; if (n.t > n.life) { this.drop(i); continue; } this.place(n.e, n.p.x, n.p.y, n.p.z, n.vx * n.t, -64 * (1 - Math.pow(1 - n.t / n.life, 2.4))); n.e.style.opacity = Math.min(1, (n.life - n.t) * 3).toFixed(2); }
    for (const e of g.enemies) { if (e.dead || !e.active) continue; const d = e.distTo(p); if (!e.def.boss && (e.barT > 0 || g.combat.lock === e) && d < 34) this.foeBar(e); if (d < 30 && e.hostile) this.warning(e); }
    for (const [e, b] of this.bars) if (!g.enemies.includes(e) || e.dead || !e.active || (e.barT <= 0 && g.combat.lock !== e) || e.distTo(p) >= 34) { b.root.remove(); this.bars.delete(e); } for (const [e, w] of this.warnings) if (!g.enemies.includes(e) || e.dead || !e.active || e.tell?.blow !== w.blow || e.distTo(p) >= 30) { w.root.remove(); this.warnings.delete(e); }
    const ns = new Set<object>();
    if (!g.dialogueOpen) for (const n of g.npcs) if (!n.hidden && n.root.visible && n.distTo(p) < 60) {
      const near = n.distTo(p) < 11, q = g.questMark(n.id);
      if (!near && !q) continue;
      ns.add(n);
      let b = this.plates.get(n);
      const key = n.name + q + near;
      if (!b || b.dataset.k !== key) {
        if (b) { this.labels.unobserve(b); b.remove(); }
        b = el(`<div class="fl nplate" data-k="${key}">${q ? `<span class="qmark">${q}</span>` : ''}${near ? `<b>${n.name}</b>` : ''}</div>`, this.layer);
        this.plates.set(n, b);
        this.labels.observe(b);
      }
      this.place(b, n.root.position.x, n.root.position.y + n.headY + (q ? 0.5 : 0.3), n.root.position.z);
    }
    for (const [k, b] of this.plates) if (!ns.has(k)) {
      this.labels.unobserve(b); b.remove(); this.plates.delete(k);
    }
    const L = g.combat.lock; if (L) this.place(this.lockEl, L.root.position.x, L.root.position.y + L.height * 0.62, L.root.position.z, 0, 0, false); else this.lockEl.style.display = 'none';
    const m = g.marker(); if (m && !g.dialogueOpen && !(this.foe && g.combat.inCombat > 0)) { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d > 7) { this.place(this.way, m.x, m.y + 3, m.z); this.set('wy', Math.round(d), () => (this.way.textContent = Math.round(d) + ' m')); } else this.way.style.display = 'none'; } else this.way.style.display = 'none';
    this.miniT -= dt; if (this.miniT <= 0) { this.miniT = 0.05; this.minimap(m); }
  }
  private foeBar(e: Enemy) {
    let b = this.bars.get(e); if (!b) { const root = el(`<div class="fl ebar"><span>${esc(e.def.name)}</span><div class="bar fhp"><u></u><i></i></div><div class="fpost"><i></i></div></div>`, this.layer); b = { root, hp: new Meter($(root, '.fhp i')), ghost: new Meter($(root, '.fhp u')), post: new Meter($(root, '.fpost i')), broken: false }; this.bars.set(e, b); }
    this.place(b.root, e.root.position.x, e.root.position.y + e.height + 0.45, e.root.position.z); b.hp.set(e.hp / e.maxHp); b.ghost.set(e.ghostHp); b.post.set(e.broken ? 1 : e.posture / e.def.posture); if (b.broken !== e.broken) { b.broken = e.broken; b.root.classList.toggle('broken', e.broken); }
  }
  /** A large sign over whatever is about to land a blow that guarding alone will not answer. */
  private warning(e: Enemy) {
    const t = e.tell; if (!t || !BLOW[t.blow].mark) return; let w = this.warnings.get(e); if (w && (w.blow !== t.blow || t.k < w.last - 0.05)) { w.root.remove(); w = undefined; }
    if (!w) { const B = BLOW[t.blow], root = el(`<div class="fl tell ${t.blow}"><b>${warningMark(B.mark, B.name)}</b><div><i></i></div><span></span></div>`, this.layer); w = { root, k: new Meter($(root, 'i')), blow: t.blow, last: 0, seen: false }; this.warnings.set(e, w); }
    w.last = t.k; w.k.set(t.k); const v = this.project(e.root.position.x, e.root.position.y + e.height + 0.45, e.root.position.z), ok = v.z < 1; w.root.style.display = ok ? '' : 'none'; if (!ok) return;
    // Kept on screen even when a tall enemy stands too close for its head to be in view.
    const x = Math.max(150, Math.min(this.w - 360, ((v.x + 1) / 2) * this.w)), y = Math.max(this.foe ? 270 : 150, Math.min(this.h - 240, ((1 - v.y) / 2) * this.h - 20)); w.root.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    if (!w.seen) { w.seen = true; if (this.lesson('tell_' + t.blow, LESSONS)) $(w.root, 'span').textContent = `${BLOW[t.blow].name}: ${BLOW[t.blow].answer}`; }
  }
  private minimap(m: { x: number; z: number } | null) {
    const c = this.mini, g = this.g, p = g.player, R = 176, sc = g.world.zone === 'vale' ? 2.1 : 4.5; c.save(); c.clearRect(0, 0, 352, 352); c.beginPath(); c.arc(R, R, R, 0, 7); c.clip(); c.fillStyle = '#1b1722'; c.fillRect(0, 0, 352, 352); c.translate(R, R); c.rotate(g.camera.yaw - Math.PI); c.scale(sc, sc); c.translate(-p.x, -p.z);
    if (g.world.zone === 'vale') { c.imageSmoothingEnabled = true; c.drawImage(g.mapImage, -HALF, -HALF, HALF * 2, HALF * 2); } else g.world.here?.plan(c);
    const dot = (x: number, z: number, col: string, s: number) => { c.fillStyle = '#0009'; c.beginPath(); c.arc(x, z, (s + 1.4) / sc, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, z, s / sc, 0, 7); c.fill(); }; for (const t of g.world.things) if (t.kind === 'bell') dot(t.x, t.z, g.save.world.bells.includes(t.id) ? '#ffcf73' : '#8a7c66', 6); for (const n of g.npcs) if (!n.hidden && n.zone === g.world.zone) { const q = g.questMark(n.id); dot(n.x, n.z, q ? '#ffd76a' : '#9fe0b0', q ? 7 : 4.5); } for (const e of g.enemies) if (!e.dead && e.active && e.hostile && !e.asleep && e.distTo(p) < 45) dot(e.x, e.z, e.engaged ? '#ff5b45' : '#d58d6a', 5);
    if (m) { let dx = m.x - p.x, dz = m.z - p.z; const d = Math.hypot(dx, dz), mx = 158 / sc; if (d > mx) { dx *= mx / d; dz *= mx / d; } c.save(); c.translate(p.x + dx, p.z + dz); c.rotate(Math.PI / 4); c.fillStyle = '#14121d'; c.fillRect(-10 / sc, -10 / sc, 20 / sc, 20 / sc); c.fillStyle = '#ffc861'; c.fillRect(-7 / sc, -7 / sc, 14 / sc, 14 / sc); c.restore(); } c.restore();
    c.save(); c.translate(R, R); c.rotate(g.camera.yaw - p.yaw); c.fillStyle = '#fff6df'; c.strokeStyle = '#14121d'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath(); c.fill(); c.stroke(); c.restore(); const a = g.camera.yaw - Math.PI; c.fillStyle = '#ffe2ab'; c.font = '600 30px "Alegreya Sans SC"'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 5; c.strokeStyle = '#14121d'; const nx = R + Math.sin(a) * 154, ny = R - Math.cos(a) * 154; c.strokeText('N', nx, ny); c.fillText('N', nx, ny);
  }
}
