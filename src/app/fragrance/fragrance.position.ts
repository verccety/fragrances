import { pairKey } from './fragrance.comparisons';
import { Selection } from './fragrance.pair-selection';

export type PositionStep = { opponent: string } | { index: number };

const ERROR_RATE: number = 0.1;

// Индекс k означает вставку перед соперником k в списке без проверяемого аромата.
export function locate(session: Selection, target: string, start: number): PositionStep {
  const others: string[] = session.draft.filter((id) => id !== target);
  const positions: Map<string, number> = new Map(others.map((id, index) => [id, index]));
  const weights: number[] = Array<number>(session.draft.length).fill(1);
  const limit: number = Math.ceil(Math.log2(weights.length)) + 2;
  const answers: { pivot: number; won: boolean }[] = session.votes.slice(start).map((vote) => ({
    pivot: positions.get(vote.upper === target ? vote.lower : vote.upper)!,
    won: vote.winner === target,
  }));
  for (const { pivot, won } of answers) {
    for (let k: number = 0; k < weights.length; k++) {
      const expectedWin: boolean = k <= pivot;
      weights[k] *= expectedWin === won ? 1 - ERROR_RATE : ERROR_RATE;
    }
  }

  const total: number = weights.reduce((sum, weight) => sum + weight, 0);
  const asked: Set<string> = new Set(session.asked);
  let cumulative: number = 0;
  let median: number = 0;
  let split: number = 0;
  let opponent: string | null = null;
  for (const [index, id] of others.entries()) {
    cumulative += weights[index];
    if (cumulative < total / 2) {
      median = index + 1;
    }
    const balance: number = Math.min(cumulative, total - cumulative) / total;
    if (balance > split && !asked.has(pairKey(target, id))) {
      split = balance;
      opponent = id;
    }
  }

  if (opponent !== null && split > 0.05 && answers.length < limit) {
    return { opponent };
  }

  const current: number = session.draft.indexOf(target);
  const support: number = answers.filter(({ pivot, won }) =>
    median < current ? pivot < current && won : pivot >= current && !won,
  ).length;
  return { index: support >= 2 ? median : current };
}
