import { Kit } from './dsp';
import { render, SETS, SOUNDS, type SetId } from './bank';
import './instruments';
import './nature';
/** Makes the sounds, one at a time, so that a request for one that is needed now can jump the queue. */
const queue: string[] = [], known = new Set<string>(), post = (m: unknown, t: Transferable[]) => (self as unknown as Worker).postMessage(m, t); let busy = false;
const next = () => { const name = queue.shift(); if (!name) { busy = false; return; } const takes = Array.from({ length: SOUNDS[name].n ?? 1 }, (_, i) => render(name, i, (sr, s) => new Kit(sr, s))); post({ name, sr: takes[0].sr, takes: takes.map(t => t.data) }, takes.map(t => t.data.buffer)); setTimeout(next, 0); };
onmessage = (e: MessageEvent<{ sets?: SetId[]; first?: string }>) => {
  const { sets, first } = e.data; if (sets) for (const s of SETS) if (sets.includes(s)) for (const n in SOUNDS) if (SOUNDS[n].set === s && !known.has(n)) { known.add(n); queue.push(n); }
  if (first && SOUNDS[first]) { const i = queue.indexOf(first); if (i > 0) { queue.splice(i, 1); queue.unshift(first); } else if (!known.has(first)) { known.add(first); queue.unshift(first); } } if (!busy && queue.length) { busy = true; next(); }
};
