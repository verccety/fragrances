import { PairStats } from './fragrance.comparisons';
import {
  FAR_DISTANCE,
  NEAR_DISTANCE,
  RefineAnswer,
  RefinePair,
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
  return first < second
    ? { first, second, firstWins, secondWins, ties: 0, lastCompared }
    : {
        first: second,
        second: first,
        firstWins: secondWins,
        secondWins: firstWins,
        ties: 0,
        lastCompared,
      };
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

    it('checks a rarely compared fragrance against a closer unseen opponent', () => {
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

      expect(session.current).toMatchObject({ upper: 'f2', lower: 'f4' });
    });

    it('changes the next matchup when the same comparison counts imply different preferences', () => {
      const known: PairStats = stats('f1', 'f2', 6, 0);
      const order: string[] = ids(4);
      const first: RefineSession = startRefine(
        order,
        { pairs: [known, stats('f3', 'f4', 6, 0)] },
        always(0.5),
      );
      const second: RefineSession = startRefine(
        order,
        { pairs: [known, stats('f3', 'f4', 0, 6)] },
        always(0.5),
      );

      expect(first.current).toMatchObject({ upper: 'f1', lower: 'f3' });
      expect(second.current).toMatchObject({ upper: 'f1', lower: 'f4' });
      expect(second.draft).toEqual(order);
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

    it('reviews the more informative close pair first, including ties, within the distance limit', () => {
      const tied: PairStats = { ...stats('f2', 'f3', 0, 0, 4), ties: 1 };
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

    it('starts without history mostly with neighbours and within the distance limit', () => {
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

    it('updates the ratings once per vote and leaves the previous session intact', () => {
      const pairs: PairStats[] = [stats('f2', 'f4', 3, 0)];
      const first: RefineSession = asking(startRefine(order, { pairs }), 'f2', 'f4');
      const second: RefineSession = answerRefine(first, 'same');
      const third: RefineSession = answerRefine(asking(second, 'f2', 'f5'), 'upper');
      const skipped: RefineSession = answerRefine(third, 'skip');

      expect(first.ratings.get('f2')!.answers).toBe(3);
      expect(second.ratings.get('f2')!.answers).toBe(4);
      expect(third.ratings.get('f2')!.answers).toBe(5);
      expect(skipped.ratings).toBe(third.ratings);
      expect(skipped.stats).toBe(first.stats);
      expect(pairs).toEqual([stats('f2', 'f4', 3, 0)]);
    });

    it('requires confirmation when one answer contradicts strong direct or indirect evidence', () => {
      for (const pairs of [
        [stats('f2', 'f4', 8, 0)],
        [stats('f2', 'f3', 8, 0), stats('f3', 'f4', 8, 0)],
      ]) {
        const session: RefineSession = asking(startRefine(order, { pairs }), 'f2', 'f4');
        const upset: RefineSession = answerRefine(session, 'lower');
        expect(upset.draft).toEqual(order);
        expect(upset.pending?.target).toBe('f4');
        expect(answerRefine(upset, 'upper').draft).toEqual(order);
        expect(answerRefine(upset, 'lower').draft[1]).toBe('f4');
      }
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

  describe('locating a misplaced fragrance', () => {
    const rest: string[] = ids(129);
    const pairs: PairStats[] = rest.slice(1).map((id, i) => stats(rest[i], id, 5, 0));
    function at(rank: number): string[] {
      return [...rest.slice(0, rank - 1), 'target', ...rest.slice(rank - 1)];
    }

    it.each([
      [130, 8],
      [8, 130],
    ])('moves from #%i to #%i without disturbing other items', (from, to) => {
      const random: Random = seeded(1);
      const ideal: string[] = at(to);
      const original: string[] = at(from);
      let session: RefineSession = startRefine(original, { pairs }, random);
      expect(session.draft).toEqual(original);

      for (let step: number = 0; step < 10 && !session.moved.length; step++) {
        const { upper, lower }: RefinePair = session.current!;
        expect([upper, lower]).toContain('target');
        session = answerRefine(
          session,
          ideal.indexOf(upper) < ideal.indexOf(lower) ? 'upper' : 'lower',
          random,
        );
        if (session.pending) {
          expect(session.draft).toEqual(original);
        }
      }

      expect(session.draft).toEqual(ideal);
      expect(refineMoves(session)).toEqual([{ id: 'target', from, to }]);
      expect(new Set(session.asked).size).toBe(session.votes.length);
      expect(original).toEqual(at(from));
    });

    it('keeps a single inconsistent answer from moving the last item', () => {
      const random: Random = seeded(1);
      const order: string[] = at(130);
      let session: RefineSession = answerRefine(
        startRefine(order, { pairs }, random),
        'lower',
        random,
      );
      expect(session.pending?.target).toBe('target');
      for (let i: number = 0; i < 10 && session.pending; i++) {
        session = answerRefine(session, 'upper', random);
      }

      expect(session.pending).toBeNull();
      expect(session.draft).toEqual(order);
    });

    it.each<RefineAnswer>(['skip', 'same'])(
      'can end a follow-up with "%s" without moving',
      (answer) => {
        const original: string[] = at(130);
        const session: RefineSession = startRefine(original, { pairs });
        const followUp: RefineSession = answerRefine(session, 'lower');
        const result: RefineSession = answerRefine(followUp, answer);

        expect(followUp.pending?.target).toBe('target');
        expect(result.pending).toBeNull();
        expect(result.draft).toEqual(original);
        expect(result.votes).toHaveLength(answer === 'skip' ? 1 : 2);
      },
    );

    it('uses earlier answers to revisit a misplaced item without reordering on load', () => {
      const saved: PairStats[] = [65, 36, 20, 11, 6, 9, 7].map((rank) =>
        stats(rest[rank - 1], 'target', Number(rank < 8), Number(rank >= 8)),
      );
      const original: string[] = at(130);
      const session: RefineSession = startRefine(
        original,
        { pairs: [...pairs, ...saved] },
        seeded(2),
      );
      expect(session.current?.lower).toBe('target');
      expect(session.draft).toEqual(original);
      expect(session.votes).toEqual([]);
      expect(refineMoves(session)).toEqual([]);
    });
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
    expect(new Set(session.asked).size).toBe(session.asked.length);
    expect(session.moved.every((id) => order.includes(id))).toBe(true);
  });
});
