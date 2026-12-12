import {
  Component,
  InputSignal,
  ModelSignal,
  OutputEmitterRef,
  Signal,
  computed,
  input,
  model,
  output,
} from '@angular/core';
import {
  FragranceStatus,
  GrandmaStatus,
  GRANDMA_STATUSES,
  PERSONAL_STATUSES,
} from '../fragrance/fragrance.model';
import { FragranceFilter, toggleValue } from '../fragrance/fragrance.filter';
import { CollectionStats } from '../fragrance/fragrance.store';

@Component({
  selector: 'app-fragrance-filters',
  templateUrl: './fragrance-filters.html',
  styleUrl: './fragrance-filters.scss',
})
export class FragranceFilters {
  public readonly stats: InputSignal<CollectionStats> = input.required<CollectionStats>();
  public readonly filter: ModelSignal<FragranceFilter> = model.required<FragranceFilter>();
  public readonly onePerLine: ModelSignal<boolean> = model.required<boolean>();
  public readonly suggestLines: OutputEmitterRef<void> = output();

  protected readonly personalStatuses: typeof PERSONAL_STATUSES = PERSONAL_STATUSES;
  protected readonly grandmaStatuses: typeof GRANDMA_STATUSES = GRANDMA_STATUSES;
  protected readonly hasStatusFilter: Signal<boolean> = computed(
    () => this.filter().statuses.length > 0 || this.filter().grandmaStatuses.length > 0,
  );

  protected search(name: string): void {
    this.filter.update((filter) => ({ ...filter, name }));
  }

  protected toggleStatusFilter(status: FragranceStatus): void {
    this.filter.update((filter) => ({ ...filter, statuses: toggleValue(filter.statuses, status) }));
  }

  protected toggleGrandmaFilter(status: GrandmaStatus): void {
    this.filter.update((filter) => ({
      ...filter,
      grandmaStatuses: toggleValue(filter.grandmaStatuses, status),
    }));
  }

  protected clearStatusFilters(): void {
    this.filter.update((filter) => ({ ...filter, statuses: [], grandmaStatuses: [] }));
  }
}
