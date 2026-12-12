import { Injectable, inject } from '@angular/core';
import { FragranceStore } from './fragrance.store';
import {
  Comparison,
  ComparisonHistory,
  PairStats,
  recordPairs,
  totalAnswers,
} from './fragrance.comparisons';

const TIMES_KEY: string = 'fragrance-app.compared.v1';
const PAIRS_KEY: string = 'fragrance-app.pairs.v1';

@Injectable({ providedIn: 'root' })
export class ComparisonLog {
  private readonly store: FragranceStore = inject(FragranceStore);
  private unsaved: ComparisonHistory | null = null;

  public snapshot(): ComparisonHistory {
    const known: Set<string> = new Set(this.store.items().map((item) => item.id));
    const times: unknown = this.unsaved?.lastCompared ?? read(TIMES_KEY);
    const pairs: unknown = this.unsaved?.pairs ?? read(PAIRS_KEY);
    return {
      lastCompared:
        times && typeof times === 'object' && !Array.isArray(times)
          ? Object.fromEntries(
              Object.entries(times).filter(([id, time]) => known.has(id) && isTime(time)),
            )
          : {},
      pairs: Array.isArray(pairs)
        ? pairs.filter(isPair).filter((pair) => known.has(pair.first) && known.has(pair.second))
        : [],
    };
  }

  public record(votes: readonly Comparison[], now: number = Date.now()): void {
    if (!votes.length) {
      return;
    }
    const previous: ComparisonHistory = this.snapshot();
    const lastCompared: Record<string, number> = { ...previous.lastCompared };
    for (const { upper, lower } of votes) {
      lastCompared[upper] = lastCompared[lower] = now;
    }
    const pairs: PairStats[] = recordPairs(previous.pairs, votes, now);
    try {
      localStorage.setItem(PAIRS_KEY, JSON.stringify(pairs));
      localStorage.setItem(TIMES_KEY, JSON.stringify(lastCompared));
      this.unsaved = null;
    } catch {
      this.unsaved = { lastCompared, pairs };
    }
  }
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && Number.isFinite(new Date(value).getTime());
}

function isPair(value: unknown): value is PairStats {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const pair: PairStats = value as PairStats;
  return (
    typeof pair.first === 'string' &&
    typeof pair.second === 'string' &&
    pair.first < pair.second &&
    isTime(pair.lastCompared) &&
    [pair.firstWins, pair.secondWins, pair.ties].every(
      (count) => Number.isSafeInteger(count) && count >= 0,
    ) &&
    totalAnswers(pair) > 0
  );
}
