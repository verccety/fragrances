import { Page, SAMPLE, reload, render, seed, setupApp } from '../app.testing';
import { FragranceData } from '../fragrance/fragrance.model';

beforeEach(setupApp);

describe('search', () => {
  beforeEach(() => seed(SAMPLE));

  it('filters by name case-insensitively and keeps the real rank', async () => {
    const page: Page = await render();

    await page.search('NOIR');

    expect(page.names()).toEqual(['Tom Ford Noir Extreme']);
    expect(page.ranks()).toEqual(['3']);
  });

  it('shows everything again when cleared', async () => {
    const page: Page = await render();

    await page.search('noir');
    await page.search('');

    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
  });

  it('applies actions in the filtered list to the right fragrance', async () => {
    const page: Page = await render();
    await page.search('smoking');

    await page.click(page.query('.frag-row__status', page.row('Kilian Smoking Hot')));
    await page.click(page.queryAll('.frag-row__arrow', page.row('Kilian Smoking Hot'))[0]);
    await page.search('');

    expect(page.names()).toEqual([
      'Creed Aventus',
      'Xerjoff Naxos',
      'Kilian Smoking Hot',
      'Tom Ford Noir Extreme',
    ]);
    expect(page.personal(page.row('Kilian Smoking Hot'))).toBe('✅');
    expect(page.personal(page.row('Tom Ford Noir Extreme'))).toBe('🚩');
  });

  it('renames from the filtered list', async () => {
    const page: Page = await render();
    await page.search('naxos');

    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));
    await page.type('.frag-row__input', 'Xerjoff Erba Pura');
    await page.press('.frag-row__input', 'Enter');
    await page.search('');

    expect(page.names()[1]).toBe('Xerjoff Erba Pura');
  });

  it('removes from the filtered list', async () => {
    const page: Page = await render();
    await page.search('noir');

    await page.click(page.query('.frag-row__delete', page.row('Tom Ford Noir Extreme')));
    await page.search('');

    expect(page.names()).toEqual(['Creed Aventus', 'Xerjoff Naxos', 'Kilian Smoking Hot']);
  });
});

