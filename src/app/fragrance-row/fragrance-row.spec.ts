import { Page, SAMPLE, render, savedItems, seed, setupApp } from '../app.testing';

beforeEach(setupApp);

describe('ratings', () => {
  beforeEach(() => seed(SAMPLE));

  it('cycles the personal status: none → enjoy → dislike → none', async () => {
    const page: Page = await render();
    const button = () => page.query('.frag-row__status', page.row('Xerjoff Naxos'));

    const seen = [page.personal(page.row('Xerjoff Naxos'))];
    for (let i = 0; i < 3; i++) {
      await page.click(button());
      seen.push(page.personal(page.row('Xerjoff Naxos')));
    }

    expect(seen).toEqual(['○', '✅', '🚩', '○']);
  });

  it('cycles the grandma status: unknown → disliked → liked → indifferent → unknown', async () => {
    const page: Page = await render();
    const row = () => page.row('Xerjoff Naxos');

    const seen = [[page.grandmaIcon(row()), page.grandma(row())]];
    for (let i = 0; i < 4; i++) {
      await page.click(page.query('.frag-row__grandma-status', row()));
      seen.push([page.grandmaIcon(row()), page.grandma(row())]);
    }

    expect(seen).toEqual([
      ['❔', 'Grandma approved: Unknown'],
      ['👎', 'Grandma approved: Disliked'],
      ['👍', 'Grandma approved: Liked'],
      ['➖', 'Grandma approved: Indifferent'],
      ['❔', 'Grandma approved: Unknown'],
    ]);
  });

  it('changes only the clicked fragrance and saves it', async () => {
    const page: Page = await render();

    await page.click(page.query('.frag-row__status', page.row('Xerjoff Naxos')));
    await page.click(page.query('.frag-row__grandma-status', page.row('Xerjoff Naxos')));

    expect(savedItems()).toEqual([
      SAMPLE[0],
      { name: 'Xerjoff Naxos', status: 'enjoy', grandmaStatus: 'disliked' },
      SAMPLE[2],
      SAMPLE[3],
    ]);
  });
});

describe('removing', () => {
  it('removes the fragrance and saves the list', async () => {
    seed(SAMPLE);
    const page: Page = await render();

    await page.click(page.query('.frag-row__delete', page.row('Xerjoff Naxos')));

    expect(page.names()).toEqual(['Creed Aventus', 'Tom Ford Noir Extreme', 'Kilian Smoking Hot']);
    expect(savedItems()).toEqual([SAMPLE[0], SAMPLE[2], SAMPLE[3]]);
  });
});

describe('renaming', () => {
  beforeEach(() => seed(SAMPLE));

  const renameInput = (page: Page) => page.query<HTMLInputElement>('.frag-row__input');

  it('unlocks the rows when search hides the edited fragrance', async () => {
    const page: Page = await render();
    await page.click('.frag-row__edit');
    await page.type('.frag-row__input', 'Draft');
    await page.search('Xerjoff');
    expect(page.query<HTMLButtonElement>('.frag-row__delete').disabled).toBe(false);
    await page.search('');
    expect(page.exists('.frag-row__input')).toBe(false);
    expect(page.names()[0]).toBe(SAMPLE[0].name);
  });

  it('opens a focused input with the current name selected', async () => {
    const page: Page = await render();

    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    const input = renameInput(page);
    expect(input.value).toBe('Xerjoff Naxos');
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Xerjoff Naxos'.length]);
  });

  it('opens on double-click on the name', async () => {
    const page: Page = await render();

    await page.dblclick(page.query('.frag-row__name', page.row('Xerjoff Naxos')));

    expect(renameInput(page).value).toBe('Xerjoff Naxos');
  });

  it('saves a trimmed name on Enter', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    await page.type(renameInput(page), '  Xerjoff Erba Pura  ');
    await page.press(renameInput(page), 'Enter');

    expect(page.exists('.frag-row__input')).toBe(false);
    expect(page.names()[1]).toBe('Xerjoff Erba Pura');
    expect(savedItems()[1]).toEqual({ ...SAMPLE[1], name: 'Xerjoff Erba Pura' });
  });

  it('saves with the Save button', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    await page.type(renameInput(page), 'Xerjoff Erba Pura');
    await page.click('.frag-row__action--save');

    expect(page.names()[1]).toBe('Xerjoff Erba Pura');
  });

  it('does not save a blank name', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    await page.type(renameInput(page), '   ');

    expect(page.query<HTMLButtonElement>('.frag-row__action--save').disabled).toBe(true);
    await page.press(renameInput(page), 'Enter');
    expect(page.exists('.frag-row__input')).toBe(true);
    expect(savedItems()[1].name).toBe('Xerjoff Naxos');
  });

  it('cancels on Escape', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));
    await page.type(renameInput(page), 'Something else');

    await page.press(document, 'Escape');

    expect(page.exists('.frag-row__input')).toBe(false);
    expect(page.names()[1]).toBe('Xerjoff Naxos');
  });

  it('cancels with the Cancel button', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));
    await page.type(renameInput(page), 'Something else');

    await page.click('.frag-row__edit-actions .frag-row__action:not(.frag-row__action--save)');

    expect(page.names()[1]).toBe('Xerjoff Naxos');
  });

  it('locks moving, removing and other renames while a rename is open', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    const locked = page.queryAll<HTMLButtonElement>(
      '.frag-row__arrow, .frag-row__edit, .frag-row__delete',
    );
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every((b) => b.disabled)).toBe(true);

    await page.dblclick(page.query('.frag-row__name', page.row('Creed Aventus')));
    expect(page.queryAll('.frag-row__input')).toHaveLength(1);
    expect(renameInput(page).value).toBe('Xerjoff Naxos');
  });
});
