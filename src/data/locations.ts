/** Handcrafted layout of the Vale. +x east, +z south. World spans -320..320. */
export interface Loc { id: string; name: string; x: number; z: number; r: number; sub?: string; bell?: boolean; hidden?: boolean; icon?: string }
export const HALF = 320;
export const WATER_Y = 0;
export const LOCATIONS: Loc[] = [
  { id: 'overlook', name: "Ringer's Rest", sub: 'Where the first bell hung', x: -62, z: 205, r: 16, bell: true, icon: 'ringing-bell' },
  { id: 'village', name: 'Wrenhollow', sub: 'Forty hearths, one green', x: 0, z: 108, r: 44, bell: true, icon: 'village' },
  { id: 'fold', name: 'The Sheepfold', x: 62, z: 92, r: 14, icon: 'sheep' },
  { id: 'graveyard', name: 'Quiet Acre', sub: 'Do not ring here', x: 58, z: 172, r: 22, icon: 'tombstone' },
  { id: 'camp', name: "Corin's Camp", x: 104, z: 52, r: 13, bell: true, icon: 'camping-tent' },
  { id: 'den', name: "The Matron's Stones", sub: 'Eleven winters', x: 168, z: 92, r: 20, icon: 'wolf-head' },
  { id: 'elderwood', name: 'Elderwood Ruins', sub: 'It was a temple before it was a tree', x: 208, z: 8, r: 28, bell: true, icon: 'ancient-columns' },
  { id: 'glade', name: 'Moonpetal Glade', sub: 'You were not meant to find this', x: 258, z: 84, r: 15, hidden: true, icon: 'lotus-flower' },
  { id: 'tower', name: 'The Old Watchtower', sub: 'No watch is kept', x: 58, z: -62, r: 13, icon: 'watchtower' },
  { id: 'stones', name: 'The Nine Listeners', sub: 'One is always turned away', x: -34, z: -46, r: 14, icon: 'menhir' },
  { id: 'mine', name: 'Deepdelve Mine', sub: 'Closed by order of the Regent', x: 168, z: -118, r: 18, bell: true, icon: 'mine-wagon' },
  { id: 'orefield', name: 'The Red Shelf', x: 108, z: -100, r: 16, icon: 'ore' },
  { id: 'ferry', name: "Ansgar's Landing", x: -76, z: 72, r: 13, bell: true, icon: 'fishing-boat' },
  { id: 'chapel', name: 'The Drowned Chapel', sub: 'Knee-deep in prayer', x: -140, z: 6, r: 18, icon: 'church' },
  { id: 'marl', name: "Red Marl's Stockade", sub: 'Farmers, once', x: -232, z: -20, r: 26, icon: 'bandit' },
  { id: 'crossing', name: 'Reed Crossing', x: -143, z: 112, r: 12, bell: true, icon: 'stone-bridge' },
  { id: 'falls', name: 'Weeping Stair', sub: 'The river, letting go', x: -103, z: -92, r: 16, icon: 'waterfall' },
  { id: 'hollow', name: 'Behind the Water', sub: 'Someone hid here', x: -118, z: -95, r: 5, hidden: true, icon: 'cave-entrance' },
  { id: 'gate', name: 'The Causeway', sub: 'It was built to be crossed slowly', x: 14, z: -132, r: 16, bell: true, icon: 'stone-bridge' },
  { id: 'castle', name: 'Carrow Keep', sub: 'The bell above has not moved in sixty years', x: 14, z: -232, r: 46, icon: 'castle' },
];
export const LOC: Record<string, Loc> = Object.fromEntries(LOCATIONS.map(l => [l.id, l]));
export const BELL_NAMES: Record<string, string> = { b_overlook: "Ringer's Rest", b_village: 'Wrenhollow Green', b_camp: "Corin's Camp", b_elderwood: 'Elderwood', b_mine: 'Deepdelve', b_ferry: "Ansgar's Landing", b_crossing: 'Reed Crossing', b_gate: 'The Causeway', b_undercroft: 'Undercroft', b_rootvault: 'The Rootvault', b_choir: 'The Drowned Choir', b_foundry: 'The Bell Foundry', b_gale: 'The High Boughs', b_storm: 'The Fulminary', b_belfry: 'The Belfry' };
/** Bell shrine placements (offset from location centre). */
export const BELLS: { id: string; x: number; z: number }[] = [
  { id: 'b_overlook', x: -58, z: 201 }, { id: 'b_village', x: 0, z: 106 }, { id: 'b_camp', x: 97, z: 58 }, { id: 'b_elderwood', x: 186, z: 24 },
  { id: 'b_mine', x: 158, z: -106 }, { id: 'b_ferry', x: -68, z: 80 }, { id: 'b_crossing', x: -130, z: 118 }, { id: 'b_gate', x: 20, z: -130 },
];
/** Road network. Optional third value pins the height of a control point. */
export const PATHS: { w: number; pts: [number, number, number?][] }[] = [
  { w: 3.2, pts: [[-62, 203, 31], [-50, 196, 30.5], [-36, 186, 26], [-34, 170, 20], [-22, 158, 15], [-8, 146, 11], [0, 128, 8.6], [0, 108, 8.5]] },
  { w: 3.6, pts: [[0, 108, 8.5], [8, 78, 9], [22, 46, 11], [28, 14, 13], [26, -18, 17], [34, -46, 22], [30, -78, 27], [18, -104, 33], [14, -128, 38], [14, -138, 40]] },
  { w: 2.8, pts: [[0, 108, 8.5], [30, 104, 8.8], [58, 94, 10], [82, 74, 12], [100, 58, 13], [130, 48, 14], [160, 30, 15], [186, 18, 15], [208, 8, 15]] },
  { w: 2.2, pts: [[130, 48, 14], [148, 70, 15], [166, 90, 17]] },
  { w: 2.6, pts: [[34, -46, 22], [62, -62, 25], [92, -84, 27], [118, -98, 29], [146, -104, 30], [166, -116, 31]] },
  { w: 2.8, pts: [[0, 108, 8.5], [-30, 106, 7.5], [-54, 90, 4.5], [-72, 78, 2.2]] },
  { w: 2.8, pts: [[-54, 90, 4.5], [-84, 104, 4], [-112, 112, 3.2], [-130, 112, 2.6], [-156, 112, 2.6], [-186, 92, 6], [-208, 58, 10], [-222, 22, 14], [-230, -4, 17], [-232, -20, 17]] },
  { w: 2.4, pts: [[18, 126, 8.6], [36, 146, 9.5], [52, 160, 10.5], [58, 172, 11]] },
  { w: 1.6, pts: [[28, 14, 13], [0, -18, 14.5], [-34, -44, 17], [-62, -66, 16], [-80, -84, 11], [-88, -92, 6]] },
  { w: 1.2, pts: [[222, 16, 15], [240, 40, 17], [252, 66, 18], [258, 82, 18]] },
];
/** Flattened pads: x, z, radius, height, blend width. */
export const PADS: [number, number, number, number, number][] = [
  [-62, 204, 9, 31, 12], [0, 108, 36, 8.5, 22], [62, 92, 11, 10, 10], [58, 172, 17, 11, 12], [104, 52, 9, 13, 10], [168, 92, 13, 17, 14], [208, 8, 23, 15, 16], [258, 84, 10, 18, 12],
  [58, -62, 8, 25, 12], [-34, -46, 11, 17, 10], [168, -118, 12, 31, 9], [108, -100, 11, 28.5, 10], [-74, 78, 6, 2, 8], [-140, 6, 12, 1.6, 11], [-232, -20, 21, 17, 12], [14, -134, 9, 40, 8], [14, -232, 41, 46, 9], [14, -192, 9, 44.5, 5], [-118, -95, 3, 1.4, 4],
];
/** Upper river: x, z, water level, half-width. Ends at the lip of the falls. */
export const RIVER: [number, number, number, number][] = [[262, -196, 30, 4], [200, -176, 25, 4.5], [140, -166, 21, 5], [80, -165, 19, 6], [14, -163, 18, 7], [-40, -150, 17, 6], [-76, -128, 16, 5.5], [-97, -110, 15.4, 5], [-101, -102, 15, 4.5]];
