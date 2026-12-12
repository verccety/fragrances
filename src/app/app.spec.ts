import {
  Page,
  SAMPLE,
  STORAGE_KEY,
  reload,
  render,
  savedItems,
  seed,
  setupApp,
} from './app.testing';
import { Fragrance, FragranceData } from './fragrance/fragrance.model';
import { INITIAL_FRAGRANCES } from './fragrance/fragrance.data';

beforeEach(setupApp);

describe('loading', () => {
  it('starts with the default collection when nothing is saved', async () => {
    const page: Page = await render();

    expect(page.rows()).toHaveLength(INITIAL_FRAGRANCES.length);
    expect(page.names()[0]).toBe(INITIAL_FRAGRANCES[0].name);
  });

  it('shows the saved list in order', async () => {
    seed(SAMPLE);
    const page: Page = await render();

    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
    expect(page.ranks()).toEqual(['1', '2', '3', '4']);
  });

  it('keeps an empty saved list empty', async () => {
    seed([]);
    const page: Page = await render();

    expect(page.rows()).toHaveLength(0);
    expect(page.stats()).toEqual(['Total: 0', '✅ Enjoyed: 0', '🚩 Disliked: 0']);
  });

  it('repairs invalid entries and drops the ones without a name', async () => {
    seed([
      { name: '  Trimmed  ', status: 'weird', grandmaStatus: 'nope' },
      { name: 'Before grandma', status: 'enjoy' },
      { name: '   ', status: 'enjoy' },
      { status: 'enjoy' },
      null,
      42,
    ]);
    const page: Page = await render();

    expect(page.names()).toEqual(['Trimmed', 'Before grandma']);
    expect(page.personal(page.row('Trimmed'))).toBe('○');
    expect(page.grandma(page.row('Trimmed'))).toBe('Grandma approved: Unknown');
    expect(page.personal(page.row('Before grandma'))).toBe('✅');
    expect(page.grandma(page.row('Before grandma'))).toBe('Grandma approved: Unknown');
  });

  it.each([
    ['corrupted JSON', '{oops'],
    ['a non-array value', JSON.stringify({ name: 'Creed Aventus' })],
    ['only unreadable entries', JSON.stringify([{ name: '' }, null])],
  ])('falls back to the default collection for %s', async (_, raw) => {
    localStorage.setItem(STORAGE_KEY, raw);
    const page: Page = await render();

    expect(page.rows()).toHaveLength(INITIAL_FRAGRANCES.length);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    expect(page.exists('[role="alert"]')).toBe(true);
  });
});

describe('persistence', () => {
  it('saves the default collection on first start', async () => {
    await render();

    expect(savedItems()).toEqual(INITIAL_FRAGRANCES);
  });

  it('gives lists saved without ids a unique id per fragrance and keeps them', async () => {
    seed(SAMPLE);
    await render();
    const savedIds = () =>
      (JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Fragrance[]).map((f) => f.id);

    const ids = savedIds();
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(SAMPLE.length);

    await reload();

    expect(savedIds()).toEqual(ids);
  });

  it('loads and saves lines without adding empty ones', async () => {
    seed([{ ...SAMPLE[0], line: ' Creed Aventus ' }, SAMPLE[1]]);
    await render();

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Fragrance[];
    expect(saved[0].line).toBe('Creed Aventus');
    expect('line' in saved[1]).toBe(false);
  });

  it('keeps changes after a reload', async () => {
    seed(SAMPLE);
    const page: Page = await render();
    await page.click(page.query('.frag-row__status', page.row('Xerjoff Naxos')));

    const reloaded: Page = await reload();

    expect(reloaded.personal(reloaded.row('Xerjoff Naxos'))).toBe('✅');
  });
});

describe('stats', () => {
  it('counts total, enjoyed and disliked fragrances', async () => {
    seed(SAMPLE);
    const page: Page = await render();

    expect(page.stats()).toEqual(['Total: 4', '✅ Enjoyed: 1', '🚩 Disliked: 1']);

    await page.click(page.query('.frag-row__status', page.row('Xerjoff Naxos')));

    expect(page.stats()).toEqual(['Total: 4', '✅ Enjoyed: 2', '🚩 Disliked: 1']);
  });
});

describe('adding', () => {
  beforeEach(() => seed(SAMPLE));

  it('appends a trimmed fragrance with no ratings and clears the input', async () => {
    const page: Page = await render();

    await page.type('.controls__input', '  Amouage Outlands  ');
    await page.click('.btn--add');

    const row = page.rows()[4];
    expect(page.names()[4]).toBe('Amouage Outlands');
    expect(page.query('.frag-row__rank', row).textContent!.trim()).toBe('5');
    expect(page.personal(row)).toBe('○');
    expect(page.grandma(row)).toBe('Grandma approved: Unknown');
    expect(page.query<HTMLInputElement>('.controls__input').value).toBe('');
    expect(savedItems()[4]).toEqual({
      name: 'Amouage Outlands',
      status: null,
      grandmaStatus: 'unknown',
    });
  });

  it('adds on Enter', async () => {
    const page: Page = await render();

    await page.type('.controls__input', 'Amouage Outlands');
    await page.press('.controls__input', 'Enter');

    expect(page.names()).toContain('Amouage Outlands');
  });

  it('ignores a blank name', async () => {
    const page: Page = await render();

    await page.type('.controls__input', '   ');
    await page.click('.btn--add');

    expect(page.rows()).toHaveLength(4);
  });
});

