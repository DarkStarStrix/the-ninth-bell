import { ENEMIES } from './enemies';
import { NPCS, SPEAKERS } from './npcs';
/** Name, title and pitch of whoever speaks: a person, a voice, or a foe. */
export function speaker(id: string): { name: string; title: string; pitch: number } { const n = NPCS.find(x => x.id === id) ?? SPEAKERS[id], e = ENEMIES[id]; return n ?? (e ? { name: e.name, title: e.title ?? '', pitch: 0.45 } : SPEAKERS.ninth); }
export const isSpeaker = (id: string) => NPCS.some(n => n.id === id) || id in SPEAKERS || id in ENEMIES;
