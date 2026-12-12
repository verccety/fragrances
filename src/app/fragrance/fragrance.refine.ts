import {
  Comparison,
  ComparisonHistory,
  PairStats,
  isClose,
  pairKey,
  totalAnswers,
} from './fragrance.comparisons';
import { Random } from './random';

export const NEAR_DISTANCE: number = 5;
export const FAR_DISTANCE: number = 30;
const FAR_CHANCE: number = 0.25;
const REVIEW_CHANCE: number = 0.25;
const CONFIRM_SPREAD: number = 2;
const MIN_ANSWERS: number = 5;
const RECENT_QUESTIONS: number = 2;

interface SelectionStats {
  pairs: ReadonlyMap<string, PairStats>;
  counts: ReadonlyMap<string, number>;
  lastCompared: ReadonlyMap<string, number>;
  close: readonly PairStats[];
}

export interface RefinePair {
  /** Ranked higher in the draft when the pair was picked. */
  upper: string;
  lower: string;
  /** Card sides are randomised so the position does not hint at the current order. */
  upperOnLeft: boolean;
}

/** A lower fragrance beat one far above it; it gets a second opponent near there first. */
interface PendingUpset {
  winner: string;
  beaten: string;
  opponent: string;
}

export interface RefineSession {
  original: readonly string[];
  draft: readonly string[];
  /** The question being asked; `null` when there is nothing left to compare. */
  current: RefinePair | null;
  pending: PendingUpset | null;
  asked: readonly string[];
  votes: readonly Comparison[];
  stats: SelectionStats;
  /** Fragrances moved up by an answer, in the order they were first moved. */
  promoted: readonly string[];
}

export type RefineAnswer = 'upper' | 'lower' | 'same' | 'skip';

export function startRefine(
  order: readonly string[],
  history: Partial<ComparisonHistory> = {},
  random: Random = Math.random,
): RefineSession {
  const session: RefineSession = {
    original: order,
    draft: order,
    current: null,
    pending: null,
    asked: [],
    votes: [],
    stats: prepareStats(history),
    promoted: [],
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
    asked: [...session.asked, pairKey(pair.upper, pair.lower)],
  };
  if (answer === 'skip') {
    return withNextPair({ ...next, pending: null }, random);
  }

  const vote: Comparison = {
    upper: pair.upper,
    lower: pair.lower,
    winner: answer === 'same' ? null : pair[answer],
  };
  next = { ...next, votes: [...next.votes, vote] };

  const pending: PendingUpset | null = session.pending;
  if (pending && pair.lower === pending.winner && pair.upper === pending.opponent) {
    next = { ...next, pending: null };
    if (answer === 'lower') {
      next = promote(next, pending.winner, higherOf(next.draft, pending.beaten, pending.opponent));
    }
    return withNextPair(next, random);
  }

  if (answer === 'lower') {
    const distance: number = next.draft.indexOf(pair.lower) - next.draft.indexOf(pair.upper);
    const opponent: string | null =
      distance > NEAR_DISTANCE
        ? pickConfirmationOpponent(next, pair.lower, pair.upper, random)
        : null;
    next = opponent
      ? { ...next, pending: { winner: pair.lower, beaten: pair.upper, opponent } }
      : promote(next, pair.lower, pair.upper);
  }

  return withNextPair(next, random);
}

/** Moves in the draft compared with the original order, for promoted fragrances. */
export function refineMoves(session: RefineSession): { id: string; from: number; to: number }[] {
  return session.promoted
    .map((id) => ({
      id,
      from: session.original.indexOf(id) + 1,
      to: session.draft.indexOf(id) + 1,
    }))
    .filter((move) => move.from !== move.to)
    .sort((a, b) => a.to - b.to);
}

function prepareStats({
  pairs = [],
  lastCompared = {},
}: Partial<ComparisonHistory>): SelectionStats {
  const counts: Map<string, number> = new Map();
  const times: Map<string, number> = new Map(Object.entries(lastCompared));
  for (const pair of pairs) {
    for (const id of [pair.first, pair.second]) {
      counts.set(id, (counts.get(id) ?? 0) + totalAnswers(pair));
      times.set(id, Math.max(times.get(id) ?? 0, pair.lastCompared));
    }
  }
  return {
    pairs: new Map(pairs.map((pair) => [pairKey(pair.first, pair.second), pair])),
    counts,
    lastCompared: times,
    close: pairs.filter(isClose).sort((a, b) => a.lastCompared - b.lastCompared),
  };
}

function withNextPair(session: RefineSession, random: Random): RefineSession {
  const pending: PendingUpset | null = session.pending;
  const current: RefinePair | null = pending
    ? { upper: pending.opponent, lower: pending.winner, upperOnLeft: random() < 0.5 }
    : pickPair(session, random);
  return { ...session, current };
}