describe('reordering', () => {
  beforeEach(() => seed(SAMPLE));

  const up = (page: Page, name: string) => page.queryAll('.frag-row__arrow', page.row(name))[0];
  const down = (page: Page, name: string) => page.queryAll('.frag-row__arrow', page.row(name))[1];

  it('moves a fragrance up', async () => {
    const page: Page = await render();

    await page.click(up(page, 'Tom Ford Noir Extreme'));

    expect(page.names()).toEqual([
      'Creed Aventus',
      'Tom Ford Noir Extreme',
      'Xerjoff Naxos',
      'Kilian Smoking Hot',
    ]);
    expect(savedItems().map((f) => f.name)).toEqual(page.names());
  });

  it('moves a fragrance down', async () => {
    const page: Page = await render();

    await page.click(down(page, 'Creed Aventus'));

    expect(page.names()).toEqual([
      'Xerjoff Naxos',
      'Creed Aventus',
      'Tom Ford Noir Extreme',
      'Kilian Smoking Hot',
    ]);
  });

  it('does nothing when moving past either end', async () => {
    const page: Page = await render();

    await page.click(up(page, 'Creed Aventus'));
    await page.click(down(page, 'Kilian Smoking Hot'));

    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
  });

  it('allows dragging only in the full list and not while renaming', async () => {
    const page: Page = await render();
    const dragDisabled = () => page.rows().map((r) => r.classList.contains('cdk-drag-disabled'));

    expect(page.rows().every((r) => r.classList.contains('cdk-drag'))).toBe(true);
    expect(page.queryAll('.frag-row__handle.cdk-drag-handle')).toHaveLength(4);
    expect(dragDisabled()).toEqual([false, false, false, false]);

    await page.search('noir');
    expect(dragDisabled()).toEqual([true]);

    await page.search('');
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));
    expect(dragDisabled()).toEqual([true, true, true, true]);
  });

  it('moves a fragrance by drag and drop', async () => {
    const page: Page = await render();

    page.fixture.componentInstance.onDrop({ previousIndex: 0, currentIndex: 2 });
    await page.fixture.whenStable();

    expect(page.names()).toEqual([
      'Xerjoff Naxos',
      'Tom Ford Noir Extreme',
      'Creed Aventus',
      'Kilian Smoking Hot',
    ]);
  });
});

describe('tiers', () => {
  const numbered = (count: number): FragranceData[] =>
    Array.from({ length: count }, (_, i) => ({
      name: `Fragrance ${i + 1}`,
      status: null,
      grandmaStatus: 'unknown',
    }));
  const labels = (page: Page) =>
    page.rows().flatMap((row, index) => {
      const label = row.querySelector('.frag-row__tier-label')?.textContent?.trim();
      return label ? [[index + 1, label]] : [];
    });
  const tierOf = (page: Page, name: string) => page.row(name).getAttribute('data-tier');

  it('marks every row with its tier and heads each tier in the full list', async () => {
    seed(numbered(55));
    const page: Page = await render();

    expect(labels(page)).toEqual([
      [1, 'Top 10'],
      [11, 'Top 25'],
      [26, 'Top 50'],
      [51, 'The rest'],
    ]);
    const boundaries = ['Fragrance 10', 'Fragrance 11', 'Fragrance 50', 'Fragrance 51'];
    expect(boundaries.map((name) => tierOf(page, name))).toEqual([
      'top10',
      'top25',
      'top50',
      'rest',
    ]);
  });

  it('keeps tiers tied to positions when fragrances move', async () => {
    seed(numbered(12));
    const page: Page = await render();

    await page.click(page.queryAll('.frag-row__arrow', page.row('Fragrance 11'))[0]);

    expect(tierOf(page, 'Fragrance 11')).toBe('top10');
    expect(tierOf(page, 'Fragrance 10')).toBe('top25');
    expect(labels(page)).toEqual([
      [1, 'Top 10'],
      [11, 'Top 25'],
    ]);
  });

  it('keeps the stripes but hides the headings while searching', async () => {
    seed(numbered(55));
    const page: Page = await render();

    await page.search('Fragrance 3');

    expect(labels(page)).toEqual([]);
    expect(tierOf(page, 'Fragrance 3')).toBe('top10');
    expect(tierOf(page, 'Fragrance 30')).toBe('top50');
  });

  it('shows the tier change when a found place crosses a tier boundary', async () => {
    seed(numbered(12));
    const page: Page = await render();
    await page.click(page.query('.frag-row__place', page.row('Fragrance 12')));

    while (page.exists('.placement__card--placed')) {
      await page.click('.placement__card--placed');
    }

    expect(page.query('.placement__result-move').textContent!.trim()).toBe('#12 → #1');
    expect(page.query('.placement__result-tier').textContent!.trim()).toBe('Top 25 → Top 10');
  });

  it('shows no tier change for a move within one tier', async () => {
    seed(numbered(12));
    const page: Page = await render();
    await page.click(page.query('.frag-row__place', page.row('Fragrance 12')));

    while (page.exists('.placement__card--opponent')) {
      await page.click('.placement__card--opponent');
    }

    expect(page.exists('.placement__result-tier')).toBe(false);
  });
});
