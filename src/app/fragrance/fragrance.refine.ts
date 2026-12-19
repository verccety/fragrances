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
import { PositionStep, locate, resumeTarget } from './fragrance.position';
import { Rating, Ratings, fitRatings, winProbability } from './fragrance.rating';
import { Random } from './random';

export { FAR_DISTANCE, NEAR_DISTANCE };
export type { RefinePair };

const MIN_WIN_PROBABILITY: number = 0.7;
const UNCERTAINTY_RATIO: number = 1.2;
const MIN_WIN_MARGIN: number = 3;

interface Confirmation {
  kind: 'confirm';
  target: string;
  opponent: string;
  anchor: string;
}

type Pending =
  | { kind: 'position'; target: string; opponent: string; steps: number }
  | { kind: 'verify'; target: string; opponent: string; upperOnLeft: boolean }
  | Confirmation;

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
  followUp?: Pending | null,
): RefineSession {
  const stats: SelectionStats = prepareStats(order, history);
  const session: RefineSession = {
    original: order,
    draft: order,
    current: null,
    pending: followUp ?? null,
    asked: [],
    votes: [],
    stats,
    ratings: fitRatings(order, [...stats.pairs.values()]),
    moved: [],
  };
  const target: string | null = followUp === undefined ? resumeTarget(session) : null;
  return withNextPair(target ? checkPosition(session, target, 0, false) : session, random);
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

  const pending: Pending | null = session.pending;
  const verifying: boolean = pending?.kind === 'verify';
  const revising: boolean = verifying && session.votes.length > 0;
  let next: RefineSession = {
    ...session,
    pending: null,
    asked: revising ? session.asked : [...session.asked, pairKey(pair.upper, pair.lower)],
  };
  if (verifying && answer === 'lower') {
    return withNextPair(move(next, pair.lower, next.draft.indexOf(pair.upper)), random);
  }

  // При перепроверке соседей заменяем пробный голос, а при пропуске снимаем его.
  let votes: readonly Comparison[] = revising ? session.votes.slice(0, -1) : session.votes;
  if (answer !== 'skip') {
    const vote: Comparison = {
      upper: pair.upper,
      lower: pair.lower,
      winner: answer === 'same' ? null : pair[answer],
    };
    votes = [...votes, vote];
  }
  if (votes !== session.votes) {
    const pairs: PairStats[] = recordPairs([...session.stats.pairs.values()], votes, 0);
    next = { ...next, votes, ratings: fitRatings(session.original, pairs) };
  }

  if (pending?.kind === 'position') {
    next = checkPosition(next, pending.target, pending.steps + Number(answer !== 'skip'), true);
  } else if (pending?.kind === 'confirm') {
    next = answerConfirmation(next, pending, answer);
  } else if (answer === 'lower') {
    next = checkReversal(next, pair, session.ratings);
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
  const { draft }: RefineSession = next;
  const high: number = draft.indexOf(upper);
  const low: number = draft.indexOf(lower);
  const a: Rating = before.get(upper)!;
  const b: Rating = before.get(lower)!;
  const history: PairStats | undefined = next.stats.pairs.get(pairKey(upper, lower));
  const margin: number = history
    ? (history.firstWins - history.secondWins) * (history.first === upper ? 1 : -1)
    : 0;
  const favourite: boolean = !!history && !isClose(history) && margin >= MIN_WIN_MARGIN;
  const confident: boolean =
    a.answers > 0 && b.answers > 0 && a.score - b.score > Math.hypot(a.deviation, b.deviation);

  const distance: number = low - high;
  const near: boolean = distance <= NEAR_DISTANCE;
  const uncertain: boolean =
    Math.max(a.deviation, b.deviation) > UNCERTAINTY_RATIO * Math.min(a.deviation, b.deviation);
  const down: number = a.rank - high;
  const up: number = low - b.rank;
  const displaced: boolean = Math.max(down, up) > NEAR_DISTANCE;
  if (distance === 1 && (favourite || confident)) {
    return {
      ...next,
      pending: { kind: 'verify', target: lower, opponent: upper, upperOnLeft: !pair.upperOnLeft },
    };
  }
  const investigate: boolean = near ? !history && displaced : uncertain || displaced;
  if (distance > FAR_DISTANCE || (draft.length > 2 * NEAR_DISTANCE && investigate)) {
    const checkUpper: boolean = displaced ? down > up : a.deviation > b.deviation;
    return checkPosition(next, checkUpper ? upper : lower, 1, true);
  }
  if (near && !favourite && !confident) {
    const probability: number = winProbability(next.ratings.get(lower)!, next.ratings.get(upper)!);
    return probability >= MIN_WIN_PROBABILITY ? move(next, lower, high) : next;
  }

  return confirm(next, lower, upper);
}

function answerConfirmation(
  session: RefineSession,
  pending: Confirmation,
  answer: RefineAnswer,
): RefineSession {
  const { target, anchor, opponent }: Confirmation = pending;
  if (answer === 'skip') {
    return confirm(session, target, anchor);
  }
  if (answer === 'same') {
    return checkPosition(session, target, 2, false);
  }

  const from: number = session.draft.indexOf(target);
  const to: number = session.draft.indexOf(anchor);
  if (answer === 'lower') {
    const pivot: number = session.draft.indexOf(opponent);
    return move(session, target, from > to ? Math.min(to, pivot) : Math.max(to, pivot));
  }
  // Победитель не подтвердил скачок вверх. Проверяем, не завышен ли проигравший.
  return from - to > NEAR_DISTANCE ? confirm(session, anchor, target) : session;
}

function confirm(session: RefineSession, target: string, anchor: string): RefineSession {
  const { draft, asked }: RefineSession = session;
  const from: number = draft.indexOf(target);
  const to: number = draft.indexOf(anchor);
  const direction: number = Math.sign(from - to);
  const opponent: string | undefined = [1, -1, 2, -2]
    .map((offset) => to + direction * offset)
    .filter(
      (index) =>
        index >= 0 &&
        index < draft.length &&
        (from - index) * direction > 0 &&
        Math.abs(from - index) <= FAR_DISTANCE,
    )
    .map((index) => draft[index])
    .find((id) => !asked.includes(pairKey(target, id)));
  return opponent
    ? { ...session, pending: { kind: 'confirm', target, anchor, opponent } }
    : session;
}

function checkPosition(
  session: RefineSession,
  target: string,
  steps: number,
  canMove: boolean,
): RefineSession {
  const step: PositionStep = locate(session, target, steps);
  if ('index' in step) {
    return canMove ? move(session, target, step.index) : session;
  }
  return { ...session, pending: { kind: 'position', target, opponent: step.opponent, steps } };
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
      upperOnLeft: pending.kind === 'verify' ? pending.upperOnLeft : random() < 0.5,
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
