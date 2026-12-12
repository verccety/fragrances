import {
  Component,
  Signal,
  WritableSignal,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';
import { Fragrance } from './fragrance/fragrance.model';
import { TierId, tierForRank, tierStartingAt } from './fragrance/fragrance.tiers';
import {
  EMPTY_FILTER,
  FragranceFilter,
  isFilterActive,
  matchesFilter,
} from './fragrance/fragrance.filter';
import { collapseLines } from './fragrance/fragrance.lines';
import { FragranceStore } from './fragrance/fragrance.store';
import { DialogRequest, FragranceDialogs } from './fragrance-dialogs';
import { FragranceRow } from './fragrance-row/fragrance-row';
import { FragranceStats } from './fragrance-stats/fragrance-stats';
import { FragranceControls } from './fragrance-controls/fragrance-controls';
import { FragranceFilters } from './fragrance-filters/fragrance-filters';
import { FragranceExport } from './fragrance-export/fragrance-export';

interface RankedItem {
  item: Fragrance;
  rank: number;
  hiddenCount: number;
  tier: TierId;
  tierLabel: string | null;
}

@Component({
  selector: 'app-root',
  imports: [
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    FragranceRow,
    FragranceStats,
    FragranceControls,
    FragranceFilters,
    FragranceExport,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly dialogs: FragranceDialogs = inject(FragranceDialogs);
  protected readonly store: FragranceStore = inject(FragranceStore);
  protected readonly filter: WritableSignal<FragranceFilter> = signal(EMPTY_FILTER);
  protected readonly onePerLine: WritableSignal<boolean> = signal(false);
  private readonly isFiltering: Signal<boolean> = computed(() => isFilterActive(this.filter()));

  private readonly ranking: Signal<RankedItem[]> = computed(() => {
    const items: readonly Fragrance[] = this.store.items();
    const rows: { item: Fragrance; hiddenCount: number }[] = this.onePerLine()
      ? collapseLines(items)
      : items.map((item) => ({ item, hiddenCount: 0 }));
    const filtered: boolean = this.isFiltering();
    return rows.map(({ item, hiddenCount }, index) => ({
      item,
      hiddenCount,
      rank: index + 1,
      tier: tierForRank(index + 1).id,
      tierLabel: filtered ? null : (tierStartingAt(index + 1)?.label ?? null),
    }));
  });

  protected readonly visibleItems: Signal<RankedItem[]> = computed(() => {
    const filter: FragranceFilter = this.filter();
    return this.ranking().filter(({ item }) => matchesFilter(item, filter));
  });

  protected readonly editingId: WritableSignal<string | null> = linkedSignal<
    RankedItem[],
    string | null
  >({
    source: this.visibleItems,
    computation: (rows, previous) => {
      const id: string | null = previous?.value ?? null;
      return id && rows.some(({ item }) => item.id === id) ? id : null;
    },
  });
  protected readonly isRenaming: Signal<boolean> = computed(() => this.editingId() !== null);
  protected readonly canDrag: Signal<boolean> = computed(
    () => !this.isFiltering() && !this.onePerLine() && !this.isRenaming(),
  );

  public onDrop(
    event: Pick<CdkDragDrop<readonly Fragrance[]>, 'previousIndex' | 'currentIndex'>,
  ): void {
    this.store.move(event.previousIndex, event.currentIndex);
  }

  protected rename(id: string, name: string): void {
    this.store.rename(id, name);
    this.editingId.set(null);
  }

  protected openDialog(request: DialogRequest): void {
    this.editingId.set(null);
    this.dialogs.open(request);
  }
}
