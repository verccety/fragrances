import {
  Comparison,
  ComparisonHistory,
  PairStats,
  isClose,
  pairKey,
  totalAnswers,
} from './fragrance.comparisons';
import { Rating, Ratings, informationGain } from './fragrance.rating';
import { Random } from './random';

export const NEAR_DISTANCE: number = 5;
export const FAR_DISTANCE: number = 30;
const FAR_CHANCE: number = 0.25;
const RECENT_QUESTIONS: number = 2;

export interface SelectionStats {
  pairs: ReadonlyMap<string, PairStats>;
  lastCompared: ReadonlyMap<string, number>;
}

export interface Selection {
  stats: SelectionStats;
  ratings: Ratings;
  draft: readonly string[];
  asked: readonly string[];
  votes: readonly Comparison[];
}

interface Candidate {
  id: string;
  index: number;
  rating: Rating;
  recent: boolean;
}

export interface RefinePair {
  upper: string;
  lower: string;
  upperOnLeft: boolean;
}

export function prepareStats(
  order: readonly string[],
  history: Partial<ComparisonHistory>,
): SelectionStats {
  const known: Set<string> = new Set(order);
  const pairs: Map<string, PairStats> = new Map();
  const lastCompared: Map<string, number> = new Map(Object.entries(history.lastCompared ?? {}));
  for (const pair of history.pairs ?? []) {
    if (!known.has(pair.first) || !known.has(pair.second) || pair.first === pair.second) {
      continue;
    }
    pairs.set(pairKey(pair.first, pair.second), pair);
  }
  return { pairs, lastCompared };
}

export function pickPair(session: Selection, random: Random): RefinePair | null {
  const { draft, ratings, stats, votes }: Selection = session;
  const asked: Set<string> = new Set(session.asked);
  const recent: Set<string> = new Set(
    votes.slice(-RECENT_QUESTIONS).flatMap((vote) => [vote.upper, vote.lower]),
  );
  const cold: boolean = !stats.pairs.size && !votes.length;
  const roll: number = random();
  const preferFar: boolean = roll < FAR_CHANCE;
  const players: Candidate[] = draft.map((id, index) => ({
    id,
    index,
    rating: ratings.get(id)!,
    recent: recent.has(id),
  }));
  const missing: number = players.filter((player) => !player.rating.answers).length;
  const established: boolean = draft.length > 2 * NEAR_DISTANCE && missing < draft.length / 2;
  let best: number = -Infinity;
  let choice: { upper: string; lower: string } | null = null;
  let oldest: number = Infinity;

  for (const a of players) {
    const upper: string = a.id;
    const end: number = cold ? Math.min(draft.length, a.index + FAR_DISTANCE + 1) : draft.length;
    for (let j: number = a.index + 1; j < end; j++) {
      const b: Candidate = players[j];
      const lower: string = b.id;
      const key: string = pairKey(upper, lower);
      if (asked.has(key)) {
        continue;
      }

      let score: number;
      if (cold) {
        const last: number = Math.min(
          stats.lastCompared.get(upper) ?? 0,
          stats.lastCompared.get(lower) ?? 0,
        );
        if (last > oldest) {
          continue;
        }
        if (last < oldest) {
          oldest = last;
          best = -Infinity;
        }
        const far: boolean = j - a.index > NEAR_DISTANCE;
        score = Number(far === preferFar) + random();
      } else {
        score = priority(a, b, stats.pairs.get(key), draft.length, established, roll);
        score *= 1 + random() * 0.05;
      }

      if (score > best) {
        best = score;
        choice = { upper, lower };
      }
    }
  }
  return choice && { ...choice, upperOnLeft: random() < 0.5 };
}

function priority(
  upper: Candidate,
  lower: Candidate,
  pair: PairStats | undefined,
  size: number,
  established: boolean,
  roll: number,
): number {
  const a: Rating = upper.rating;
  const b: Rating = lower.rating;
  const recent: boolean = upper.recent || lower.recent;
  let score: number;
  if (established && (a.answers === 0) !== (b.answers === 0)) {
    // Первая проверка новичка делит уже знакомый список примерно пополам.
    const pivot: number = a.answers ? upper.index + 1 : lower.index;
    score = 1 - Math.abs(pivot / size - 0.5);
  } else {
    const spread: number = (a.rankSpread + b.rankSpread) / 2;
    const mismatch: number = Math.max(0, a.rank - upper.index, lower.index - b.rank) / size;
    const repeats: number = pair
      ? totalAnswers(pair) + 2 * Math.abs(pair.firstWins - pair.secondWins)
      : 0;
    const adjustedGain: number = informationGain(a, b) / Math.sqrt(1 + repeats);
    score = adjustedGain * (1 + spread + mismatch);

    // С каждым ответом уменьшаем и шанс внеочередной проверки спорной пары.
    if (
      !recent &&
      pair &&
      isClose(pair) &&
      lower.index - upper.index <= FAR_DISTANCE &&
      roll < adjustedGain
    ) {
      score += 1;
    }
  }
  return recent ? score * 0.1 : score;
}
