import { Fragrance, FragranceData, createFragrance } from './fragrance.model';
import { backupFileName, createBackup, matchLegacyItems, readBackup } from './fragrance.backup';
import { ComparisonHistory, PairStats } from './fragrance.comparisons';
import { INITIAL_FRAGRANCES } from './fragrance.data';

const ITEMS: FragranceData[] = [
  { name: 'Creed Aventus', status: 'enjoy', grandmaStatus: 'liked' },
  { name: 'Xerjoff Naxos', status: null, grandmaStatus: 'unknown' },
];

const identified: Fragrance[] = [
  createFragrance({ ...ITEMS[0], line: 'Creed Aventus' }, 'a'),
  createFragrance(ITEMS[1], 'b'),
];
const comparisons: ComparisonHistory = {
  lastCompared: { a: 12, b: 12 },
  pairs: [{ first: 'a', second: 'b', firstWins: 1, secondWins: 3, ties: 2, lastCompared: 12 }],
};

describe('createBackup', () => {
  it('round-trips IDs, order, lines, statuses and the full Refine history in v3', () => {
    const now: Date = new Date('2026-09-30T12:34:56.000Z');
    const items: Fragrance[] = [...identified].reverse();
    const text: string = createBackup(items, comparisons, now);
    expect(JSON.parse(text)).toEqual({
      app: 'fragrance-collection',
      version: 3,
      exportedAt: now.toISOString(),
      items,
      comparisons,
    });
    expect(readBackup(text)).toEqual({ ok: true, items, comparisons });
  });

  it('does not assign old answers to ambiguous names in a legacy list', () => {
    const duplicate: Fragrance = createFragrance(ITEMS[0], 'c');
    const matched: Fragrance[] = matchLegacyItems(ITEMS, [...identified, duplicate]);
    expect(['a', 'c']).not.toContain(matched[0].id);
    expect(matched[1].id).toBe('b');
    const repeated: Fragrance[] = matchLegacyItems([...ITEMS, ITEMS[0]], identified);
    expect(repeated.map((item) => item.id)).not.toContain('a');
    expect(new Set(repeated.map((item) => item.id)).size).toBe(3);
  });
});

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe('fragrances-2026-01-05.json');
  });
});

describe('readBackup', () => {
  it('reads the v2 collection with lines', () => {
    const text: string = JSON.stringify({
      app: 'fragrance-collection',
      version: 2,
      items: INITIAL_FRAGRANCES,
    });
    expect(readBackup(text)).toEqual({ ok: true, items: INITIAL_FRAGRANCES });
  });

  it('rejects broken v3 items and history instead of silently restoring a partial backup', () => {
    const pair: PairStats = comparisons.pairs[0];
    const valid: { version: number; items: Fragrance[]; comparisons: ComparisonHistory } = {
      version: 3,
      items: identified,
      comparisons,
    };
    for (const invalid of [
      { ...valid, items: [identified[0], identified[0]] },
      { ...valid, items: ITEMS },
      { ...valid, items: [{ ...identified[0], name: 7 }, identified[1]] },
      { ...valid, items: [{ ...identified[0], status: 'invalid' }, identified[1]] },
      { ...valid, comparisons: null },
      { ...valid, comparisons: { ...comparisons, lastCompared: { c: 10 } } },
      { ...valid, comparisons: { ...comparisons, pairs: [pair, pair] } },
      { ...valid, comparisons: { ...comparisons, pairs: [{ ...pair, second: 'missing' }] } },
      { ...valid, comparisons: { ...comparisons, pairs: [{ ...pair, ties: -1 }] } },
    ]) {
      expect(readBackup(JSON.stringify(invalid)).ok).toBe(false);
    }
  });

  it('accepts a bare array such as a copy of the saved localStorage value', () => {
    const saved = JSON.stringify([createFragrance(ITEMS[0], 'id-1')]);

    expect(readBackup(saved)).toEqual({ ok: true, items: [ITEMS[0]] });
  });

  it('reads version 1 backups, made before lines existed', () => {
    const text = JSON.stringify({ app: 'fragrance-collection', version: 1, items: ITEMS });

    expect(readBackup(text)).toEqual({ ok: true, items: ITEMS });
  });

  it('ignores blank or non-text lines', () => {
    const text = JSON.stringify([
      { ...ITEMS[0], line: '  ' },
      { ...ITEMS[1], line: 42 },
      { ...ITEMS[1], name: 'Kilian Smoking Hot', line: '  Kilian Smoking  ' },
    ]);

    expect(readBackup(text)).toEqual({
      ok: true,
      items: [
        ITEMS[0],
        ITEMS[1],
        { ...ITEMS[1], name: 'Kilian Smoking Hot', line: 'Kilian Smoking' },
      ],
    });
  });

  it('repairs invalid statuses and drops entries without a name', () => {
    const text = JSON.stringify({
      version: 1,
      items: [
        { name: '  Creed Aventus ', status: 'love', grandmaStatus: 'maybe' },
        { name: '' },
        null,
        'Xerjoff Naxos',
      ],
    });

    expect(readBackup(text)).toEqual({
      ok: true,
      items: [{ name: 'Creed Aventus', status: null, grandmaStatus: 'unknown' }],
    });
  });

  it.each([
    ['invalid JSON', '{oops', 'This file is not valid JSON.'],
    ['an object without items', '{"name":"Creed Aventus"}', 'This file is not a fragrance backup.'],
    ['a plain value', '42', 'This file is not a fragrance backup.'],
    ['an empty list', '{"version":1,"items":[]}', 'No fragrances found in this file.'],
    ['only unreadable entries', '[{"name":""},null]', 'No fragrances found in this file.'],
    [
      'a newer format version',
      JSON.stringify({ version: 4, items: ITEMS }),
      'This backup was made by a newer version of the app.',
    ],
  ])('rejects %s', (_, text, error) => {
    expect(readBackup(text)).toEqual({ ok: false, error });
  });
});