describe('filters', () => {
  beforeEach(() => seed(SAMPLE));

  const chipText = (chip: HTMLElement) => chip.textContent!.replace(/\s+/g, ' ').trim();
  const chips = (page: Page, group: 'personal' | 'grandma') =>
    page.queryAll(`.filters__chip--${group}`);
  const chip = (page: Page, group: 'personal' | 'grandma', label: string) => {
    const found = chips(page, group).find((c) => chipText(c).includes(label));
    if (!found) {
      throw new Error(`Chip not found: ${label}`);
    }
    return found;
  };

  it('offers a chip per status with counts, none selected', async () => {
    const page: Page = await render();

    expect(chips(page, 'personal').map(chipText)).toEqual([
      '○ Not rated 2',
      '✅ Enjoy 1',
      '🚩 Dislike 1',
    ]);
    expect(chips(page, 'grandma').map(chipText)).toEqual([
      '❔ Unknown 1',
      '👎 Disliked 1',
      '👍 Liked 1',
      '➖ Indifferent 1',
    ]);
    expect(page.queryAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(page.exists('.filters__clear')).toBe(false);
  });

  it('shows only matching fragrances with their real ranks', async () => {
    const page: Page = await render();

    await page.click(chip(page, 'personal', 'Not rated'));

    expect(page.names()).toEqual(['Xerjoff Naxos', 'Kilian Smoking Hot']);
    expect(page.ranks()).toEqual(['2', '4']);
    expect(chip(page, 'personal', 'Not rated').getAttribute('aria-pressed')).toBe('true');
  });

  it('matches any selected chip within a group', async () => {
    const page: Page = await render();

    await page.click(chip(page, 'personal', 'Not rated'));
    await page.click(chip(page, 'personal', 'Enjoy'));

    expect(page.names()).toEqual(['Creed Aventus', 'Xerjoff Naxos', 'Kilian Smoking Hot']);
  });

  it('requires both groups and the search to match', async () => {
    const page: Page = await render();

    await page.click(chip(page, 'personal', 'Not rated'));
    await page.click(chip(page, 'grandma', 'Indifferent'));
    expect(page.names()).toEqual(['Kilian Smoking Hot']);

    await page.click(chip(page, 'grandma', 'Indifferent'));
    await page.search('naxos');
    expect(page.names()).toEqual(['Xerjoff Naxos']);
  });

  it('says when nothing matches', async () => {
    const page: Page = await render();

    await page.click(chip(page, 'personal', 'Enjoy'));
    await page.click(chip(page, 'grandma', 'Unknown'));

    expect(page.rows()).toHaveLength(0);
    expect(page.query('.list-empty').textContent!.trim()).toBe('No fragrances match.');
  });

  it('clears the chips but keeps the search', async () => {
    const page: Page = await render();
    await page.search('o');
    await page.click(chip(page, 'personal', 'Dislike'));

    await page.click('.filters__clear');

    expect(page.queryAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(page.names()).toEqual(['Xerjoff Naxos', 'Tom Ford Noir Extreme', 'Kilian Smoking Hot']);
  });

  it('updates counts and drops fragrances that stop matching', async () => {
    const page: Page = await render();
    await page.click(chip(page, 'personal', 'Not rated'));

    await page.click(page.query('.frag-row__status', page.row('Xerjoff Naxos')));

    expect(page.names()).toEqual(['Kilian Smoking Hot']);
    expect(chipText(chip(page, 'personal', 'Enjoy'))).toBe('✅ Enjoy 2');
  });

  it('disables dragging and hides tier headings while filtering', async () => {
    const page: Page = await render();
    expect(page.exists('.frag-row__tier-label')).toBe(true);

    await page.click(chip(page, 'grandma', 'Liked'));

    expect(page.rows().every((r) => r.classList.contains('cdk-drag-disabled'))).toBe(true);
    expect(page.exists('.frag-row__tier-label')).toBe(false);
  });

  it('starts with the full list after a reload', async () => {
    const page: Page = await render();
    await page.click(chip(page, 'personal', 'Enjoy'));

    const reloaded: Page = await reload();

    expect(reloaded.queryAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(reloaded.names()).toEqual(SAMPLE.map((f) => f.name));
  });
});

describe('one per line', () => {
  const item = (name: string, status: FragranceData['status'], line?: string) =>
    ({ name, status, grandmaStatus: 'unknown', line }) as FragranceData;
  const LINED: FragranceData[] = [
    item('Creed Aventus Absolu', 'enjoy', 'Creed Aventus'),
    item('Xerjoff Naxos', null),
    item('Creed Aventus', 'enjoy', 'Creed Aventus'),
    item('Chanel Bleu de Chanel EDP', 'dislike', 'Bleu'),
    item('Chanel Bleu de Chanel Parfum', 'enjoy', 'Bleu'),
    item('Kilian Smoking Hot', null),
  ];
  beforeEach(() => seed(LINED));

  const toggle = (page: Page) => page.click('.filters__one-per-line');
  const badges = (page: Page) =>
    page.rows().map((row) => row.querySelector('.frag-row__hidden')?.textContent?.trim() ?? '');

  it('shows only the best-ranked fragrance of each line, renumbered', async () => {
    const page: Page = await render();

    await toggle(page);

    expect(page.names()).toEqual([
      'Creed Aventus Absolu',
      'Xerjoff Naxos',
      'Chanel Bleu de Chanel EDP',
      'Kilian Smoking Hot',
    ]);
    expect(page.ranks()).toEqual(['1', '2', '3', '4']);
    expect(badges(page)).toEqual(['+1', '', '+1', '']);
    expect(page.query('.frag-row__hidden').getAttribute('title')).toBe(
      '1 more in the Creed Aventus line',
    );
    expect(page.query('.filters__one-per-line').getAttribute('aria-pressed')).toBe('true');
    expect(page.query('.frag-row__tier-label').textContent!.trim()).toBe('Top 10');
  });

  it('is a view only: no dragging and no arrows', async () => {
    const page: Page = await render();

    await toggle(page);

    expect(page.rows().every((r) => r.classList.contains('cdk-drag-disabled'))).toBe(true);
    expect(page.queryAll<HTMLButtonElement>('.frag-row__arrow').every((b) => b.disabled)).toBe(
      true,
    );
    expect(page.query<HTMLButtonElement>('.frag-row__place').disabled).toBe(false);
  });

  it('applies filters to the collapsed ranking', async () => {
    const page: Page = await render();
    await toggle(page);

    await page.click(
      page.queryAll('.filters__chip--personal').find((c) => c.textContent!.includes('Enjoy'))!,
    );

    expect(page.names()).toEqual(['Creed Aventus Absolu']);
    expect(page.ranks()).toEqual(['1']);
  });

  it('shows the next member when the best one is removed', async () => {
    const page: Page = await render();
    await toggle(page);

    await page.click(page.query('.frag-row__delete', page.row('Creed Aventus Absolu')));

    expect(page.names()).toEqual([
      'Xerjoff Naxos',
      'Creed Aventus',
      'Chanel Bleu de Chanel EDP',
      'Kilian Smoking Hot',
    ]);
    expect(badges(page)).toEqual(['', '', '+1', '']);
  });

  it('returns to the full list when switched off and after a reload', async () => {
    const page: Page = await render();
    await toggle(page);

    await toggle(page);
    expect(page.names()).toEqual(LINED.map((f) => f.name));

    await toggle(page);
    const reloaded: Page = await reload();
    expect(reloaded.names()).toEqual(LINED.map((f) => f.name));
  });
});
