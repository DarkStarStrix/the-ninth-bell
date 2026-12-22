import { DIALOGUE, viewOf, type Choice, type DNode } from '../data/dialogue';
import type { SaveData } from '../core/GameState';
/** Walks a dialogue graph. Effects are handed to the host, which owns the game state. */
export class DialogueRunner {
  node!: DNode; private line = 0; private said: string | string[] = ''; over = false;
  constructor(readonly id: string, private s: () => SaveData, private effect: (e: string) => void) { const st = DIALOGUE[id].start.find(x => !x.if || x.if(viewOf(this.s())))!; this.go(st.to); }
  private go(id: string) { this.node = DIALOGUE[this.id].nodes[id]; if (!this.node) throw new Error(`Missing node ${this.id}/${id}`); this.line = 0; this.node.do?.forEach(e => this.effect(e)); const t = this.node.text; this.said = typeof t === 'function' ? t(viewOf(this.s())) : t; }
  get text() { const t = this.said; return Array.isArray(t) ? t[this.line] : t; }
  get lastLine() { return !Array.isArray(this.said) || this.line >= this.said.length - 1; }
  get choices(): Choice[] { return this.lastLine ? (this.node.choices ?? []).filter(c => !c.if || c.if(viewOf(this.s()))) : []; }
  /** Advance past a line that offers no choices. */
  next() { if (!this.lastLine) this.line++; else if (this.node.to) this.go(this.node.to); else if (!this.choices.length) this.over = true; }
  choose(i: number) { const c = this.choices[i]; if (!c) return; if (c.to) { c.do?.forEach(e => this.effect(e)); this.go(c.to); } else { this.over = true; c.do?.forEach(e => this.effect(e)); } }
}
