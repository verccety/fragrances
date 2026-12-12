import { PairStats } from './fragrance.comparisons';
import {
  FAR_DISTANCE,
  NEAR_DISTANCE,
  RefineAnswer,
  RefineSession,
  answerRefine,
  refineMoves,
  startRefine,
} from './fragrance.refine';
import { Random } from './random';

const ids = (count: number) => Array.from({ length: count }, (_, i) => `f${i + 1}`);
const always =
  (value: number): Random =>
  () =>
    value;

/** Small deterministic PRNG so property tests are repeatable. */
function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stats(
  first: string,
  second: string,
  firstWins: number,
  secondWins: number,
  lastCompared: number = 1,
): PairStats {
  return { first, second, firstWins, secondWins, ties: 0, lastCompared };
}

function asking(session: RefineSession, upper: string, lower: string): RefineSession {
  return { ...session, current: { upper, lower, upperOnLeft: true } };
}

describe('refine ranking', () => {
  describe('picking pairs', () => {
    it('starts from the least recently compared fragrance', () => {
      const order = ids(10);
      const lastCompared = Object.fromEntries(order.map((id) => [id, 100]));
      delete lastCompared['f4'];

      const session = startRefine(order, { lastCompared }, always(0));

      expect(session.current).toEqual({ upper: 'f4', lower: 'f10', upperOnLeft: true });
    });

    it('picks a new fragrance even when it is at the bottom of the ranking', () => {
      const pairs: PairStats[] = [stats('f1', 'f2', 4, 0), stats('f2', 'f3', 4, 0)];
      const session: RefineSession = startRefine(ids(4), { pairs }, always(0.6));

      expect(session.current?.lower).toBe('f4');
    });

    it('can check the newcomer again with a different opponent after two other questions', () => {
      const pairs: PairStats[] = [
        stats('f1', 'f2', 6, 0),
        stats('f3', 'f4', 6, 0),
        stats('f5', 'f6', 6, 0),
      ];
      let session: RefineSession = startRefine(ids(7), { pairs }, always(0.6));
      const first: string | undefined = session.current?.upper;
      expect(session.current?.lower).toBe('f7');
      for (let i: number = 0; i < 2; i++) {
        session = answerRefine(session, 'upper', always(0.6));
        expect(session.current?.lower).not.toBe('f7');
      }

      session = answerRefine(session, 'upper', always(0.6));
      expect(session.current?.lower).toBe('f7');
      expect(session.current?.upper).not.toBe(first);
    });

    it('favours a rarely compared fragrance even after a recent comparison', () => {
      const pairs: PairStats[] = [
        stats('f1', 'f2', 6, 0),
        stats('f2', 'f3', 5, 0),
        stats('f3', 'f4', 1, 0),
      ];
      const session: RefineSession = startRefine(
        ids(4),
        { pairs, lastCompared: { f4: 100 } },
        always(0.6),
      );

      expect(session.current).toMatchObject({ upper: 'f1', lower: 'f4' });
    });

    it('prefers an unseen opponent over a pair with a clear winner', () => {
      const pairs: PairStats[] = [stats('f1', 'f2', 5, 1), stats('f2', 'f3', 5, 1)];

      expect(startRefine(ids(3), { pairs }, always(0.6)).current).toMatchObject({
        upper: 'f1',
        lower: 'f3',
      });
    });

    it('occasionally revisits a close result even if there are many new fragrances', () => {
      const pairs: PairStats[] = [stats('f1', 'f2', 5, 1), stats('f3', 'f4', 3, 3)];
      const session: RefineSession = startRefine(ids(10), { pairs }, always(0));

      expect(session.current).toMatchObject({ upper: 'f3', lower: 'f4' });
      expect(answerRefine(session, 'skip', always(0)).current).not.toEqual(session.current);
    });

    it('reviews the oldest close pair first, including ties, within the distance limit', () => {
      const tied: PairStats = { ...stats('f2', 'f3', 0, 0, 2), ties: 1 };
      const pairs: PairStats[] = [stats('f1', 'f40', 1, 1, 1), stats('f4', 'f5', 2, 1, 3), tied];
      const session: RefineSession = startRefine(ids(40), { pairs }, always(0));

      expect(session.current).toMatchObject({ upper: 'f2', lower: 'f3' });
      expect(answerRefine(session, 'same', always(0)).current).toMatchObject({
        upper: 'f4',
        lower: 'f5',
      });
    });

    it('prefers a split decision once all neighbours have met', () => {
      const pairs: PairStats[] = [
        stats('f1', 'f2', 5, 1),
        stats('f1', 'f3', 3, 3),
        stats('f2', 'f3', 5, 1),
      ];

      expect(startRefine(ids(3), { pairs }, always(0.6)).current).toMatchObject({
        upper: 'f1',
        lower: 'f3',
      });
    });

    it('mostly compares neighbours and never fragrances too far apart', () => {
      const order = ids(100);
      const random = seeded(1);
      let near = 0;
      let total = 0;
      for (let run = 0; run < 200; run++) {
        const pair = startRefine(order, {}, random).current!;
        const distance = order.indexOf(pair.lower) - order.indexOf(pair.upper);
        expect(distance).toBeGreaterThan(0);
        expect(distance).toBeLessThanOrEqual(FAR_DISTANCE);
        if (distance <= NEAR_DISTANCE) {
          near++;
        }
        total++;
      }

      expect(near / total).toBeGreaterThan(0.6);
    });

    it('never asks the same pair twice and ends when every pair was asked', () => {
      const random = seeded(2);
      let session = startRefine(ids(3), {}, random);
      const asked: string[] = [];

      while (session.current) {
        asked.push([session.current.upper, session.current.lower].sort().join('|'));
        session = answerRefine(session, 'upper', random);
      }

      expect(asked).toHaveLength(3);
      expect(new Set(asked).size).toBe(3);
    });

    it('has nothing to ask with fewer than two fragrances', () => {
      expect(startRefine(['f1'], {}).current).toBeNull();
      expect(startRefine([], {}).current).toBeNull();
    });
  });

  describe('answers', () => {
    const order = ids(20);
    const start = () => startRefine(order, {}, always(0.5));

    it.each<RefineAnswer>(['upper', 'same'])('keeps the order for "%s"', (answer) => {
      const session = answerRefine(asking(start(), 'f2', 'f4'), answer, always(0.5));

      expect(session.draft).toEqual(order);
      expect(session.votes).toEqual([
        { upper: 'f2', lower: 'f4', winner: answer === 'same' ? null : 'f2' },
      ]);
      expect(refineMoves(session)).toEqual([]);
    });

    it('does not count a skipped pair as compared', () => {
      const session = answerRefine(asking(start(), 'f2', 'f4'), 'skip', always(0.5));

      expect(session.votes).toEqual([]);
      expect(session.asked).toHaveLength(1);
    });

    it('moves the winner of a near upset right above the loser', () => {
      const session = answerRefine(asking(start(), 'f2', 'f4'), 'lower', always(0.5));

      expect(session.draft.slice(0, 5)).toEqual(['f1', 'f4', 'f2', 'f3', 'f5']);
      expect(refineMoves(session)).toEqual([{ id: 'f4', from: 4, to: 2 }]);
    });

    it('asks again before moving the winner of a far upset', () => {
      const upset = answerRefine(asking(start(), 'f3', 'f16'), 'lower', always(0.5));

      expect(upset.draft).toEqual(order);
      expect(upset.current?.lower).toBe('f16');
      expect(['f1', 'f2', 'f4', 'f5']).toContain(upset.current?.upper);
    });

    it('keeps follow-up questions within the comparison distance', () => {
      const session: RefineSession = startRefine(ids(40));
      const upset: RefineSession = answerRefine(asking(session, 'f3', 'f33'), 'lower', always(0));

      expect(upset.current).toMatchObject({ upper: 'f4', lower: 'f33' });
    });

    it('moves the far upset winner above both fragrances once it wins again', () => {
      const upset = answerRefine(asking(start(), 'f3', 'f16'), 'lower', always(0.5));
      const second = upset.current!.upper;

      const session = answerRefine(upset, 'lower', always(0.5));

      const top = order.indexOf(second) < order.indexOf('f3') ? second : 'f3';
      expect(session.votes).toEqual([
        { upper: 'f3', lower: 'f16', winner: 'f16' },
        { upper: second, lower: 'f16', winner: 'f16' },
      ]);
      expect(session.draft.indexOf('f16')).toBe(order.indexOf(top));
      expect(session.draft.indexOf('f16')).toBeLessThan(session.draft.indexOf('f3'));
      expect(session.draft.indexOf('f16')).toBeLessThan(session.draft.indexOf(second));
      expect(refineMoves(session)).toEqual([{ id: 'f16', from: 16, to: order.indexOf(top) + 1 }]);
    });

    it.each<RefineAnswer>(['upper', 'same', 'skip'])(
      'treats a far upset as a fluke when the second answer is "%s"',
      (answer) => {
        const upset = answerRefine(asking(start(), 'f3', 'f16'), 'lower', always(0.5));

        const session = answerRefine(upset, answer, always(0.5));

        expect(session.draft).toEqual(order);
        expect(session.pending).toBeNull();
      },
    );
  });

  it('keeps every fragrance exactly once through a long random session', () => {
    const order = ids(50);
    const random = seeded(3);
    const answers: RefineAnswer[] = ['upper', 'lower', 'same', 'skip'];
    let session = startRefine(order, {}, random);

    for (let i = 0; i < 300 && session.current; i++) {
      session = answerRefine(session, answers[Math.floor(random() * 4)], random);
    }

    expect([...session.draft].sort()).toEqual([...order].sort());
    expect(session.promoted.every((id) => order.includes(id))).toBe(true);
  });
});
