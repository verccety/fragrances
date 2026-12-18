import { Injectable, inject } from '@angular/core';
import { FragranceStore } from './fragrance.store';
import { FragranceStorage } from './fragrance.storage';
import { Comparison, ComparisonHistory, recordPairs } from './fragrance.comparisons';

@Injectable({ providedIn: 'root' })
export class ComparisonLog {
  private readonly store: FragranceStore = inject(FragranceStore);
  private readonly storage: FragranceStorage = inject(FragranceStorage);

  public snapshot(): ComparisonHistory {
    return this.storage.history(this.store.items());
  }

  public record(votes: readonly Comparison[], now: number = Date.now()): void {
    if (!votes.length) {
      return;
    }
    const previous: ComparisonHistory = this.snapshot();
    const lastCompared: Record<string, number> = Object.assign(
      Object.create(null),
      previous.lastCompared,
    );
    for (const { upper, lower } of votes) {
      lastCompared[upper] = lastCompared[lower] = now;
    }
    this.storage.saveHistory({ lastCompared, pairs: recordPairs(previous.pairs, votes, now) });
  }
}
