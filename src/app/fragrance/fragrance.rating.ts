import { PairStats, totalAnswers } from './fragrance.comparisons';

export interface Rating {
  score: number;
  deviation: number;
  rank: number;
  rankSpread: number;
  answers: number;
}

export type Ratings = ReadonlyMap<string, Rating>;

interface Player {
  prior: number;
  score: number;
  gradient: number;
  precision: number;
  marginal: number;
  answers: number;
}

interface Outcome {
  mean: number;
  information: number;
}

interface Match {
  a: Player;
  b: Player;
  balance: number;
  count: number;
  weight: number;
}

const PRIOR_PRECISION: number = 0.5;
const TIE_WEIGHT: number = 0.5;
const ITERATIONS: number = 32;

// Расширение Дэвидсона. Исходы +½, 0, −½ соответствуют победе, ничьей и поражению.
function outcome(difference: number): Outcome {
  const strength: number = Math.exp(Math.abs(difference) / 2);
  const decisive: number = strength + 1 / strength;
  const sum: number = decisive + TIE_WEIGHT;
  return {
    mean: (Math.sign(difference) * (strength - 1 / strength)) / (2 * sum),
    information: (1 + (TIE_WEIGHT * decisive) / 4) / sum ** 2,
  };
}

// Условная вероятность победы, если сравнение закончилось без ничьей.
export function winProbability(winner: Rating, loser: Rating): number {
  return 1 / (1 + Math.exp(loser.score - winner.score));
}

// Приближение прироста информации по кривизне логарифма правдоподобия.
export function informationGain(a: Rating, b: Rating): number {
  const variance: number = a.deviation ** 2 + b.deviation ** 2;
  return Math.log1p(outcome(a.score - b.score).information * variance) / 2;
}

export function fitRatings(order: readonly string[], pairs: readonly PairStats[]): Ratings {
  const players: Map<string, Player> = new Map();
  const spacing: number = Math.min(0.1, 4 / Math.max(1, order.length - 1));
  for (const [index, id] of order.entries()) {
    const prior: number = ((order.length - 1) / 2 - index) * spacing;
    players.set(id, {
      prior,
      score: prior,
      gradient: 0,
      precision: PRIOR_PRECISION,
      marginal: PRIOR_PRECISION,
      answers: 0,
    });
  }

  const matches: Match[] = [];
  for (const pair of pairs) {
    const a: Player | undefined = players.get(pair.first);
    const b: Player | undefined = players.get(pair.second);
    if (!a || !b || a === b) {
      continue;
    }
    const count: number = totalAnswers(pair);
    a.answers += count;
    b.answers += count;
    matches.push({ a, b, count, balance: (pair.firstWins - pair.secondWins) / 2, weight: 0 });
  }
  const all: Player[] = [...players.values()];
  fitScores(all, matches);

  // Повторные сравнения с одним соперником ограничены точностью его собственной оценки.
  for (const { a, b, weight } of matches) {
    a.marginal += weight * (1 - weight / b.precision);
    b.marginal += weight * (1 - weight / a.precision);
  }
  const ratings: Map<string, Rating> = new Map();
  for (const [id, player] of players) {
    const deviation: number = 1 / Math.sqrt(player.marginal);
    let rank: number = 0;
    let nearby: number = 0;
    for (const other of all) {
      if (other.score > player.score) {
        rank++;
      }
      if (other !== player && Math.abs(other.score - player.score) <= deviation) {
        nearby++;
      }
    }
    ratings.set(id, {
      score: player.score,
      deviation,
      rank,
      rankSpread: nearby / Math.max(1, all.length - 1),
      answers: player.answers,
    });
  }
  return ratings;
}

// Одновременный шаг Ньютона с диагональной аппроксимацией и демпфированием.
function fitScores(players: Player[], matches: Match[]): void {
  for (let iteration: number = 0; iteration < ITERATIONS; iteration++) {
    for (const player of players) {
      player.gradient = (player.prior - player.score) * PRIOR_PRECISION;
      player.precision = PRIOR_PRECISION;
    }
    for (const match of matches) {
      const { a, b, balance, count }: Match = match;
      const { mean, information }: Outcome = outcome(a.score - b.score);
      const gradient: number = balance - count * mean;
      match.weight = count * information;
      a.gradient += gradient;
      b.gradient -= gradient;
      a.precision += match.weight;
      b.precision += match.weight;
    }
    let largest: number = 0;
    for (const player of players) {
      const step: number = Math.max(-1, Math.min(1, player.gradient / (2 * player.precision)));
      player.score += step;
      largest = Math.max(largest, Math.abs(step));
    }
    if (largest < 0.00001) {
      break;
    }
  }
}
