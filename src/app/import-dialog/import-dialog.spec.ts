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
import { Fragrance, FragranceData } from '../fragrance/fragrance.model';
import { ComparisonHistory } from '../fragrance/fragrance.comparisons';
import { createBackup, readBackup } from '../fragrance/fragrance.backup';

beforeEach(setupApp);

describe('import', () => {
  beforeEach(() => seed(SAMPLE));

  const IMPORT_TEXT =
    '1) Amouage Outlands (✅) [Grandma: 👍]\n2) Memo African Leather (○) [Grandma: ❔]';
  const confirmButton = (page: Page) => page.query<HTMLButtonElement>('.btn--confirm');

  it('focuses the dialog, prevents stacking and restores focus on Escape', async () => {
    const page: Page = await render();
    const trigger: HTMLElement = page.query('.btn--import');
    trigger.focus();
    await page.click(trigger);
    expect(document.activeElement).toBe(page.query('.modal__textarea'));
    await page.click('.btn--refine');
    expect(page.queryAll('[role="dialog"]')).toHaveLength(1);
    expect(page.exists('.refine')).toBe(false);
    await page.press(document, 'Escape');
    expect(page.exists('.modal')).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('opens an empty dialog with import disabled', async () => {
    const page: Page = await render();

    await page.click('.btn--import');

    expect(page.query<HTMLTextAreaElement>('.modal__textarea').value).toBe('');
    expect(confirmButton(page).disabled).toBe(true);
    expect(confirmButton(page).textContent!.trim()).toBe('Replace List (0 items)');
  });

  it('previews the parsed list', async () => {
    const page: Page = await render();
    await page.click('.btn--import');

    await page.type('.modal__textarea', IMPORT_TEXT);

    expect(page.query('.modal__preview-label').textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Detected 2 fragrances',
    );
    expect(
      page.queryAll('.modal__preview-item').map((i) => i.textContent!.replace(/\s+/g, ' ').trim()),
    ).toEqual(['1) Amouage Outlands ✅👍', '2) Memo African Leather ❔']);
    expect(confirmButton(page).disabled).toBe(false);
    expect(confirmButton(page).textContent!.trim()).toBe('Replace List (2 items)');
  });

  it('previews at most five items', async () => {
    const page: Page = await render();
    await page.click('.btn--import');

    await page.type(
      '.modal__textarea',
      Array.from({ length: 8 }, (_, i) => `${i + 1}) Fragrance ${i + 1}`).join('\n'),
    );

    const items = page.queryAll('.modal__preview-item');
    expect(items).toHaveLength(6);
    expect(items[5].textContent!.trim()).toBe('...and 3 more');
  });

  it('keeps import disabled when nothing can be parsed', async () => {
    const page: Page = await render();
    await page.click('.btn--import');

    await page.type('.modal__textarea', 'just some text');

    expect(page.exists('.modal__preview')).toBe(false);
    expect(confirmButton(page).disabled).toBe(true);
  });

  it('keeps the original collection if the backup cannot be written', async () => {
    const page: Page = await render();
    await page.click('.btn--import');
    await page.type('.modal__textarea', IMPORT_TEXT);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    try {
      await page.click(confirmButton(page));
      expect(page.names()).toEqual(SAMPLE.map((item) => item.name));
      expect(page.query('[role="alert"]').textContent).toContain('Import cancelled');
    } finally {
      write.mockRestore();
    }
  });

  it('replaces the whole list on confirm', async () => {
    const page: Page = await render();
    const before: string | null = localStorage.getItem(STORAGE_KEY);
    await page.click('.btn--import');
    await page.type('.modal__textarea', IMPORT_TEXT);

    await page.click(confirmButton(page));

    expect(page.exists('.modal')).toBe(false);
    expect(localStorage.getItem('fragrance-app.before-import.v1')).toBe(before);
    expect(page.names()).toEqual(['Amouage Outlands', 'Memo African Leather']);
    expect(savedItems()).toEqual([
      { name: 'Amouage Outlands', status: 'enjoy', grandmaStatus: 'liked' },
      { name: 'Memo African Leather', status: null, grandmaStatus: 'unknown' },
    ]);
  });

  it.each([
    ['the Cancel button', '.btn--cancel'],
    ['the close button', '.modal__close'],
    ['a click on the backdrop', '.modal-backdrop'],
  ])('closes without changes via %s', async (_, selector) => {
    const page: Page = await render();
    await page.click('.btn--import');
    await page.type('.modal__textarea', IMPORT_TEXT);

    await page.click(selector);

    expect(page.exists('.modal')).toBe(false);
    expect(page.names()).toEqual(SAMPLE.map((f) => f.name));
  });

  it('stays open when clicking inside the dialog', async () => {
    const page: Page = await render();
    await page.click('.btn--import');

    await page.click('.modal__hint');

    expect(page.exists('.modal')).toBe(true);
  });

  it('starts with a clean dialog when reopened', async () => {
    const page: Page = await render();
    await page.click('.btn--import');
    await page.type('.modal__textarea', IMPORT_TEXT);
    await page.click('.btn--cancel');

    await page.click('.btn--import');

    expect(page.query<HTMLTextAreaElement>('.modal__textarea').value).toBe('');
    expect(page.exists('.modal__preview')).toBe(false);
  });

  it('cancels an open rename', async () => {
    const page: Page = await render();
    await page.click(page.query('.frag-row__edit', page.row('Xerjoff Naxos')));

    await page.click('.btn--import');

    expect(page.exists('.frag-row__input')).toBe(false);
  });

  describe('from a backup file', () => {
    const BACKUP_ITEMS: FragranceData[] = [
      { name: 'Amouage Outlands', status: 'enjoy', grandmaStatus: 'liked' },
      { name: 'Memo African Leather', status: null, grandmaStatus: 'unknown' },
      { name: 'Nishane Hacivat', status: 'dislike', grandmaStatus: 'indifferent' },
    ];

    const legacyFile: string = JSON.stringify({
      app: 'fragrance-collection',
      version: 2,
      items: BACKUP_ITEMS,
    });
    const pairsKey: string = 'fragrance-app.pairs.v1';
    const timesKey: string = 'fragrance-app.compared.v1';
    const history: ComparisonHistory = {
      lastCompared: { a: 123, b: 123 },
      pairs: [{ first: 'a', second: 'b', firstWins: 3, secondWins: 1, ties: 2, lastCompared: 123 }],
    };
    const original: Fragrance[] = [
      { id: 'a', ...SAMPLE[0] },
      { id: 'b', ...SAMPLE[1] },
    ];

    async function chooseFile(page: Page, content: string, name: string): Promise<void> {
      const input = page.query<HTMLInputElement>('.modal__file-input');
      const file = new File([content], name, { type: 'application/json' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      // Reading the file is async; wait until the dialog shows the outcome.
      await vi.waitFor(async () => {
        await page.fixture.whenStable();
        expect(page.exists('.modal__preview') || page.exists('.modal__error')).toBe(true);
      });
    }

    it('restores a v3 file over another collection, then updates the same pair after reload', async () => {
      const page: Page = await render();
      const items: Fragrance[] = [...original].reverse();
      await page.click('.btn--import');
      await chooseFile(page, createBackup(items, history), 'ranking.json');
      expect(confirmButton(page).textContent).toContain('Replace List and Refine History');
      await page.click(confirmButton(page));
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(items);
      expect(JSON.parse(localStorage.getItem(timesKey)!)).toEqual(history.lastCompared);
      expect(JSON.parse(localStorage.getItem(pairsKey)!)).toEqual(history.pairs);
      const fresh: Page = await reload();
      await fresh.click('.btn--refine');
      await fresh.click('.refine__same');
      await fresh.click('.refine__apply');
      expect(JSON.parse(localStorage.getItem(pairsKey)!)).toEqual([
        expect.objectContaining({ first: 'a', second: 'b', firstWins: 3, secondWins: 1, ties: 3 }),
      ]);
    });

    it('keeps uniquely matched IDs and comparisons on a v2 reimport and backs up prior history', async () => {
      seed(original);
      localStorage.setItem(pairsKey, JSON.stringify(history.pairs));
      localStorage.setItem(timesKey, JSON.stringify(history.lastCompared));
      const page: Page = await render();
      await page.click('.btn--import');
      await chooseFile(
        page,
        JSON.stringify({ version: 2, items: [SAMPLE[1], SAMPLE[0]] }),
        'old.json',
      );
      await page.click(confirmButton(page));
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual([...original].reverse());
      expect(JSON.parse(localStorage.getItem(pairsKey)!)).toEqual(history.pairs);
      expect(readBackup(localStorage.getItem('fragrance-app.before-import.v1')!)).toEqual({
        ok: true,
        items: original,
        comparisons: history,
      });
    });

    it.each([false, true])(
      'rolls back a failed import (previous history: %s)',
      async (hasHistory) => {
        if (hasHistory) {
          seed(original);
          localStorage.setItem(pairsKey, JSON.stringify(history.pairs));
          localStorage.setItem(timesKey, JSON.stringify(history.lastCompared));
        }
        const page: Page = await render();
        const before: string | null = localStorage.getItem(STORAGE_KEY);
        await page.click('.btn--import');
        const incoming: Fragrance[] = [...original].reverse();
        await chooseFile(
          page,
          createBackup(incoming, { pairs: [], lastCompared: {} }),
          'ranking.json',
        );
        const set: typeof Storage.prototype.setItem = Storage.prototype.setItem;
        const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
          this: Storage,
          key: string,
          value: string,
        ): void {
          if (key === STORAGE_KEY) {
            throw new DOMException('Full', 'QuotaExceededError');
          }
          set.call(this, key, value);
        });
        try {
          await page.click(confirmButton(page));
          expect(page.query('[role="alert"]').textContent).toContain('Import cancelled');
          expect(localStorage.getItem(STORAGE_KEY)).toEqual(before);
          expect(localStorage.getItem(pairsKey)).toBe(
            hasHistory ? JSON.stringify(history.pairs) : null,
          );
          expect(localStorage.getItem(timesKey)).toBe(
            hasHistory ? JSON.stringify(history.lastCompared) : null,
          );
          expect(localStorage.getItem('fragrance-app.before-import.v1')).toBeNull();
          expect(page.names()).toEqual((hasHistory ? original : SAMPLE).map((item) => item.name));
        } finally {
          write.mockRestore();
        }
      },
    );

    it('ignores a late file read after switching to pasted text', async () => {
      const page: Page = await render();
      await page.click('.btn--import');
      const input: HTMLInputElement = page.query<HTMLInputElement>('.modal__file-input');
      const file: File = new File([], 'old.json');
      let complete!: (content: string) => void;
      const pending: Promise<string> = new Promise((resolve) => {
        complete = resolve;
      });
      vi.spyOn(file, 'text').mockReturnValue(pending);
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await page.type('.modal__textarea', IMPORT_TEXT);
      complete(legacyFile);
      await pending;
      await page.fixture.whenStable();
      expect(confirmButton(page).textContent!.trim()).toBe('Replace List (2 items)');
    });

    it('previews and restores the backup', async () => {
      const page: Page = await render();
      await page.click('.btn--import');

      await chooseFile(page, legacyFile, 'fragrances-2026-09-30.json');

      expect(page.query('.modal__preview-label').textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Detected 3 fragrances in fragrances-2026-09-30.json',
      );
      await page.click(confirmButton(page));

      expect(page.exists('.modal')).toBe(false);
      expect(page.names()).toEqual(BACKUP_ITEMS.map((f) => f.name));
      expect(savedItems()).toEqual(BACKUP_ITEMS);
    });

    it('explains why a file cannot be restored and keeps import disabled', async () => {
      const page: Page = await render();
      await page.click('.btn--import');

      await chooseFile(page, '{oops', 'notes.json');

      expect(page.query('.modal__error').textContent!.trim()).toBe(
        'notes.json: This file is not valid JSON.',
      );
      expect(confirmButton(page).disabled).toBe(true);
    });

    it('switches back to the pasted text when typing', async () => {
      const page: Page = await render();
      await page.click('.btn--import');
      await chooseFile(page, legacyFile, 'fragrances-2026-09-30.json');

      await page.type('.modal__textarea', IMPORT_TEXT);

      expect(confirmButton(page).textContent!.trim()).toBe('Replace List (2 items)');
    });
  });
});
