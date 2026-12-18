import { PairStats, recordPairs } from './fragrance.comparisons';
import { RefinePair, RefineSession, answerRefine, startRefine } from './fragrance.refine';
import { Random } from './random';
import { seeded } from './random.testing';

const ideal: string[] = Array.from({ length: 80 }, (_, i) => String(i + 1).padStart(2, '0'));
const displaced: string[] = [...ideal];
for (const [a, b] of [
  [6, 79],
  [3, 30],
  [38, 54],
  [63, 73],
]) {
  [displaced[a - 1], displaced[b - 1]] = [displaced[b - 1], displaced[a - 1]];
}

function simulate(initial: readonly string[], noise: number, seed: number): readonly string[] {
  const random: Random = seeded(seed);
  const responses: Random = seeded(seed + 429238);
  let order: readonly string[] = initial;
  let pairs: PairStats[] = [];
  let followUp: RefineSession['pending'] | undefined;

  for (let round: number = 1; round <= 20; round++) {
    let session: RefineSession = startRefine(order, { pairs }, random, followUp);
    for (let step: number = 0; step < 15; step++) {
      const { upper, lower }: RefinePair = session.current!;
      const gap: number = Number(lower) - Number(upper);
      const upperWins: boolean =
        noise === 0 ? gap > 0 : responses() < 1 / (1 + Math.exp(-gap / noise));
      session = answerRefine(session, upperWins ? 'upper' : 'lower', random);
    }
    order = session.draft;
    pairs = recordPairs(pairs, session.votes, round);
    followUp = session.pending;
  }
  expect([...order].sort()).toEqual(ideal);
  return order;
}

function inversions(order: readonly string[]): number {
  return order.reduce(
    (sum, id, index) => sum + order.slice(index + 1).filter((other) => other < id).length,
    0,
  );
}

describe('Refine across 20 saved sessions of 15 comparisons', () => {
  it('corrects large displacements in both directions', () => {
    const order: readonly string[] = simulate(displaced, 0, 1);
    expect(inversions(displaced)).toBe(246);
    expect(inversions(order)).toBeLessThan(30);
    expect(Math.max(...order.map((id, i) => Math.abs(Number(id) - i - 1)))).toBeLessThanOrEqual(5);
  });

  it.each([1, 2, 3])('reduces inversions with noisy answers (seed %i)', (seed) => {
    expect(inversions(simulate(displaced, 2, seed))).toBeLessThan(80);
  });

  it('preserves a consistent ranking without noise', () => {
    expect(simulate(ideal, 0, 1)).toEqual(ideal);
  });

  it.each([1, 2, 3])('limits damage from noise in a sorted collection (seed %i)', (seed) => {
    const order: readonly string[] = simulate(ideal, 2, seed);
    expect(inversions(order)).toBeLessThan(40);
    expect(Math.max(...order.map((id, i) => Math.abs(Number(id) - i - 1)))).toBeLessThanOrEqual(6);
  });
});
