import type { World } from '../world/World';
import type { Physics } from '../physics/Physics';
import type { AssetManager } from './AssetManager';
import type { EventBus } from './EventBus';
import type { SaveData } from './GameState';
import type { Derived } from '../progression/Stats';
import type { AudioEngine } from '../audio/AudioEngine';
import type { Combat } from '../combat/Combat';
import type { Player } from '../entities/Player';
import type { Enemy } from '../entities/Enemy';
import type { Affinity, Element } from '../data/dragon';
import type { SettingsData } from './Settings';
/** Services shared by gameplay systems. */
export interface Ctx { world: World; phys: Physics; assets: AssetManager; bus: EventBus; save: SaveData; stats: Derived; audio: AudioEngine; combat: Combat; player: Player; enemies: Enemy[]; settings: SettingsData; time: number; /** Among the straw men: nothing kills, and nothing is earned. */ readonly training: boolean; number: (x: number, y: number, z: number, text: string, cls: string, color?: number, big?: boolean) => void; /** Records an affinity in the bestiary; true when it was news. */ know: (id: string, el: Element, aff: Affinity) => boolean; shake: (k: number) => void; slow: (t: number) => void; refreshStats: () => void }
