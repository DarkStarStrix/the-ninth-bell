/**
 * How a scene is staged. A scene is a dialogue (src/data/dialogue.ts) whose nodes may say who speaks, who stands where, what the
 * camera looks at, what is heard and how long to wait. When it opens is written in src/data/scenes.ts.
 */
import type { DView } from './dialogue';
/**
 * A place by name: `player`, `bell` (the nearest one outdoors), `entry` or `boss` of the dungeon the player is in, or the id of a
 * person, a foe, a thing in the world or a location. Or plain [x, z]. Or an offset from any of those.
 */
export type Place = string | [number, number] | { of: string; x?: number; z?: number };
export interface Shot { /** What it looks at. */ on: Place; /** How far away. */ r?: number; /** Metres up from the subject's eyes. */ up?: number; /** Radians round the subject, away from the player's side. */ turn?: number }
export interface Mark { at: Place; /** Facing in radians, or a place to face. The player unless given. */ yaw?: number | Place; /** An idle clip to hold. */ pose?: string }
export interface Beat {
  shot?: Shot;
  /** People who stand somewhere for this scene. Everyone goes back to their own day when it closes. */ cast?: Record<string, Mark>;
  /** Seconds of silence before the line. */ pause?: number;
  /** A sound by the name AudioEngine.play knows, and where it comes from. */ sound?: string; from?: Place;
  /** 0 to 1. */ shake?: number;
  /** Motes of light at a place. */ glow?: { at: Place; color: number; n?: number };
}
export interface SceneDef {
  id: string; /** The dialogue it plays. */ talk: string; /** Words over the box, when the speaker is not in the cast list. */ name?: string; title?: string; pitch?: number;
  /** When the story is ready for it. */ when: (v: DView) => boolean;
  /** Where the player must be. */ zone?: string; near?: { at: Place; r: number };
  /** Seconds of peace before it opens. */ wait?: number;
  /** Flags raised just before it opens. They must make `when` false, so that a scene left early never comes back. */ sets: Record<string, number>;
  /** How it opens, before the first node has its say. */ open?: Beat;
  /** May play after an ending. */ after?: boolean;
}
