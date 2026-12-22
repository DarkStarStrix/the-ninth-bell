export type DragonBeat = 'pass' | 'wake' | 'inhale' | 'roar' | 'breath' | 'breathEnd' | 'claw' | 'bite' | 'slam' | 'step' | 'charge' | 'open' | 'hurt' | 'reel' | 'barEnd' | 'barStart' | 'gold' | 'hush' | 'great' | 'answered' | 'calm' | 'bow';
/** Typed pub/sub used to keep gameplay, audio, quests and UI decoupled. */
export interface GameEvents {
  kill: { id: string; unique?: string };
  collect: { id: string; qty: number };
  reach: { id: string };
  talk: { id: string };
  flag: { id: string };
  toast: { text: string; kind?: 'info' | 'quest' | 'loot' | 'warn' | 'level' | 'react'; icon?: string; rarity?: string };
  banner: { title: string; sub?: string };
  questStarted: { id: string }; questStage: { id: string }; questDone: { id: string };
  levelUp: { level: number };
  playerChanged: object; inventoryChanged: object; equipChanged: object;
  /** Moments of the last fight. `len` is how long what is starting will take, in seconds. */ dragon: { beat: DragonBeat; bar: number; x: number; y: number; z: number; len?: number };
  playerDied: object; combat: { active: boolean; boss: boolean };
}
type Handler<T> = (e: T) => void;
export class EventBus {
  private map = new Map<string, Set<Handler<never>>>();
  on<K extends keyof GameEvents>(k: K, h: Handler<GameEvents[K]>) { if (!this.map.has(k)) this.map.set(k, new Set()); this.map.get(k)!.add(h as Handler<never>); return () => this.map.get(k)!.delete(h as Handler<never>); }
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) { this.map.get(k)?.forEach(h => (h as Handler<GameEvents[K]>)(e)); }
}
