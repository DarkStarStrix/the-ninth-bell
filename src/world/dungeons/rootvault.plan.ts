import type { Plan } from './Field';
/** The Rootvault's floor plan, in its own metres: south is +z. The rooms wind once round the Well and end on the far side of it, below the place they began. */
export const ROOTVAULT: Plan = {
  round: 1.6, blend: 1.1,
  floors: [
    { k: 'path', p: [[0, 68, 0], [1.5, 60, -0.4], [0, 47, -2]], w: 4.6, y: 0, h: 5, spring: 0.6 },
    { k: 'disc', x: 0, z: 40, r: 8.5, y: -2, h: 9 },
    { k: 'path', p: [[0, 33, -2], [0, 20, -3]], w: 4.4, y: -2, h: 4.4, spring: 0.7 },
    { k: 'arc', x: 0, z: 0, r: 18.6, w: 6.2, a0: -78, a1: 60, y: -3, h: 7, spring: 0.7 },
    { k: 'arc', x: 0, z: 0, r: 18.6, w: 5, a0: 58, a1: 120, y: -3, y1: -10, h: 6, spring: 0.7 },
    { k: 'path', p: [[-18, 6, -3], [-31, 10, -4.5]], w: 4.4, y: -3, h: 4.6, spring: 0.7 },
    { k: 'box', x: -42, z: 10, w: 26, d: 13, y: -4.5, h: 9.5, spring: 0.45 },
    { k: 'disc', x: -56, z: 10, r: 5.2, y: -4.2, h: 7 },
    { k: 'path', p: [[-49, 15, -4.5], [-49, 25, -5]], w: 3.6, y: -4.5, h: 4, spring: 0.7 },
    { k: 'disc', x: -49, z: 29, r: 5.6, y: -5, h: 6 },
    { k: 'path', p: [[-42, 5, -4.5], [-42, -12, -7]], w: 4.4, y: -4.5, h: 4.6, spring: 0.7 },
    { k: 'disc', x: -42, z: -20, r: 11, y: -7, h: 13 },
    { k: 'path', p: [[-49, -27, -7], [-57, -32, -6.7]], w: 3, y: -7, h: 3.6, spring: 0.7 },
    { k: 'disc', x: -59, z: -34, r: 3.4, y: -6.6, h: 5 },
    { k: 'path', p: [[-33, -26, -7], [-18, -36, -8], [0, -39, -8.4], [22, -46, -9]], w: 7, y: -7, h: 6.4, spring: 0.5 },
    { k: 'disc', x: 30, z: -42, r: 9.6, y: -9, h: 9 },
    { k: 'path', p: [[27, -35, -9], [15, -15, -10]], w: 4.6, y: -9, h: 4.8, spring: 0.7 },
    { k: 'arc', x: 0, z: 0, r: 18.6, w: 7, a0: 120, a1: 204, y: -10, h: 7, spring: 0.7 },
    { k: 'path', p: [[17, -10, -10], [37, -5, -12]], w: 6, y: -10, h: 5.4, spring: 0.7 },
    { k: 'disc', x: 49, z: -5, r: 15.5, y: -12, h: 17 },
    { k: 'path', p: [[57, 7, -12], [64, 14, -11]], w: 4, y: -12, h: 4.4, spring: 0.7 },
    { k: 'disc', x: 67, z: 19, r: 6.6, y: -11, h: 9 },
  ],
  pits: [{ k: 'disc', x: 0, z: 0, r: 17, y: -34, h: 52, spring: 0.8 }],
};
type At = readonly [number, number];
/** Chimes by note: 0 to 3, see NOTES. The `quiet` one is found, not shown. */
export const CHIMES: readonly { at: At; n: number; ry: number; quiet?: boolean }[] = [
  { at: [-3.6, 42.5], n: 0, ry: 0.5 }, { at: [-57.5, 10], n: 1, ry: Math.PI / 2 }, { at: [-59.6, -35], n: 3, ry: 0.8, quiet: true }, { at: [-37, -13.5], n: 2, ry: -0.6 },
  { at: [-22.5, -36], n: 0, ry: 1.2 }, { at: [-14.5, -34.6], n: 2, ry: 1.2 }, { at: [-5.5, -41], n: 1, ry: 1.2 }, { at: [3.5, -36.8], n: 2, ry: 1.2 }, { at: [10.5, -44.6], n: 0, ry: 1.2 },
  { at: [36.5, -47.5], n: 0, ry: -0.7 }, { at: [37, -36.5], n: 1, ry: 0.8 },
  { at: [38, -8.75], n: 0, ry: -1.9 }, { at: [51.3, 6.37], n: 1, ry: 0.2 }, { at: [57.65, -12.73], n: 2, ry: 2.3 },
];
/** Curtains of root: where, which way the passage runs in degrees, how wide, and what they want to hear. */
export const DOORS: readonly { id: string; at: At; ry: number; w: number; need: number[] }[] = [
  { id: 'rv_d1', at: [0, 27.5], ry: 0, w: 4.4, need: [0] }, { id: 'rv_d2', at: [-42, -1], ry: 0, w: 4.4, need: [1] }, { id: 'rv_cell', at: [-49, 20.5], ry: 0, w: 3.6, need: [3] }, { id: 'rv_d4', at: [16.5, -44.25], ry: 107.7, w: 7, need: [2] }, { id: 'rv_d5', at: [21, -25], ry: 149, w: 4.6, need: [0, 1] },
  { id: 'rv_stair', at: [17.25, 6.97], ry: 158, w: 5, need: [] }, { id: 'rv_heart', at: [60.4, 10.4], ry: 45, w: 4, need: [] },
];
export const CHESTS: readonly { id: string; at: At; ry: number; gold?: boolean }[] = [{ id: 'c_rv_bone', at: [-31.4, 14.6], ry: Math.PI }, { id: 'c_rv_cell', at: [-51.6, 32], ry: 2.5, gold: true }, { id: 'c_rv_spur', at: [-7, -17.6], ry: 1.9 }];
export const WORDS: readonly { id: string; at: At; ry: number }[] = [{ id: 'r_rv_ask', at: [3.6, 32.9], ry: -0.6 }, { id: 'r_rv_four', at: [-53, 25.6], ry: 0.8 }, { id: 'r_rv_coil', at: [-11.5, -15.6], ry: 0.6 }];
export const REWARD: At = [68, 20.4];
export const BELL: At = [-45.5, -21];
/** Who is down here. Sleepers wake when a chime rings beside them. */
export const FOES: readonly { type: string; at: At; group: string; yaw?: number; asleep?: boolean; unique?: string }[] = [
  { type: 'drowned', at: [-9, 17], group: 'gal' }, { type: 'briar', at: [-14.5, 11.5], group: 'gal', yaw: 1.2 },
  { type: 'skeleton', at: [-37, 11], group: 'nave', yaw: 1.57 }, { type: 'drowned', at: [-50, 6.8], group: 'apse', asleep: true }, { type: 'drowned', at: [-49, 12], group: 'apse', asleep: true },
  { type: 'briar', at: [-46, -27], group: 'gar', yaw: 0.4 }, { type: 'briar', at: [-36, -23], group: 'gar', yaw: -0.8 },
  { type: 'drowned', at: [-20, -33.5], group: 'l1', asleep: true }, { type: 'skeleton', at: [-3, -36.8], group: 'l2', asleep: true }, { type: 'drowned', at: [8, -40], group: 'l3', asleep: true }, { type: 'drowned', at: [12, -41], group: 'l3', asleep: true },
  { type: 'skeleton', at: [28, -46], group: 'two', yaw: -1 }, { type: 'briar', at: [33, -39], group: 'two', yaw: -1 }, { type: 'skeleton', at: [-4, -18.4], group: 'spur', yaw: 1.6 }, { type: 'warden', at: [53, -8], group: 'boss', unique: 'warden', yaw: -1.4 },
];
