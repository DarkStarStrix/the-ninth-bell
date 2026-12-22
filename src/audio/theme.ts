/**
 * The tune the whole game grows from: D, A, F, C. One note for each voice of the Ninth Bell, and one for each of the four blades.
 * Stacked, they are a chord that leans forward and never lands. What completes it is its ninth, E. Until the bell is rung only
 * Kinryū may sound that note, so nothing else here uses it. Everything is on D, without E, so that any two sounds agree.
 */
export const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
/** Root, Stone, Water, Flame. */
export const THEME = [62, 69, 65, 72] as const;
export const NINTH = 76;
/** D F G A C, over three octaves. */
export const SCALE = [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93, 96];
/** The katana opens, the wakizashi builds, the ōdachi breaks and the tantō punishes: the order the game teaches is the order of the tune. */
export const BLADE_NOTE = { katana: 74, wakizashi: 81, odachi: 53, tanto: 84 } as const;
/** Deflects in a row climb. */
export const DEFLECT = [74, 77, 79, 81, 84, 86];
/** Arts linked to one another stack the chord. */
export const LINK = [[62], [62, 65], [62, 65, 69], [62, 65, 69, 72]];
/** The eight small bells in the order they ring at dawn: the tune, then the tune a fourth higher, and then nothing where the ninth would be. */
export const PEAL: [string, number][] = [['b_overlook', 62], ['b_village', 69], ['b_ferry', 65], ['b_crossing', 72], ['b_camp', 67], ['b_elderwood', 74], ['b_mine', 70], ['b_gate', 77]];
export const BELL_NOTE: Record<string, number> = { ...Object.fromEntries(PEAL), b_undercroft: 50, b_rootvault: 50, b_choir: 53, b_foundry: 48 };
/** A bell's own third is minor. On these notes it would quarrel with the rest of the music, so they are cast without one. */
export const plainBell = (m: number) => [5, 0, 10].includes(((m % 12) + 12) % 12);
/** The nearest note of the game to a frequency in hertz. */
export const nearest = (f: number) => { const m = 69 + 12 * Math.log2(f / 440); return [...SCALE, 58, 70, 82].reduce((b, n) => (Math.abs(n - m) < Math.abs(b - m) ? n : b), 62); };
