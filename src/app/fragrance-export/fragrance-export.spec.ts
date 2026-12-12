import { Page, SAMPLE, render, seed, setupApp } from '../app.testing';
import { readBackup } from '../fragrance/fragrance.backup';
import { formatList } from '../fragrance/fragrance.format';

beforeEach(setupApp);

describe('export', () => {
  beforeEach(() => seed(SAMPLE));

  it('shows the formatted list and keeps it up to date', async () => {
    const page: Page = await render();

    expect(page.exportText()).toBe(formatList(SAMPLE));

    await page.click(page.query('.frag-row__delete', page.row('Creed Aventus')));

    expect(page.exportText()).toBe(formatList(SAMPLE.slice(1)));
  });

  it('copies the list to the clipboard and confirms for two seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const page: Page = await render();
    vi.useFakeTimers();

    try {
      page.query('.btn--copy').click();
      await vi.advanceTimersByTimeAsync(0);
      page.fixture.detectChanges();

      expect(writeText).toHaveBeenCalledWith(formatList(SAMPLE));
      expect(page.query('.btn--copy').textContent!.trim()).toBe('Copied ✓');

      await vi.advanceTimersByTimeAsync(2000);
      page.fixture.detectChanges();

      expect(page.query('.btn--copy').textContent!.trim()).toBe('Copy to Clipboard');
    } finally {
      vi.useRealTimers();
    }
  });
  it('offers manual copying when clipboard access fails', async () => {
    const clipboard: Pick<Clipboard, 'writeText'> = {
      writeText: () => Promise.reject(new Error('Permission denied')),
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    const page: Page = await render();
    await page.click('.btn--copy');
    expect(page.query('[role="alert"]').textContent).toContain('copy it manually');
    expect(page.exportText()).toBe(formatList(SAMPLE));
  });

  it('downloads the whole list as a dated JSON backup', async () => {
    // jsdom implements neither object URLs nor navigation on link clicks.
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:backup');
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const page: Page = await render();

    try {
      await page.click('.btn--backup');

      const link = click.mock.contexts[0] as HTMLAnchorElement;
      expect(link.download).toMatch(/^fragrances-\d{4}-\d{2}-\d{2}\.json$/);
      expect(link.href).toBe('blob:backup');
      expect(readBackup(await createObjectURL.mock.calls[0][0].text())).toEqual({
        ok: true,
        items: SAMPLE,
      });
    } finally {
      click.mockRestore();
    }
  });
});
