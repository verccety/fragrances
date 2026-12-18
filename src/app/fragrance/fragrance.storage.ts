import { Injectable, Signal, WritableSignal, computed, signal } from '@angular/core';
import { ComparisonHistory, filterHistory } from './fragrance.comparisons';
import { INITIAL_FRAGRANCES } from './fragrance.data';
import { Fragrance, FragranceData, createFragrance, toFragranceData } from './fragrance.model';

const TIMES_KEY: string = 'fragrance-app.compared.v1';
const PAIRS_KEY: string = 'fragrance-app.pairs.v1';
const STORAGE_KEY: string = 'fragrance-app.items.v1';
const BACKUP_KEY: string = 'fragrance-app.before-import.v1';

@Injectable({ providedIn: 'root' })
export class FragranceStorage {
  private readonly failure: WritableSignal<string | null> = signal(null);
  private lastSaved: string | null = null;
  private readonly unsavedHistory: WritableSignal<ComparisonHistory | null> = signal(null);
  private blocked: boolean = false;

  public readonly error: Signal<string | null> = computed(
    () =>
      this.failure() ??
      (this.unsavedHistory()
        ? 'Refine answers could not be saved. Download a backup before leaving this page.'
        : null),
  );

  public load(): Fragrance[] {
    this.blocked = false;
    this.failure.set(null);
    try {
      this.lastSaved = localStorage.getItem(STORAGE_KEY);
      return this.lastSaved === null ? defaultFragrances() : parseFragrances(this.lastSaved);
    } catch {
      this.blocked = true;
      this.failure.set(
        'Could not load the collection. Showing defaults. Import a backup to resume saving.',
      );
      return defaultFragrances();
    }
  }

  public history(items: readonly Fragrance[]): ComparisonHistory {
    const pending: ComparisonHistory | null = this.unsavedHistory();
    return filterHistory(
      new Set(items.map((item) => item.id)),
      pending?.lastCompared ?? read(TIMES_KEY),
      pending?.pairs ?? read(PAIRS_KEY),
    );
  }

  public saveHistory(history: ComparisonHistory): void {
    try {
      if (this.blocked || !this.isCurrent()) {
        this.unsavedHistory.set(history);
        return;
      }
      writeTogether(historyEntries(history));
      this.unsavedHistory.set(null);
    } catch {
      this.unsavedHistory.set(history);
    }
  }

  public restore(
    items: readonly Fragrance[],
    history: ComparisonHistory,
    recovery?: string,
  ): boolean {
    try {
      if (!this.isCurrent()) {
        return false;
      }
      const raw: string = JSON.stringify(items);
      const entries: [string, string][] = historyEntries(history);
      if (this.lastSaved !== null) {
        const previous: string = this.blocked ? this.lastSaved : (recovery ?? this.lastSaved);
        entries.unshift([BACKUP_KEY, previous]);
      }
      entries.push([STORAGE_KEY, raw]);
      writeTogether(entries);
      this.lastSaved = raw;
      this.unsavedHistory.set(null);
      this.blocked = false;
      this.failure.set(null);
      return true;
    } catch {
      this.failure.set('Import cancelled. Could not save the collection and Refine history.');
      return false;
    }
  }

  public save(items: readonly Fragrance[]): void {
    if (this.blocked) {
      return;
    }
    try {
      if (!this.isCurrent()) {
        return;
      }
      const raw: string = JSON.stringify(items);
      if (raw !== this.lastSaved) {
        localStorage.setItem(STORAGE_KEY, raw);
        this.lastSaved = raw;
      }
      this.failure.set(null);
    } catch {
      this.failure.set('Changes could not be saved. Download a backup before leaving this page.');
    }
  }

  private isCurrent(): boolean {
    if (localStorage.getItem(STORAGE_KEY) === this.lastSaved) {
      return true;
    }
    this.failure.set(
      'Collection changed in another tab. Download a backup of your changes before reloading.',
    );
    return false;
  }
}

function defaultFragrances(): Fragrance[] {
  return INITIAL_FRAGRANCES.map((data) => createFragrance(data));
}

function parseFragrances(raw: string): Fragrance[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid collection');
  }

  const ids: Set<string> = new Set();
  const items: Fragrance[] = [];
  for (const entry of parsed) {
    const data: FragranceData | null = toFragranceData(entry);
    if (!data) {
      continue;
    }
    const id: unknown = (entry as Record<string, unknown>)['id'];
    const validId: string | undefined =
      typeof id === 'string' && id.trim() && !ids.has(id) ? id : undefined;
    const item: Fragrance = createFragrance(data, validId);
    ids.add(item.id);
    items.push(item);
  }
  if (parsed.length && !items.length) {
    throw new Error('No readable items');
  }
  return items;
}

function historyEntries(history: ComparisonHistory): [string, string][] {
  return [
    [PAIRS_KEY, JSON.stringify(history.pairs)],
    [TIMES_KEY, JSON.stringify(history.lastCompared)],
  ];
}

// У localStorage нет транзакций. При ошибке откатываем только уже записанные ключи.
function writeTogether(entries: [string, string][]): void {
  const written: [string, string | null][] = [];
  try {
    for (const [key, value] of entries) {
      const previous: string | null = localStorage.getItem(key);
      if (previous !== value) {
        localStorage.setItem(key, value);
        written.push([key, previous]);
      }
    }
  } catch (error) {
    for (const [key, previous] of written.reverse()) {
      if (previous === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, previous);
      }
    }
    throw error;
  }
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
