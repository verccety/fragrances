import {
  Comparison,
  ComparisonHistory,
  PairStats,
  isClose,
  pairKey,
  recordPairs,
} from './fragrance.comparisons';
import {
  FAR_DISTANCE,
  NEAR_DISTANCE,
  RefinePair,
  Selection,
  SelectionStats,
  pickPair,
  prepareStats,
} from './fragrance.pair-selection';
import { PositionStep, locate } from './fragrance.position';
import { Rating, Ratings, fitRatings } from './fragrance.rating';
import { Random } from './random';

export { FAR_DISTANCE, NEAR_DISTANCE };
export type { RefinePair };

type Pending =
  | { kind: 'position'; target: string; opponent: string; start: number }
  | { kind: 'confirm'; target: string; opponent: string; beaten: string };

export interface RefineSession extends Selection {
  original: readonly string[];
  current: RefinePair | null;
  pending: Pending | null;
  moved: readonly string[];
}

export type RefineAnswer = 'upper' | 'lower' | 'same' | 'skip';

export function startRefine(
  order: readonly string[],
  history: Partial<ComparisonHistory> = {},
  random: Random = Math.random,
): RefineSession {
  const stats: SelectionStats = prepareStats(order, history);
  const session: RefineSession = {
    original: order,
    draft: order,
    current: null,
    pending: null,
    asked: [],
    votes: [],
    stats,
    ratings: fitRatings(order, [...stats.pairs.values()]),
    moved: [],
  };
  return withNextPair(session, random);
}

export function answerRefine(
  session: RefineSession,
  answer: RefineAnswer,
  random: Random = Math.random,
): RefineSession {
  const pair: RefinePair | null = session.current;
  if (!pair) {
    return session;
  }

  let next: RefineSession = {
    ...session,
    pending: null,
    asked: [...session.asked, pairKey(pair.upper, pair.lower)],
  };
  if (answer === 'skip') {
    return withNextPair(next, random);
  }

  const vote: Comparison = {
    upper: pair.upper,
    lower: pair.lower,
    winner: answer === 'same' ? null : pair[answer],
  };
  const votes: Comparison[] = [...session.votes, vote];
  const pairs: PairStats[] = recordPairs([...session.stats.pairs.values()], votes, 0);
  next = { ...next, votes, ratings: fitRatings(session.original, pairs) };

  const pending: Pending | null = session.pending;
  if (vote.winner !== null) {
    if (pending?.kind === 'position') {
      next = checkPosition(next, pending.target, pending.start);
    } else if (pending?.kind === 'confirm') {
      if (vote.winner === pending.target) {
        const beaten: number = next.draft.indexOf(pending.beaten);
        const opponent: number = next.draft.indexOf(pending.opponent);
        next = move(next, pending.target, Math.min(beaten, opponent));
      }
    } else if (answer === 'lower') {
      next = checkReversal(next, pair, session.ratings);
    }
  }
  return withNextPair(next, random);
}

export function refineMoves(session: RefineSession): { id: string; from: number; to: number }[] {
  return session.moved
    .map((id) => ({
      id,
      from: session.original.indexOf(id) + 1,
      to: session.draft.indexOf(id) + 1,
    }))
    .filter((move) => move.from !== move.to)
    .sort((a, b) => a.to - b.to);
}

function checkReversal(next: RefineSession, pair: RefinePair, before: Ratings): RefineSession {
  const { lower, upper }: RefinePair = pair;
  const { draft, asked }: RefineSession = next;
  const high: number = draft.indexOf(upper);
  const low: number = draft.indexOf(lower);
  const a: Rating = before.get(upper)!;
  const b: Rating = before.get(lower)!;
  const history: PairStats | undefined = next.stats.pairs.get(pairKey(upper, lower));
  const margin: number = history
    ? (history.firstWins - history.secondWins) * (history.first === upper ? 1 : -1)
    : 0;
  const favourite: boolean = !!history && !isClose(history) && margin >= 3;
  const confident: boolean =
    a.answers > 0 && b.answers > 0 && a.score - b.score > Math.hypot(a.deviation, b.deviation);

  if (low - high <= NEAR_DISTANCE && !favourite && !confident) {
    return move(next, lower, high);
  }

  const uncertain: boolean =
    Math.max(a.deviation, b.deviation) > 1.2 * Math.min(a.deviation, b.deviation);
  const displaced: boolean = Math.max(a.rank - high, low - b.rank) > FAR_DISTANCE;
  if (low - high > FAR_DISTANCE || (draft.length > 2 * NEAR_DISTANCE && (uncertain || displaced))) {
    const checkUpper: boolean = uncertain
      ? a.deviation > b.deviation
      : a.rank - high > low - b.rank;
    return checkPosition(next, checkUpper ? upper : lower, next.votes.length - 1);
  }

  const opponent: string | undefined = [high + 1, high - 1, high + 2, high - 2]
    .filter((index) => index >= 0 && index < low && low - index <= FAR_DISTANCE)
    .map((index) => draft[index])
    .find((id) => !asked.includes(pairKey(lower, id)));
  if (!opponent) {
    return next;
  }
  return { ...next, pending: { kind: 'confirm', target: lower, beaten: upper, opponent } };
}

function checkPosition(session: RefineSession, target: string, start: number): RefineSession {
  const step: PositionStep = locate(session, target, start);
  return 'index' in step
    ? move(session, target, step.index)
    : { ...session, pending: { kind: 'position', target, opponent: step.opponent, start } };
}

function withNextPair(session: RefineSession, random: Random): RefineSession {
  const { draft, pending }: RefineSession = session;
  if (!pending) {
    return { ...session, current: pickPair(session, random) };
  }
  const { target, opponent }: Pending = pending;
  const higher: boolean = draft.indexOf(target) < draft.indexOf(opponent);
  return {
    ...session,
    current: {
      upper: higher ? target : opponent,
      lower: higher ? opponent : target,
      upperOnLeft: random() < 0.5,
    },
  };
}

function move(session: RefineSession, target: string, index: number): RefineSession {
  if (session.draft[index] === target) {
    return session;
  }
  const draft: string[] = session.draft.filter((id) => id !== target);
  draft.splice(index, 0, target);
  return { ...session, draft, moved: [...new Set([...session.moved, target])] };
}
