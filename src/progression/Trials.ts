import type { PlayerState } from '../core/GameState';

export const RANKS = ['Bronze', 'Silver', 'Gold'];
export const trialRank = (p: PlayerState, id: string) => Math.min(3, (p.trials[id]?.rank ?? 0) + 1);

/** Once crowned, a dragon can still be challenged for a better time. */
export function winTrial(p: PlayerState, id: string, rank: number, seconds: number) {
  if (rank !== trialRank(p, id) || !(seconds > 0 && Number.isFinite(seconds))) return false;
  const record = p.trials[id] ??= { rank: 0, best: [0, 0, 0] };
  record.rank = rank;
  const previous = record.best[rank - 1];
  if (!previous || seconds < previous) record.best[rank - 1] = seconds;
  return true;
}
