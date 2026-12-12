import { TestBed } from '@angular/core/testing';
import { Fragrance } from './fragrance.model';
import { FragranceStorage } from './fragrance.storage';

const KEY: string = 'fragrance-app.items.v1';

describe('FragranceStorage', () => {
  let storage: FragranceStorage;

  beforeEach(() => {
    localStorage.clear();
    storage = TestBed.inject(FragranceStorage);
  });

  it('repairs duplicate IDs without losing either item', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { name: 'A', id: 'a' },
        { name: 'B', id: 'a' },
      ]),
    );
    const items: Fragrance[] = storage.load();
    expect(items.map((item) => item.name)).toEqual(['A', 'B']);
    expect(items[0].id).toBe('a');
    expect(items[1].id).not.toBe('a');
  });

  it('keeps a different version written by another tab', () => {
    const items: Fragrance[] = storage.load();
    localStorage.setItem(KEY, '[]');
    storage.save(items);
    expect(localStorage.getItem(KEY)).toBe('[]');
    expect(storage.error()).toContain('another tab');
  });

  it('reports a failed write and clears the warning after a successful retry', () => {
    storage.load();
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    try {
      storage.save([]);
      expect(storage.error()).toContain('could not be saved');
      expect(localStorage.getItem(KEY)).toBeNull();
    } finally {
      write.mockRestore();
    }
    storage.save([]);
    expect(localStorage.getItem(KEY)).toBe('[]');
    expect(storage.error()).toBeNull();
  });

  it('preserves unreadable data until an explicit import and keeps a recovery copy', () => {
    localStorage.setItem(KEY, '{broken');
    storage.save(storage.load());
    expect(localStorage.getItem(KEY)).toBe('{broken');
    storage.backupBeforeImport();
    storage.save([]);
    expect(localStorage.getItem('fragrance-app.before-import.v1')).toBe('{broken');
    expect(localStorage.getItem(KEY)).toBe('[]');
    expect(storage.error()).toBeNull();
  });
});
