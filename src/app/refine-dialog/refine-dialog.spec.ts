import { PairStats } from '../fragrance/fragrance.comparisons';
import { Fragrance } from '../fragrance/fragrance.model';
import {
  Page,
  SAMPLE,
  STORAGE_KEY,
  reload,
  render,
  savedItems,
  seed,
  setupApp,
} from '../app.testing';

beforeEach(setupApp);

describe('refining the ranking', () => {
  const LOG_KEY: string = 'fragrance-app.compared.v1';
  const PAIRS_KEY: string = 'fragrance-app.pairs.v1';
  const withIds: Fragrance[] = SAMPLE.map((item, index) => ({ id: `id${index}`, ...item }));
  const savedPairs = (): PairStats[] => JSON.parse(localStorage.getItem(PAIRS_KEY) ?? '[]');
  beforeEach(() => seed(SAMPLE));

  const open = (page: Page) => page.click('.btn--refine');
  const cardNames = (page: Page) =>
    ['.refine__card--left', '.refine__card--right'].map((side) =>
      page.query(`${side} .comparison-card__name`).textContent!.trim(),
    );
  const text = (page: Page, selector: string) =>
    page.query(selector).textContent!.replace(/\s+/g, ' ').trim();
  const loggedIds = () => Object.keys(JSON.parse(localStorage.getItem(LOG_KEY) ?? '{}'));

  /** Clicks the card of the fragrance ranked higher (`upper`) or lower in the current list. */
  async function choose(page: Page, which: 'upper' | 'lower'): Promise<[string, string]> {
    const [left, right] = cardNames(page);
    const leftIsUpper = page.names().indexOf(left) < page.names().indexOf(right);
    const upper = leftIsUpper ? left : right;
    const lower = leftIsUpper ? right : left;
    const clickLeft = (which === 'upper') === leftIsUpper;
    await page.click(clickLeft ? '.refine__card--left' : '.refine__card--right');
    return [upper, lower];
  }

  function seedRanking(): Fragrance[] {
    const items: Fragrance[] = Array.from({ length: 40 }, (_, i) => ({
      ...withIds[0],
      id: String(i).padStart(2, '0'),
      name: `Item ${i}`,
    }));
    const pairs: PairStats[] = items.slice(1, -1).map((item, i) => ({
      first: items[i].id,
      second: item.id,
      firstWins: 5,
      secondWins: 0,
      ties: 0,
      lastCompared: 1,
    }));
    seed(items);
    localStorage.setItem(PAIRS_KEY, JSON.stringify(pairs));
    return items;
  }

  it.each(['close', 'escape'])(
    'remembers a skipped follow-up with no new votes on %s',
    async (exit) => {
      seedRanking();
      const page: Page = await render();
      await open(page);
      await choose(page, 'lower');
      const skipped: string[] = cardNames(page).sort();
      await page.click('.refine__done');
      await page.click('.refine__apply');
      const saved: PairStats[] = savedPairs();
      await open(page);
      await page.click('.refine__skip');
      const replacement: string[] = cardNames(page).sort();
      expect(replacement).not.toEqual(skipped);
      if (exit === 'close') {
        await page.click('.refine__done');
        await page.click('.refine__apply');
      } else {
        await page.press(document, 'Escape');
      }
      await open(page);
      expect(cardNames(page).sort()).toEqual(replacement);
      expect(savedPairs()).toEqual(saved);
    },
  );

  it('honours a manual reorder after saving a pending search, including on reload', async () => {
    seedRanking();
    const page: Page = await render();
    await open(page);
    await choose(page, 'lower');
    await page.click('.refine__done');
    await page.click('.refine__apply');
    const saved: PairStats[] = savedPairs();
    page.fixture.componentInstance.onDrop({ previousIndex: 39, currentIndex: 38 });
    await page.fixture.whenStable();
    const order: string[] = page.names();
    expect(order[38]).toBe('Item 39');
    await open(page);
    expect(text(page, '.refine__label')).not.toBe('Follow-up');
    await page.click('.refine__skip');
    await page.press(document, 'Escape');
    const fresh: Page = await reload();
    await open(fresh);
    expect(text(fresh, '.refine__label')).not.toBe('Follow-up');
    expect(fresh.names()).toEqual(order);
    expect(savedPairs()).toEqual(saved);
  });

  async function openLeaderCheck(reopen: boolean): Promise<Page> {
    seed(withIds.slice(0, 2));
    localStorage.setItem(
      PAIRS_KEY,
      JSON.stringify([
        { first: 'id0', second: 'id1', firstWins: 5, secondWins: 0, ties: 0, lastCompared: 1 },
      ]),
    );
    const page: Page = await render();
    await open(page);
    const cards: string[] = cardNames(page);
    await choose(page, 'lower');
    if (reopen) {
      await page.click('.refine__done');
      await page.click('.refine__apply');
      await open(page);
    }
    expect(text(page, '.refine__label')).toBe('Confirm choice');
    expect(cardNames(page)).toEqual(cards.reverse());
    return page;
  }

  it.each([false, true])(
    'skips a change of leader without changing saved answers (reopen: %s)',
    async (reopen: boolean) => {
      const page: Page = await openLeaderCheck(reopen);
      const before: PairStats[] = savedPairs();
      await page.click('.refine__skip');
      expect(text(page, '.refine__apply')).toBe('Close');
      await page.click('.refine__back');
      expect(text(page, '.refine__label')).toBe('Confirm choice');
      await page.click('.refine__skip');
      await page.click('.refine__apply');
      expect(savedPairs()).toEqual(before);
      expect(savedPairs()[0].secondWins).toBe(reopen ? 1 : 0);
      expect(page.names()[0]).toBe(withIds[0].name);
    },
  );

  it.each([false, true])(
    'confirms a change of leader with one vote (reopen: %s)',
    async (reopen: boolean) => {
      const page: Page = await openLeaderCheck(reopen);
      await choose(page, 'lower');
      expect(page.names()[0]).toBe(withIds[0].name);
      await page.click('.refine__apply');
      expect(page.names()[0]).toBe(withIds[1].name);
      expect(savedPairs()[0].secondWins).toBe(1);
      await open(page);
      expect(text(page, '.refine__label')).not.toBe('Confirm choice');
    },
  );

  it('continues a saved follow-up without counting past votes again or reordering on open', async () => {
    const items: Fragrance[] = seedRanking();
    const page: Page = await render();
    await open(page);
    await choose(page, 'lower');
    const next: string[] = cardNames(page).sort();
    expect(text(page, '.refine__label')).toBe('Follow-up');
    await page.click('.refine__done');
    expect(text(page, '.refine__apply')).toBe('Save answers');
    await page.click('.refine__apply');
    expect(savedPairs()).toHaveLength(items.length - 1);

    await open(page);
    expect(cardNames(page).sort()).toEqual(next);
    expect(text(page, '.refine__progress')).toBe('Answered 0 · 0 changes');
    await page.click('.refine__skip');
    expect(cardNames(page).sort()).not.toEqual(next);
    await page.click('.refine__back');
    expect(cardNames(page).sort()).toEqual(next);
    await page.press(document, 'Escape');

    const fresh: Page = await reload();
    await open(fresh);
    expect(cardNames(fresh).sort()).toEqual(next);
    expect(text(fresh, '.refine__label')).toBe('Follow-up');
    await fresh.click('.refine__same');
    await fresh.click('.refine__done');
    await fresh.click('.refine__apply');
    expect(savedPairs()).toHaveLength(items.length);
    expect(localStorage.getItem(STORAGE_KEY)).toEqual(JSON.stringify(items));
  });

  it('ignores a repeated arrow key', async () => {
    const page: Page = await render();
    await open(page);
    await page.press(document, 'ArrowLeft', true);
    expect(text(page, '.refine__progress')).toBe('Answered 0 · 0 changes');
  });

  it('asks about two different fragrances without showing their ranks', async () => {
    const page: Page = await render();

    await open(page);

    const [left, right] = cardNames(page);
    expect(left).not.toBe(right);
    expect(SAMPLE.map((f) => f.name)).toEqual(expect.arrayContaining([left, right]));
    expect(page.exists('.comparison-card__caption')).toBe(false);
    expect(text(page, '.refine__progress')).toBe('Answered 0 · 0 changes');
  });

  it('moves the preferred lower fragrance right above the other once applied', async () => {
    const page: Page = await render();
    await open(page);

    const [upper, lower] = await choose(page, 'lower');
    expect(text(page, '.refine__progress')).toBe('Answered 1 · 1 change');
    await page.click('.refine__done');

    const from = page.names().indexOf(lower) + 1;
    const to = page.names().indexOf(upper) + 1;
    expect(text(page, '.refine__move-name')).toBe(lower);
    expect(text(page, '.refine__move-ranks')).toBe(`#${from} → #${to}`);
    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));

    await page.click('.refine__apply');

    expect(page.exists('.modal')).toBe(false);
    expect(page.names().indexOf(lower)).toBe(page.names().indexOf(upper) - 1);
    expect(savedItems().map((f) => f.name)).toEqual(page.names());
    expect(loggedIds()).toHaveLength(2);
  });

  it('keeps the order and remembers the comparison when nothing changed', async () => {
    const page: Page = await render();
    await open(page);

    await choose(page, 'upper');
    await page.click('.refine__done');

    expect(text(page, '.refine__no-changes')).toBe('No changes — your ranking holds up.');
    await page.click('.refine__apply');

    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
    expect(loggedIds()).toHaveLength(2);
  });

  it.each([
    ['Cancel on the summary', async (page: Page) => page.click('.refine__cancel')],
    ['Escape', async (page: Page) => page.press(document, 'Escape')],
  ])('discards the whole session via %s', async (_, close) => {
    const page: Page = await render();
    await open(page);
    await choose(page, 'lower');
    await page.click('.refine__done');

    await close(page);

    expect(page.exists('.modal')).toBe(false);
    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
    expect(localStorage.getItem(LOG_KEY)).toBeNull();
    expect(localStorage.getItem(PAIRS_KEY)).toBeNull();
  });

  it('preserves a custom ranking and extra items from the previous Refine version', async () => {
    const collection: Fragrance[] = [
      { ...withIds[0], id: 'added', name: 'My new fragrance', line: 'Collection' },
      ...withIds.slice().reverse(),
    ];
    seed(collection);
    localStorage.setItem(LOG_KEY, JSON.stringify({ id3: 100, id2: 100 }));
    const previous: string | null = localStorage.getItem(STORAGE_KEY);
    const page: Page = await render();

    expect(page.names()).toEqual(collection.map((item) => item.name));
    await open(page);
    expect(text(page, '.refine__history')).toContain('Pair history · 0');
    await page.click('.refine__same');
    await page.click('.refine__done');
    await page.click('.refine__apply');

    expect(localStorage.getItem(STORAGE_KEY)).toEqual(previous);
    expect(savedPairs()).toHaveLength(1);
    expect(loggedIds()).toEqual(expect.arrayContaining(['id2', 'id3']));
  });

  it('counts wins by fragrance after a move and shows saved results after reload', async () => {
    seed(withIds.slice(0, 2));
    const page: Page = await render();
    await open(page);
    expect(text(page, '.refine__label')).toBe('New pair');
    await choose(page, 'lower');
    expect(savedPairs()).toEqual([]);
    await page.click('.refine__apply');

    await open(page);
    await choose(page, 'upper');
    expect(text(page, '.refine__apply')).toBe('Save answers');
    await page.click('.refine__apply');
    await open(page);
    await page.click('.refine__same');
    await page.click('.refine__apply');

    expect(savedPairs()).toEqual([
      {
        first: 'id0',
        second: 'id1',
        firstWins: 0,
        secondWins: 2,
        ties: 1,
        lastCompared: expect.any(Number),
      },
    ]);

    const fresh: Page = await reload();
    await open(fresh);
    expect(fresh.exists('.pairs__score')).toBe(false);
    await fresh.click('.refine__history');
    expect(text(fresh, '.pairs__row > span:first-child')).toBe('Creed Aventus');
    expect(text(fresh, '.pairs__score')).toBe('0 : 2');
    expect(text(fresh, '.pairs__row > span:nth-child(3)')).toBe('Xerjoff Naxos');
    expect(text(fresh, '.pairs__details')).toMatch(/1 tie · Last compared .+\d{4}/);
  });

  it('keeps only the final answer after Back and excludes skipped pairs', async () => {
    const page: Page = await render();
    await open(page);
    await choose(page, 'lower');
    await page.click('.refine__back');
    await page.click('.refine__same');
    await page.click('.refine__skip');
    await page.click('.refine__done');
    await page.click('.refine__history');
    expect(page.exists('.pairs__empty')).toBe(true);
    await page.click('.refine__history');
    await page.click('.refine__apply');

    expect(savedPairs()).toEqual([
      expect.objectContaining({ firstWins: 0, secondWins: 0, ties: 1 }),
    ]);
    expect(loggedIds()).toHaveLength(2);
    expect(page.names()).toEqual(SAMPLE.map((item) => item.name));
  });

  it('preserves the history of a collection imported in another tab during Refine', async () => {
    seed(withIds.slice(0, 2));
    const page: Page = await render();
    await open(page);
    await page.click('.refine__same');
    const otherPairs: PairStats[] = [
      { first: 'id2', second: 'id3', firstWins: 3, secondWins: 1, ties: 0, lastCompared: 42 },
    ];
    seed(withIds.slice(2));
    localStorage.setItem(PAIRS_KEY, JSON.stringify(otherPairs));
    localStorage.setItem(LOG_KEY, JSON.stringify({ id2: 42, id3: 42 }));
    await page.click('.refine__apply');
    expect(text(page, '[role="alert"]')).toContain('another tab');
    expect(savedPairs()).toEqual(otherPairs);
    expect(loggedIds()).toEqual(['id2', 'id3']);
  });

  it('does not write anything for a round of skips', async () => {
    seed(withIds.slice(0, 2));
    const page: Page = await render();
    await open(page);
    await page.click('.refine__skip');
    await page.click('.refine__apply');

    expect(localStorage.getItem(LOG_KEY)).toBeNull();
    expect(localStorage.getItem(PAIRS_KEY)).toBeNull();
  });

  it('searches by either current name without answering or changing the active pair', async () => {
    seed(withIds);
    const pair: PairStats = {
      first: 'id0',
      second: 'id1',
      firstWins: 1,
      secondWins: 1,
      ties: 0,
      lastCompared: 100,
    };
    localStorage.setItem(
      PAIRS_KEY,
      JSON.stringify([pair, { ...pair, first: 'id2', second: 'id3', lastCompared: 200 }]),
    );
    const page: Page = await render();
    await open(page);
    const current: string[] = cardNames(page);
    await page.click('.refine__history');

    expect(text(page, '.pairs__row')).toContain('Kilian Smoking Hot');
    await page.type('.pairs__search', 'nAxOs');
    expect(page.queryAll('.pairs__row')).toHaveLength(1);
    expect(text(page, '.pairs__row')).toContain('Creed Aventus');
    await page.press('.pairs__search', 'ArrowRight');
    await page.type('.pairs__search', 'missing');
    expect(page.exists('.pairs__empty')).toBe(true);
    await page.click('.refine__history');

    expect(cardNames(page)).toEqual(current);
    expect(text(page, '.refine__progress')).toBe('Answered 0 · 0 changes');
  });

  it('ignores malformed results and removed fragrances, keeping valid results', async () => {
    seed(withIds.slice(0, 2));
    const pair: PairStats = {
      first: 'id0',
      second: 'id1',
      firstWins: 1,
      secondWins: 1,
      ties: 0,
      lastCompared: 100,
    };
    localStorage.setItem(
      PAIRS_KEY,
      JSON.stringify([null, pair, { ...pair, firstWins: -1 }, { ...pair, second: 'id2' }]),
    );
    const page: Page = await render();
    await open(page);

    expect(text(page, '.refine__history')).toContain('Pair history · 1');
    expect(text(page, '.refine__label')).toBe('Close match');
    await page.click('.refine__same');
    await page.click('.refine__apply');
    expect(savedPairs()).toEqual([
      expect.objectContaining({ firstWins: 1, secondWins: 1, ties: 1 }),
    ]);
  });

  it('takes answers back to the previous pair', async () => {
    const page: Page = await render();
    await open(page);
    const firstPair = cardNames(page);

    await choose(page, 'lower');
    await page.click('.refine__back');

    expect(cardNames(page)).toEqual(firstPair);
    expect(text(page, '.refine__progress')).toBe('Answered 0 · 0 changes');
  });

  it('goes back from the summary to more questions', async () => {
    const page: Page = await render();
    await open(page);
    await choose(page, 'upper');
    await page.click('.refine__done');

    await page.click('.refine__continue');

    expect(text(page, '.refine__progress')).toBe('Answered 1 · 0 changes');
  });

  it('answers with the arrow keys', async () => {
    const page: Page = await render();
    await open(page);

    await page.press(document, 'ArrowLeft');
    await page.press(document, 'ArrowRight');

    expect(text(page, '.refine__progress')).toMatch(/^Answered 2 · /);
  });

  it('ends the questions when every pair has been compared', async () => {
    seed(SAMPLE.slice(0, 2));
    const page: Page = await render();
    await open(page);

    await choose(page, 'upper');

    expect(text(page, '.refine__note')).toBe('No more pairs to compare right now.');
    expect(page.exists('.refine__continue')).toBe(false);
  });

  it('starts from the fragrance compared least recently', async () => {
    seed(withIds);
    localStorage.setItem(PAIRS_KEY, '{broken');
    localStorage.setItem(LOG_KEY, JSON.stringify({ id0: 3, id1: 2, id2: 1 }));
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const page: Page = await render();

    try {
      await open(page);

      expect(cardNames(page)).toContain('Kilian Smoking Hot');
    } finally {
      vi.mocked(Math.random).mockRestore();
    }
  });

  it('is unavailable with fewer than two fragrances', async () => {
    seed([SAMPLE[0]]);
    const page: Page = await render();

    expect(page.query<HTMLButtonElement>('.btn--refine').disabled).toBe(true);
  });
});
