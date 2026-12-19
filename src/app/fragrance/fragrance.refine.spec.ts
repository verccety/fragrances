import { PairStats, recordPairs } from './fragrance.comparisons';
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
import { seeded } from './random.testing';

const ids = (count: number) => Array.from({ length: count }, (_, i) => `f${i + 1}`);
const always =
  (value: number): Random =>
  () =>
    value;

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

    it('revisits a long-running split less often while keeping it eligible', () => {
      const order: string[] = ids(10);
      const pick = (wins: number, roll: number): RefinePair | null =>
        startRefine(order, { pairs: [stats('f1', 'f2', wins, wins)] }, always(roll)).current;
      const split: RefinePair = { upper: 'f1', lower: 'f2', upperOnLeft: true };

      expect(pick(3, 0.05)).toEqual(split);
      expect(pick(50, 0.05)).not.toEqual(split);
      expect(pick(50, 0.01)).toEqual(split);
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

    it.each([
      [1, 2],
      [20, 21],
    ])('verifies #%i and #%i directly, without jumping over a third item', (high, low) => {
      const ranking: string[] = ids(low === 2 ? 2 : 25);
      const upper: string = ranking[high - 1];
      const lower: string = ranking[low - 1];
      const pairs: PairStats[] = [stats(upper, lower, 4, 0)];
      const session: RefineSession = asking(startRefine(ranking, { pairs }), upper, lower);
      const upset: RefineSession = answerRefine(session, 'lower');
      expect(upset.current).toEqual({ upper, lower, upperOnLeft: false });
      expect(upset.draft).toEqual(ranking);
      const skipped: RefineSession = answerRefine(upset, 'skip');
      expect(skipped.draft).toEqual(ranking);
      expect(skipped.votes).toEqual([]);
      expect(skipped.ratings).toEqual(session.ratings);
      expect(skipped.asked).toEqual(upset.asked);
      expect(skipped.pending).toBeNull();
      const corrected: RefineSession = answerRefine(upset, 'upper');
      expect(corrected.draft).toEqual(ranking);
      expect(corrected.votes).toEqual([{ upper, lower, winner: upper }]);

      const confirmed: RefineSession = answerRefine(upset, 'lower');
      expect(confirmed.draft.slice(high - 1, low)).toEqual([lower, upper]);
      expect(confirmed.votes).toEqual([{ upper, lower, winner: lower }]);
      expect(confirmed.asked).toHaveLength(1);
      expect(confirmed.pending).toBeNull();
      expect(refineMoves(confirmed)).toEqual([{ id: lower, from: low, to: high }]);
    });

    it('discards only the tentative vote when skipping a verification', () => {
      const pairs: PairStats[] = [stats('f1', 'f2', 4, 0)];
      const first: RefineSession = answerRefine(
        asking(startRefine(order, { pairs }), 'f3', 'f4'),
        'upper',
      );
      const upset: RefineSession = answerRefine(asking(first, 'f1', 'f2'), 'lower');
      const skipped: RefineSession = answerRefine(upset, 'skip');

      expect(skipped.votes).toEqual(first.votes);
      expect(skipped.ratings).toEqual(first.ratings);
      expect(upset.votes).toHaveLength(2);
      expect(recordPairs(pairs, skipped.votes, 2)).toEqual([...pairs, stats('f3', 'f4', 1, 0, 2)]);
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

    it('waits for the updated model to favour a near reversal after a split result', () => {
      let pairs: PairStats[] = [stats('f2', 'f4', 2, 2)];
      const first: RefineSession = answerRefine(
        asking(startRefine(order, { pairs }), 'f2', 'f4'),
        'lower',
      );
      expect(first.draft).toEqual(order);
      expect(first.votes).toHaveLength(1);
      pairs = recordPairs(pairs, first.votes, 2);
      const next: RefineSession = answerRefine(
        asking(startRefine(order, { pairs }), 'f2', 'f4'),
        'lower',
      );
      expect(next.draft).toEqual(order);
      const clear: PairStats[] = [stats('f2', 'f4', 2, 6)];
      const final: RefineSession = answerRefine(
        asking(startRefine(order, { pairs: clear }), 'f2', 'f4'),
        'lower',
      );
      expect(refineMoves(final)).toEqual([{ id: 'f4', from: 4, to: 2 }]);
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

    it('checks the higher item when the winner cannot confirm a jump', () => {
      const first: RefineSession = answerRefine(asking(start(), 'f3', 'f16'), 'lower');
      const second: RefineSession = answerRefine(first, 'upper');
      expect(second.pending).toMatchObject({ kind: 'confirm', target: 'f3', anchor: 'f16' });
      expect(second.draft).toEqual(order);
      expect(answerRefine(second, 'upper').draft).toEqual(order);

      const down: RefineSession = answerRefine(second, 'lower');
      expect(refineMoves(down)).toEqual([{ id: 'f3', from: 3, to: 16 }]);
      expect(down.draft.slice(13, 17)).toEqual(['f15', 'f16', 'f3', 'f17']);
    });

    it('replaces a skipped confirmation and uses a draw to narrow the search', () => {
      const upset: RefineSession = answerRefine(asking(start(), 'f3', 'f16'), 'lower');
      const skipped: RefineSession = answerRefine(upset, 'skip');
      expect(skipped.pending?.target).toBe('f16');
      expect(skipped.pending?.opponent).not.toBe(upset.pending?.opponent);
      expect(skipped.votes).toBe(upset.votes);
      expect(skipped.draft).toEqual(order);

      const tied: RefineSession = answerRefine(upset, 'same');
      expect(tied.draft).toEqual(order);
      expect(tied.votes[1].winner).toBeNull();
      expect(tied.pending).toMatchObject({ kind: 'position', target: 'f16' });
    });

    it('checks a large displacement even when the other item is less certain', () => {
      const rest: string[] = ids(79);
      const order: string[] = [...rest, 'target'];
      const pairs: PairStats[] = rest.slice(9, 14).map((id) => stats(id, 'target', 0, 1));
      const session: RefineSession = startRefine(order, { pairs }, seeded(1), null);
      expect(session.ratings.get('target')!.deviation).toBeLessThan(
        session.ratings.get('f40')!.deviation,
      );
      const next: RefineSession = answerRefine(asking(session, 'f40', 'target'), 'lower');
      expect(next.draft).toEqual(order);
      expect(next.pending).toMatchObject({ kind: 'position', target: 'target' });
    });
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

    it('uses the confirmed estimate when the last useful comparison is skipped', () => {
      const original: string[] = at(130);
      const random: Random = always(0.5);
      let session: RefineSession = startRefine(original, { pairs }, random);
      for (let i: number = 0; i < 8; i++) {
        session = answerRefine(session, 'lower', random);
      }
      expect(session.current).toMatchObject({ upper: 'f1', lower: 'target' });
      const result: RefineSession = answerRefine(session, 'skip', random);
      expect(result.draft).toEqual(at(2));
      expect(result.votes).toBe(session.votes);
      expect(result.ratings).toBe(session.ratings);
      expect(result.pending).toBeNull();
      expect(session.draft).toEqual(original);
    });

    it('does not resume an old upset after an unrelated recent comparison with a neighbour', () => {
      const saved: PairStats[] = [...pairs, stats('f65', 'target', 0, 1, 2)];
      expect(startRefine(at(130), { pairs: saved }).pending?.target).toBe('target');
      saved.push(stats('f129', 'target', 1, 0, 3));
      expect(startRefine(at(130), { pairs: saved }).pending).toBeNull();
    });

    it('continues a lookup with a new opponent after a skip or a draw', () => {
      const original: string[] = at(130);
      const first: RefineSession = answerRefine(
        startRefine(original, { pairs }, seeded(10)),
        'lower',
      );
      const skipped: RefineSession = answerRefine(first, 'skip');
      const tied: RefineSession = answerRefine(first, 'same');

      for (const result of [skipped, tied]) {
        expect(result.pending).toMatchObject({ kind: 'position', target: 'target' });
        expect(result.pending?.opponent).not.toBe(first.pending?.opponent);
        expect(result.draft).toEqual(original);
      }
      expect(skipped.votes).toBe(first.votes);
      expect(skipped.ratings).toBe(first.ratings);
      expect(tied.votes[1].winner).toBeNull();
      expect(tied.ratings.get('target')!.answers).toBe(2);
      expect(answerRefine(tied, 'lower').pending?.opponent).not.toBe(
        answerRefine(skipped, 'lower').pending?.opponent,
      );
    });

    it.each([
      [130, 8],
      [8, 130],
    ])('resumes #%i to #%i from saved v1 results after every answer', (from, to) => {
      const random: Random = seeded(10);
      const original: string[] = at(from);
      const ideal: string[] = at(to);
      const played: Set<string> = new Set();
      let saved: PairStats[] = pairs;
      let session: RefineSession = startRefine(original, { pairs: saved }, random);
      for (let step: number = 0; step < 10; step++) {
        const { upper, lower }: RefinePair = session.current!;
        expect([upper, lower]).toContain('target');
        const other: string = upper === 'target' ? lower : upper;
        expect(played.has(other)).toBe(false);
        played.add(other);
        const result: RefineSession = answerRefine(
          session,
          ideal.indexOf(upper) < ideal.indexOf(lower) ? 'upper' : 'lower',
          random,
        );
        if (result.moved.length) {
          expect(result.draft).toEqual(ideal);
          return;
        }
        saved = recordPairs(saved, result.votes, step + 2);
        session = startRefine(original, { pairs: saved }, random);
        expect(session.draft).toEqual(original);
        expect(session.pending?.target).toBe('target');
        expect(session.votes).toEqual([]);
        expect(session.ratings.get('target')!.answers).toBe(step + 1);
      }
      throw new Error('The saved search did not converge');
    });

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
