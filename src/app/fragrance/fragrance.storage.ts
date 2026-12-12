import { Injectable, Signal, WritableSignal, signal } from '@angular/core';
import { INITIAL_FRAGRANCES } from './fragrance.data';
import { Fragrance, FragranceData, createFragrance, toFragranceData } from './fragrance.model';

const STORAGE_KEY: string = 'fragrance-app.items.v1';
const BACKUP_KEY: string = 'fragrance-app.before-import.v1';

@Injectable({ providedIn: 'root' })
export class FragranceStorage {
  private readonly failure: WritableSignal<string | null> = signal(null);
  private lastSaved: string | null = null;
  private blocked: boolean = false;

  public readonly error: Signal<string | null> = this.failure.asReadonly();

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

  public backupBeforeImport(): boolean {
    try {
      if (!this.isCurrent()) {
        return false;
      }
      if (this.lastSaved !== null) {
        localStorage.setItem(BACKUP_KEY, this.lastSaved);
      }
      this.blocked = false;
      return true;
    } catch {
      this.failure.set('Import cancelled. Could not back up the previous collection.');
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