function pickPair(session: RefineSession, random: Random): RefinePair | null {
  const { draft, stats }: RefineSession = session;
  const asked: Set<string> = new Set(session.asked);
  const recent: Set<string> = new Set(
    session.votes.slice(-RECENT_QUESTIONS).flatMap((vote) => [vote.upper, vote.lower]),
  );

  function question(a: number, b: number): RefinePair {
    return {
      upper: draft[Math.min(a, b)],
      lower: draft[Math.max(a, b)],
      upperOnLeft: random() < 0.5,
    };
  }

  // Спорная пара может состоять из двух часто сравниваемых ароматов.
  if (stats.close.length && random() < REVIEW_CHANCE) {
    const positions: Map<string, number> = new Map(draft.map((id, index) => [id, index]));
    for (const { first, second } of stats.close) {
      if (recent.has(first) || recent.has(second) || asked.has(pairKey(first, second))) {
        continue;
      }
      const a: number | undefined = positions.get(first);
      const b: number | undefined = positions.get(second);
      if (a !== undefined && b !== undefined && Math.abs(a - b) <= FAR_DISTANCE) {
        return question(a, b);
      }
    }
  }

  const played: Map<string, number> = new Map();
  for (const { upper, lower } of session.votes) {
    for (const id of [upper, lower]) {
      played.set(id, (played.get(id) ?? 0) + 1);
    }
  }

  // Новичка можно спросить несколько раз за сессию, с перерывами между вопросами.
  const anchors: number[] = draft
    .map((id, index) => ({
      index,
      recent: Number(recent.has(id)),
      count: Math.min(MIN_ANSWERS, (stats.counts.get(id) ?? 0) + (played.get(id) ?? 0)),
      last: played.has(id) ? Number.MAX_SAFE_INTEGER : (stats.lastCompared.get(id) ?? 0),
      lottery: random(),
    }))
    .sort(
      (a, b) =>
        a.recent - b.recent || a.count - b.count || a.last - b.last || a.lottery - b.lottery,
    )
    .map(({ index }) => index);

  for (const anchor of anchors) {
    const opponent: number | null = pickOpponent(session, anchor, asked, recent, random);
    if (opponent !== null) {
      return question(anchor, opponent);
    }
  }
  return null;
}

function pickOpponent(
  { draft, stats }: RefineSession,
  anchor: number,
  asked: ReadonlySet<string>,
  recent: ReadonlySet<string>,
  random: Random,
): number | null {
  const preferFar: boolean = random() < FAR_CHANCE;
  const choices: { index: number; pair?: PairStats; far: boolean }[] = [];
  const first: number = Math.max(0, anchor - FAR_DISTANCE);
  const last: number = Math.min(draft.length - 1, anchor + FAR_DISTANCE);
  for (let index: number = first; index <= last; index++) {
    const key: string = pairKey(draft[anchor], draft[index]);
    if (index !== anchor && !asked.has(key)) {
      choices.push({
        index,
        pair: stats.pairs.get(key),
        far: Math.abs(index - anchor) > NEAR_DISTANCE,
      });
    }
  }

  return (
    choices
      .map(({ index, pair, far }) => ({
        index,
        otherBand: Number(far !== preferFar),
        priority: !pair ? 0 : isClose(pair) ? 1 : 2,
        recent: Number(recent.has(draft[index])),
        answers: pair ? totalAnswers(pair) : 0,
        last: pair?.lastCompared ?? 0,
        lottery: random(),
      }))
      .sort(
        (a, b) =>
          a.otherBand - b.otherBand ||
          a.priority - b.priority ||
          a.recent - b.recent ||
          a.answers - b.answers ||
          a.last - b.last ||
          a.lottery - b.lottery,
      )[0]?.index ?? null
  );
}

/** Another fragrance close to the beaten one, still ranked above the winner. */
function pickConfirmationOpponent(
  session: RefineSession,
  winner: string,
  beaten: string,
  random: Random,
): string | null {
  const { draft }: RefineSession = session;
  const asked: Set<string> = new Set(session.asked);
  const beatenIndex: number = draft.indexOf(beaten);
  const winnerIndex: number = draft.indexOf(winner);
  const choices: string[] = [];
  for (let i: number = beatenIndex - CONFIRM_SPREAD; i <= beatenIndex + CONFIRM_SPREAD; i++) {
    const id: string | undefined = draft[i];
    if (
      id !== undefined &&
      id !== beaten &&
      i < winnerIndex &&
      winnerIndex - i <= FAR_DISTANCE &&
      !asked.has(pairKey(winner, id))
    ) {
      choices.push(id);
    }
  }
  return choices.length > 0 ? choices[Math.floor(random() * choices.length)] : null;
}

/** Moves `winner` to directly above `above` in the draft. */
function promote(session: RefineSession, winner: string, above: string): RefineSession {
  const draft: string[] = session.draft.filter((id) => id !== winner);
  draft.splice(draft.indexOf(above), 0, winner);
  return { ...session, draft, promoted: unique([...session.promoted, winner]) };
}

function higherOf(draft: readonly string[], a: string, b: string): string {
  return draft.indexOf(a) < draft.indexOf(b) ? a : b;
}

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}
