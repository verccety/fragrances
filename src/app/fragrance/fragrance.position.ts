import { Comparison, PairStats, pairKey, recordPairs, totalAnswers } from './fragrance.comparisons';
import { NEAR_DISTANCE, Selection } from './fragrance.pair-selection';
import { Rating, fitRatings } from './fragrance.rating';

export type PositionStep = { opponent: string } | { index: number };

const ERROR_RATE: number = 0.1;
const LOG_ODDS: number = Math.log((1 - ERROR_RATE) / ERROR_RATE);
const MIN_SPLIT: number = 0.05;
const MIN_SUPPORT: number = 2;

interface Evidence {
  pivot: number;
  balance: number;
  ties: number;
}

// В v1 сохранились итоги пар и время сохранения сессии, но не порядок вопросов.
export function resumeTarget(session: Selection): string | null {
  const { draft, ratings, stats }: Selection = session;
  const positions: Map<string, number> = new Map(draft.map((id, i) => [id, i]));
  let latest: number = 0;
  const recent: Set<string> = new Set();
  for (const pair of stats.pairs.values()) {
    if (pair.lastCompared > latest) {
      latest = pair.lastCompared;
      recent.clear();
    }
    if (pair.lastCompared === latest) {
      recent.add(pair.first).add(pair.second);
    }
  }

  let previous: string | null = null;
  let previousShift: number = NEAR_DISTANCE;
  let best: number = NEAR_DISTANCE;
  let target: string | null = null;
  for (const pair of stats.pairs.values()) {
    if (pair.firstWins === pair.secondWins) {
      continue;
    }
    const firstWon: boolean = pair.firstWins > pair.secondWins;
    const winner: string = firstWon ? pair.first : pair.second;
    const loser: string = firstWon ? pair.second : pair.first;
    const low: number = positions.get(winner)!;
    const high: number = positions.get(loser)!;
    if (low - high <= NEAR_DISTANCE) {
      continue;
    }

    const up: number = low - ratings.get(winner)!.rank;
    const down: number = ratings.get(loser)!.rank - high;
    const id: string = up >= down ? winner : loser;
    const shift: number = Math.max(up, down);
    if (pair.lastCompared === latest && shift > best) {
      target = id;
      best = shift;
    } else if (pair.lastCompared < latest && recent.has(id) && shift > previousShift) {
      previous = id;
      previousShift = shift;
    }
  }
  if (target || !previous) {
    return target;
  }

  // Старый результат учитываем, только если последняя сессия ответила на ожидаемый вопрос поиска.
  const prior: Map<string, PairStats> = new Map(
    [...stats.pairs].filter(([, pair]) => pair.lastCompared < latest),
  );
  const before: Selection = {
    ...session,
    stats: { ...stats, pairs: prior },
    ratings: fitRatings(draft, [...prior.values()]),
  };
  const expected: PositionStep = locate(before, previous, 0);
  return 'opponent' in expected &&
    stats.pairs.get(pairKey(previous, expected.opponent))?.lastCompared === latest
    ? previous
    : null;
}

function evidenceFor(session: Selection, target: string, others: string[]): Map<string, Evidence> {
  const history: PairStats[] = [...session.stats.pairs.values()].filter(
    (pair) => pair.first === target || pair.second === target,
  );
  const votes: Comparison[] = session.votes.filter(
    (vote) => vote.upper === target || vote.lower === target,
  );
  const positions: Map<string, number> = new Map(others.map((id, i) => [id, i]));
  const evidence: Map<string, Evidence> = new Map();
  for (const pair of recordPairs(history, votes, 0)) {
    const first: boolean = pair.first === target;
    const id: string = first ? pair.second : pair.first;
    const count: number = totalAnswers(pair);
    evidence.set(id, {
      pivot: positions.get(id)!,
      balance: ((pair.firstWins - pair.secondWins) * (first ? 1 : -1)) / count,
      ties: pair.ties / count,
    });
  }
  return evidence;
}

// k — место вставки в списке без проверяемого аромата. Модель мягко выделяет область поиска.
function weightsFor(
  size: number,
  rating: Rating,
  evidence: ReadonlyMap<string, Evidence>,
): number[] {
  const width: number = Math.max(NEAR_DISTANCE, (size * rating.rankSpread) / 2);
  const logs: number[] = [];
  let peak: number = -Infinity;
  for (let k: number = 0; k < size; k++) {
    let log: number = Math.log1p(1 / (1 + ((k - rating.rank) / width) ** 2));
    for (const { pivot, balance, ties } of evidence.values()) {
      if (k <= pivot) {
        log += balance * LOG_ODDS;
      }
      if (ties > 0) {
        // У ничьей одинаковый вес у двух соседних мест по обе стороны соперника.
        const distance: number = Math.abs(k - pivot - 0.5) - 0.5;
        log -= ties * Math.min(LOG_ODDS, distance);
      }
    }
    logs.push(log);
    peak = Math.max(peak, log);
  }
  return logs.map((log) => Math.exp(log - peak));
}

export function locate(session: Selection, target: string, steps: number): PositionStep {
  const others: string[] = session.draft.filter((id) => id !== target);
  const evidence: Map<string, Evidence> = evidenceFor(session, target, others);
  const weights: number[] = weightsFor(
    session.draft.length,
    session.ratings.get(target)!,
    evidence,
  );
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
    if (balance > split && !evidence.has(id) && !asked.has(pairKey(target, id))) {
      split = balance;
      opponent = id;
    }
  }

  const before: number = evidence.get(others[median - 1])?.balance ?? 0;
  const after: number = evidence.get(others[median])?.balance ?? 0;
  const bracketed: boolean =
    (median === 0 || before < 0) &&
    (median === others.length || after > 0) &&
    weights[median] > total / 2;
  const limit: number = Math.ceil(Math.log2(weights.length)) + 2;
  if (!bracketed && opponent !== null && split > MIN_SPLIT && steps < limit) {
    return { opponent };
  }

  const current: number = session.draft.indexOf(target);
  const support: number = [...evidence.values()].filter(({ pivot, balance }) =>
    median < current ? pivot < current && balance > 0 : pivot >= current && balance < 0,
  ).length;
  return { index: support >= MIN_SUPPORT ? median : current };
}
