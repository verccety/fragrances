import { PairStats } from './fragrance.comparisons';
import { Rating, Ratings, fitRatings, informationGain } from './fragrance.rating';

function result(
  first: string,
  second: string,
  wins: number,
  losses: number = 0,
  ties: number = 0,
): PairStats {
  return { first, second, firstWins: wins, secondWins: losses, ties, lastCompared: 100 };
}

describe('Bradley–Terry ratings', () => {
  const order: string[] = ['a', 'b', 'c', 'd'];

  it('uses the manual order as an initial estimate with equal uncertainty', () => {
    const ratings: Ratings = fitRatings(order, []);
    expect([...ratings.values()].map((item) => item.rank)).toEqual([0, 1, 2, 3]);
    expect(ratings.get('a')!.deviation).toBe(ratings.get('d')!.deviation);
    expect(ratings.get('a')!.answers).toBe(0);
  });

  it('propagates evidence from an indirect opponent', () => {
    const pairs: PairStats[] = [result('a', 'b', 0, 8)];
    const direct: Ratings = fitRatings(order, pairs);
    const all: Ratings = fitRatings(order, [...pairs, result('b', 'c', 0, 8)]);
    expect(all.get('c')!.score).toBeGreaterThan(all.get('b')!.score);
    expect(all.get('b')!.score).toBeGreaterThan(all.get('a')!.score);
    expect(all.get('a')!.score).toBeLessThan(direct.get('a')!.score);
    expect(all.get('d')).toMatchObject({ answers: 0, score: direct.get('d')!.score });
  });

  it('treats a draw as evidence for similar strengths', () => {
    const wins: PairStats = result('a', 'b', 4);
    const before: Rating = fitRatings(order, [wins]).get('a')!;
    const after: Rating = fitRatings(order, [{ ...wins, ties: 5 }]).get('a')!;
    expect(after.answers).toBe(9);
    expect(after.score).toBeLessThan(before.score);
    expect(after.deviation).toBeLessThan(before.deviation);
  });

  it('learns more from different opponents than from one repeated matchup', () => {
    const repeated: Ratings = fitRatings(order, [result('a', 'b', 0, 0, 12)]);
    const varied: Ratings = fitRatings(
      order,
      ['b', 'c', 'd'].map((id) => result('a', id, 0, 0, 4)),
    );
    expect(varied.get('a')!.deviation).toBeLessThan(repeated.get('a')!.deviation);
  });

  it('values uncertain and evenly matched comparisons most', () => {
    const a: Rating = fitRatings(order, []).get('a')!;
    const certain: Rating = { ...a, deviation: 0.1 };
    const close: number = informationGain(a, a);
    expect(close).toBeGreaterThan(informationGain(certain, certain));
    expect(close).toBeGreaterThan(informationGain(a, { ...a, score: a.score + 3 }));
    expect(informationGain(a, certain)).toBe(informationGain(certain, a));
  });

  it('keeps cyclic, one-sided and stale history finite and independent of ID orientation', () => {
    const pairs: PairStats[] = [
      result('a', 'b', 5000),
      result('b', 'c', 5000),
      result('a', 'c', 0, 5000),
      result('a', 'd', 100000),
    ];
    const ratings: Ratings = fitRatings(order, pairs);
    const reversed: PairStats[] = pairs.map((pair) =>
      result(pair.second, pair.first, pair.secondWins, pair.firstWins),
    );
    expect(fitRatings(order, [...reversed, result('a', 'removed', 10)])).toEqual(ratings);
    for (const rating of ratings.values()) {
      expect(Number.isFinite(rating.score)).toBe(true);
      expect(rating.deviation).toBeGreaterThan(0);
      expect(rating.deviation).toBeLessThanOrEqual(Math.SQRT2);
      expect(rating.rankSpread).toBeGreaterThanOrEqual(0);
      expect(rating.rankSpread).toBeLessThanOrEqual(1);
    }
  });
});
