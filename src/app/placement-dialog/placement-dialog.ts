import { Component, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { Fragrance, FragranceSelection } from '../fragrance/fragrance.model';
import {
  PlacementAnswer,
  PlacementSearch,
  answerPlacement,
  startPlacement,
  typicalPlacementQuestions,
} from '../fragrance/fragrance.placement';
import { tierChange } from '../fragrance/fragrance.tiers';
import { ComparisonCard } from '../comparison-card/comparison-card';

/**
 * Finds where a fragrance belongs by asking which of two fragrances is liked more,
 * then shows the new rank for confirmation. The ranking is not touched until applied.
 */
@Component({
  selector: 'app-placement-dialog',
  imports: [DialogFrame, ComparisonCard],
  templateUrl: './placement-dialog.html',
  styleUrl: './placement-dialog.scss',
})
export class PlacementDialog {
  protected readonly dialog: DialogRef<number> = inject(DialogRef);
  private readonly data: FragranceSelection = inject(DIALOG_DATA);
  protected readonly fragrance: Fragrance = this.data.fragrance;
  private readonly ranking: readonly Fragrance[] = this.data.ranking;
  private readonly others: Fragrance[] = this.ranking.filter(
    (item) => item.id !== this.fragrance.id,
  );
  private readonly search: WritableSignal<PlacementSearch> = signal(
    startPlacement(this.others.length),
  );
  protected readonly history: WritableSignal<PlacementSearch[]> = signal([]);
  protected readonly currentRank: number = this.ranking.indexOf(this.fragrance) + 1;
  protected readonly newRank: Signal<number | null> = computed(() => {
    const result: number | null = this.search().result;
    return result === null ? null : result + 1;
  });
  protected readonly tierMove: Signal<string | null> = computed(() => {
    const newRank: number | null = this.newRank();
    return newRank === null ? null : tierChange(this.currentRank, newRank);
  });
  protected readonly opponent: Signal<{ item: Fragrance; rank: number } | null> = computed(() => {
    const index: number | null = this.search().opponent;
    if (index === null) {
      return null;
    }
    const item: Fragrance = this.others[index];
    return { item, rank: this.ranking.indexOf(item) + 1 };
  });
  protected readonly questionNumber: Signal<number> = computed(() => this.history().length + 1);
  /** Shown as "of ~N"; never below the current question, as searches can run a little long. */
  protected readonly typicalQuestions: Signal<number> = computed(() =>
    Math.max(typicalPlacementQuestions(this.others.length), this.questionNumber()),
  );

  protected answer(answer: PlacementAnswer): void {
    this.history.update((history) => [...history, this.search()]);
    this.search.set(answerPlacement(this.search(), answer));
  }

  protected back(): void {
    const history: PlacementSearch[] = this.history();
    if (history.length === 0) {
      return;
    }
    this.search.set(history[history.length - 1]);
    this.history.set(history.slice(0, -1));
  }

  protected apply(): void {
    const result: number | null = this.search().result;
    if (result !== null) {
      this.dialog.close(result);
    }
  }

  protected onArrow(side: 'left' | 'right'): void {
    if (this.opponent()) {
      this.answer(side === 'left' ? 'better' : 'worse');
    }
  }
}
