export interface Comparison {
  upper: string;
  lower: string;
  winner: string | null;
}

export interface PairStats {
  first: string;
  second: string;
  firstWins: number;
  secondWins: number;
  ties: number;
  lastCompared: number;
}

export interface ComparisonHistory {
  lastCompared: Readonly<Record<string, number>>;
  pairs: readonly PairStats[];
}

export function pairKey(a: string, b: string): string {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}

export function totalAnswers(pair: PairStats): number {
  return pair.firstWins + pair.secondWins + pair.ties;
}

export function isClose(pair: PairStats): boolean {
  // При счёте 2:1 или ближе ещё нет явного фаворита. Ничьи уменьшают перевес.
  return Math.abs(pair.firstWins - pair.secondWins) * 3 <= totalAnswers(pair);
}

export function recordPairs(
  previous: readonly PairStats[],
  votes: readonly Comparison[],
  now: number,
): PairStats[] {
  const pairs: Map<string, PairStats> = new Map(
    previous.map((pair) => [pairKey(pair.first, pair.second), pair]),
  );
  for (const { upper, lower, winner } of votes) {
    const [first, second]: string[] = [upper, lower].sort();
    const key: string = pairKey(first, second);
    const old: PairStats | undefined = pairs.get(key);
    pairs.set(key, {
      first,
      second,
      firstWins: (old?.firstWins ?? 0) + Number(winner === first),
      secondWins: (old?.secondWins ?? 0) + Number(winner === second),
      ties: (old?.ties ?? 0) + Number(winner === null),
      lastCompared: now,
    });
  }
  return [...pairs.values()];
}
