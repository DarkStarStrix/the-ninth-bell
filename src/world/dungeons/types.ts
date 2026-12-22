import type * as THREE from 'three';
import type { Builder } from '../Builder';
import type { Physics } from '../../physics/Physics';
import type { NavGrid } from '../../ai/NavGrid';
import type { Game } from '../../core/Game';
import type { AssetManager } from '../../core/AssetManager';

export type DungeonId = 'undercroft' | 'mine' | 'rootvault' | 'choir' | 'foundry' | 'gale' | 'storm' | 'belfry';
export type Zone = 'vale' | DungeonId;
export type Flags = Record<string, number>;
export interface Spawn { type: string; x: number; z: number; group: string; unique?: string; asleep?: boolean; /** Only while this flag is set, or only while it is not. */ flag?: string; notFlag?: string; /** How far it wanders from its post. */ r?: number; yaw?: number }
/** What a dungeon is before anyone goes in. Cheap: nothing here is built. */
export interface DungeonDef {
  id: DungeonId; name: string; sub: string;
  /** Words on the way in. */ enter: string;
  /** World x of the local origin. Each zone has 400 m to itself and may use 180 m either side of it. */ ox: number;
  /** Closed air underground. Null leaves the open sky, the sun and the weather as they are outside. */ air: { fog: number; density: number; amb: number; ambI: number } | null;
  /** The zone stands in the Vale itself, high above the ground, and the Vale stays in view. Then `ox` and every other coordinate are the Vale's own, and `floor` is used inside `area`. */ vista?: boolean;
  /** 0 to 1: how much of the Hush hangs here. */ blight: number;
  mood: 'hush' | 'night' | 'explore'; step: 'dirt' | 'stone' | 'wood' | 'grass';
  /** The bell inside, if it has one. */ bell?: string;
  /** The zone its way in is found in. The Vale unless given. The door there is a portal called `to_<id>`. */ from?: Zone;
  /** Walls that bulge past their colliders need a wider berth from the camera. */ bulge?: boolean;
  /** Written as a generator, it is spread over frames while the player walks up to the door: yield every few milliseconds of work. A plain function is run in one go, behind the fade. */
  build(p: Parts): Built | Generator<void, Built>;
}
export interface Parts { def: DungeonDef; b: Builder; phys: Physics; assets: AssetManager }
/** Optional behaviour. Every part of it runs only while the player is inside, apart from `restore`. */
export interface Logic {
  /** Puts moving parts into their saved state at once. Runs on building and whenever flags are applied. */ restore?(flags: Flags): void;
  /** Picture only, once a frame. */ tick?(dt: number, t: number, flags: Flags): void;
  /** Rules, once a simulated step. */ update?(dt: number, g: Game): void;
  /** The player has just arrived, by the door, by a bell or from a save, or has rested. Foes are in place. */ enter?(g: Game): void;
  /** A sky of its own while the player is here: the hour it shows. The clock of the world runs on. */ sky?(): { hours: number } | null;
}
/** What a builder supplies. Everything is in world coordinates. */
export interface Built {
  def: DungeonDef; id: DungeonId; ox: number; oz: number; b: Builder;
  /** x, z and yaw on arrival. */ entry: [number, number, number]; spawns: Spawn[]; boss: [number, number];
  parts: Record<string, THREE.Object3D>; cols: Record<string, ReturnType<Physics['box']> | null>;
  /** The navigation grid, one metre a cell: x, z, width, depth. */ area: [number, number, number, number];
  /** Not floor: rock, or a drop. Colliders are found by themselves. */ solid(x: number, z: number): boolean;
  /** Height of the ground, 0 without it; the underside of the roof, for the camera; the water's surface. */
  floor?(x: number, z: number): number; roof?(x: number, z: number): number; water?(x: number, z: number): number;
  /** Paints the floor plan on the minimap, in world metres. */ plan(c: CanvasRenderingContext2D): void;
  logic?: Logic;
}
/** A dungeon that has been built. */
export interface Interior extends Built { group: THREE.Group; nav: NavGrid }
