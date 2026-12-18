import {
  Injectable,
  Signal,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { moveItemInArray } from '@angular/cdk/drag-drop';
import {
  Fragrance,
  FragranceStatus,
  GrandmaStatus,
  createFragrance,
  nextGrandmaStatus,
  nextStatus,
} from './fragrance.model';
import { CollectionImport, createBackup, matchLegacyItems } from './fragrance.backup';
import { ComparisonHistory, filterHistory } from './fragrance.comparisons';
import { RefineProgress } from './fragrance.refine-progress';
import { FragranceStorage } from './fragrance.storage';

export interface CollectionStats {
  total: number;
  personal: ReadonlyMap<FragranceStatus, number>;
  grandma: ReadonlyMap<GrandmaStatus, number>;
}

@Injectable({ providedIn: 'root' })
export class FragranceStore {
  private readonly progress: RefineProgress = inject(RefineProgress);
  private readonly storage: FragranceStorage = inject(FragranceStorage);
  private readonly state: WritableSignal<Fragrance[]> = signal(this.storage.load());

  public readonly items: Signal<readonly Fragrance[]> = this.state.asReadonly();
  public readonly storageError: Signal<string | null> = this.storage.error;
  public readonly stats: Signal<CollectionStats> = computed(() => {
    const all: Fragrance[] = this.state();
    const personal: Map<FragranceStatus, number> = new Map();
    const grandma: Map<GrandmaStatus, number> = new Map();
    for (const { status, grandmaStatus } of all) {
      personal.set(status, (personal.get(status) ?? 0) + 1);
      grandma.set(grandmaStatus, (grandma.get(grandmaStatus) ?? 0) + 1);
    }
    return { total: all.length, personal, grandma };
  });

  constructor() {
    effect(() => this.storage.save(this.state()));
  }

  public add(name: string): void {
    const trimmed: string = name.trim();
    if (!trimmed) {
      return;
    }
    this.state.update((items) => [
      ...items,
      createFragrance({ name: trimmed, status: null, grandmaStatus: 'unknown' }),
    ]);
  }

  public rename(id: string, name: string): void {
    const trimmed: string = name.trim();
    if (!trimmed) {
      return;
    }
    this.update(id, (item) => ({ ...item, name: trimmed }));
  }

  /** Puts a fragrance into a line, or takes it out with `null` / a blank name. */
  public setLine(id: string, line: string | null): void {
    this.update(id, (item) => createFragrance({ ...item, line: line ?? undefined }, item.id));
  }

  /** Sets lines for several fragrances in one change, keyed by fragrance id. */
  public setLines(lines: ReadonlyMap<string, string>): void {
    this.state.update((items) =>
      items.map((item) => {
        const line: string | undefined = lines.get(item.id);
        return line === undefined ? item : createFragrance({ ...item, line }, item.id);
      }),
    );
  }

  public remove(id: string): void {
    this.state.update((items) => items.filter((item) => item.id !== id));
  }

  public toggleStatus(id: string): void {
    this.update(id, (item) => ({ ...item, status: nextStatus(item.status) }));
  }

  public toggleGrandmaStatus(id: string): void {
    this.update(id, (item) => ({ ...item, grandmaStatus: nextGrandmaStatus(item.grandmaStatus) }));
  }

  /** Moves a fragrance one or more places up (negative offset) or down the ranking. */
  public moveBy(id: string, offset: number): void {
    const from: number = this.state().findIndex((item) => item.id === id);
    const to: number = from + offset;
    if (from < 0 || to < 0 || to >= this.state().length) {
      return;
    }
    this.move(from, to);
  }

  /** Moves a fragrance to `index` in the ranking (0 is the top). */
  public moveTo(id: string, index: number): void {
    const from: number = this.state().findIndex((item) => item.id === id);
    if (from < 0) {
      return;
    }
    this.move(from, index);
  }

  public move(fromIndex: number, toIndex: number): void {
    const current: Fragrance[] = this.state();
    const next: Fragrance[] = [...current];
    moveItemInArray(next, fromIndex, toIndex);
    if (next.some((item, index) => item !== current[index])) {
      this.state.set(next);
      this.progress.manualOrder(next);
    }
  }

  /** Puts fragrances in the given id order; any not listed keep their order at the end. */
  public reorder(ids: readonly string[]): void {
    this.state.update((items) => {
      const byId: Map<string, Fragrance> = new Map(items.map((item) => [item.id, item]));
      const listed: Set<string> = new Set(ids);
      return [
        ...ids.map((id) => byId.get(id)).filter((item) => item !== undefined),
        ...items.filter((item) => !listed.has(item.id)),
      ];
    });
  }

  public replaceAll(collection: CollectionImport): void {
    const current: readonly Fragrance[] = this.state();
    const history: ComparisonHistory = this.storage.history(current);
    const items: Fragrance[] = collection.comparisons
      ? collection.items
      : matchLegacyItems(collection.items, current);
    const comparisons: ComparisonHistory =
      collection.comparisons ??
      filterHistory(new Set(items.map((item) => item.id)), history.lastCompared, history.pairs);
    const recovery: string | undefined =
      history.pairs.length || Object.keys(history.lastCompared).length
        ? createBackup(current, history)
        : undefined;
    if (this.storage.restore(items, comparisons, recovery)) {
      this.state.set(items);
      this.progress.manualOrder(items);
    }
  }

  private update(id: string, change: (item: Fragrance) => Fragrance): void {
    this.state.update((items) => items.map((item) => (item.id === id ? change(item) : item)));
  }
}
