import { DatePipe } from '@angular/common';
import {
  Component,
  InputSignal,
  Signal,
  WritableSignal,
  computed,
  input,
  signal,
} from '@angular/core';
import { PairStats } from '../fragrance/fragrance.comparisons';
import { Fragrance } from '../fragrance/fragrance.model';

@Component({
  selector: 'app-pair-history',
  imports: [DatePipe],
  templateUrl: './pair-history.html',
  styleUrl: './pair-history.scss',
})
export class PairHistory {
  public readonly pairs: InputSignal<readonly PairStats[]> = input.required<readonly PairStats[]>();
  public readonly byId: InputSignal<ReadonlyMap<string, Fragrance>> =
    input.required<ReadonlyMap<string, Fragrance>>();

  protected readonly query: WritableSignal<string> = signal('');
  protected readonly limit: WritableSignal<number> = signal(50);
  private readonly sorted: Signal<PairStats[]> = computed(() =>
    [...this.pairs()].sort((a, b) => b.lastCompared - a.lastCompared),
  );
  protected readonly matches: Signal<PairStats[]> = computed(() => {
    const query: string = this.query().trim().toLowerCase();
    return this.sorted().filter(({ first, second }) =>
      [first, second].some((id) => this.byId().get(id)!.name.toLowerCase().includes(query)),
    );
  });
}
