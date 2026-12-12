import { Component, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { Fragrance } from '../fragrance/fragrance.model';
import {
  ComparisonTimes,
  RefineAnswer,
  RefinePair,
  RefineSession,
  answerRefine,
  refineMoves,
  startRefine,
} from '../fragrance/fragrance.refine';
import { tierChange } from '../fragrance/fragrance.tiers';
import { ComparisonCard } from '../comparison-card/comparison-card';

interface Move {
  id: string;
  item: Fragrance;
  from: number;
  to: number;
  tierMove: string | null;
}

interface Card {
  item: Fragrance;
  answer: 'upper' | 'lower';
}

type CardPair = Record<'left' | 'right', Card>;

export interface RefineData {
  ranking: readonly Fragrance[];
  lastCompared: ComparisonTimes;
}

export interface RefineResult {
  order: string[];
  compared: string[];
}

/**
 * Asks "which do you like more?" about pairs of already ranked fragrances for as long as
 * wanted, then shows what moved. The ranking is not touched until the result is applied.
 */
@Component({
  selector: 'app-refine-dialog',
  imports: [DialogFrame, ComparisonCard],
  templateUrl: './refine-dialog.html',
  styleUrl: './refine-dialog.scss',
})
export class RefineDialog {
  protected readonly dialog: DialogRef<RefineResult> = inject(DialogRef);
  private readonly data: RefineData = inject(DIALOG_DATA);
  private readonly byId: Map<string, Fragrance> = new Map(
    this.data.ranking.map((item) => [item.id, item]),
  );
  protected readonly session: WritableSignal<RefineSession> = signal(
    startRefine(
      this.data.ranking.map((item) => item.id),
      this.data.lastCompared,
    ),
  );
  protected readonly history: WritableSignal<RefineSession[]> = signal([]);
  protected readonly summaryRequested: WritableSignal<boolean> = signal(false);

  protected readonly showSummary: Signal<boolean> = computed(
    () => this.summaryRequested() || this.session().current === null,
  );
  protected readonly cards: Signal<CardPair | null> = computed(() => {
    const pair: RefinePair | null = this.session().current;
    if (!pair) {
      return null;
    }
    const upper: Card = { item: this.byId.get(pair.upper)!, answer: 'upper' };
    const lower: Card = { item: this.byId.get(pair.lower)!, answer: 'lower' };
    return pair.upperOnLeft ? { left: upper, right: lower } : { left: lower, right: upper };
  });
  protected readonly moves: Signal<Move[]> = computed(() =>
    refineMoves(this.session()).map((move) => ({
      ...move,
      item: this.byId.get(move.id)!,
      tierMove: tierChange(move.from, move.to),
    })),
  );

  protected answer(answer: RefineAnswer): void {
    this.history.update((history) => [...history, this.session()]);
    this.session.set(answerRefine(this.session(), answer, this.data.lastCompared));
  }

  protected back(): void {
    const history: RefineSession[] = this.history();
    if (history.length === 0) {
      return;
    }
    this.session.set(history[history.length - 1]);
    this.history.set(history.slice(0, -1));
    this.summaryRequested.set(false);
  }

  protected finish(): void {
    const { draft, compared } = this.session();
    this.dialog.close({ order: [...draft], compared: [...compared] });
  }

  protected onArrow(side: 'left' | 'right'): void {
    const cards: CardPair | null = this.cards();
    if (cards && !this.showSummary()) {
      this.answer(cards[side].answer);
    }
  }
}
