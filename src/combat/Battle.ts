/** Running tally of one fight, from first blood to quiet, for the results shown afterwards. */
export interface BattleTally { time: number; kills: number; xp: number; gold: number; deflects: number; counters: number; staggers: number; executions: number; weaknesses: number; taken: number; maxHp: number }
export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';
export const emptyTally = (maxHp: number): BattleTally => ({ time: 0, kills: 0, xp: 0, gold: 0, deflects: 0, counters: 0, staggers: 0, executions: 0, weaknesses: 0, taken: 0, maxHp });
/** Skill shown weighs more than speed; being hit costs most of all. */
export function battleRank(t: BattleTally): Rank {
  const s = 72 - (t.taken / Math.max(1, t.maxHp)) * 55 + Math.min(18, t.deflects * 5) + Math.min(14, t.counters * 7) + Math.min(14, t.staggers * 6) + Math.min(10, t.executions * 5) + Math.min(8, t.weaknesses) - Math.max(0, t.time - 20 - t.kills * 12) * 0.25;
  return s >= 100 ? 'S' : s >= 84 ? 'A' : s >= 64 ? 'B' : s >= 40 ? 'C' : 'D';
}
