import {
  Component,
  OnDestroy,
  Signal,
  WritableSignal,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { Fragrance } from '../fragrance/fragrance.model';
import {
  Comparison,
  ComparisonHistory,
  PairStats,
  isClose,
  pairKey,
} from '../fragrance/fragrance.comparisons';
import { PairHistory } from './pair-history';
import {
  RefineAnswer,
  RefinePair,
  RefineSession,
  answerRefine,
  refineMoves,
  startRefine,
} from '../fragrance/fragrance.refine';
import { RefineProgress } from '../fragrance/fragrance.refine-progress';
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
  comparisons: ComparisonHistory;
  followUp?: RefineSession['pending'];
}

export interface RefineResult {
  order: readonly string[];
  votes: readonly Comparison[];
  followUp: RefineSession['pending'];
}

/**
 * Asks "which do you like more?" about pairs of already ranked fragrances for as long as
 * wanted, then shows what moved. The ranking is not touched until the result is applied.
 */
@Component({
  selector: 'app-refine-dialog',
  imports: [DialogFrame, ComparisonCard, PairHistory],
  templateUrl: './refine-dialog.html',
  styleUrl: './refine-dialog.scss',
})
export class RefineDialog implements OnDestroy {
  private readonly progress: RefineProgress = inject(RefineProgress);
  protected readonly dialog: DialogRef<RefineResult> = inject(DialogRef);
  private readonly data: RefineData = inject(DIALOG_DATA);
  protected readonly byId: ReadonlyMap<string, Fragrance> = new Map(
    this.data.ranking.map((item) => [item.id, item]),
  );
  protected readonly session: WritableSignal<RefineSession> = signal(
    startRefine(
      this.data.ranking.map((item) => item.id),
      this.data.comparisons,
      Math.random,
      this.data.followUp,
    ),
  );
  protected readonly savedPairs: readonly PairStats[] = this.data.comparisons.pairs;
  protected readonly showHistory: WritableSignal<boolean> = signal(false);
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
  protected readonly pairLabel: Signal<string> = computed(() => {
    const { current, pending, stats }: RefineSession = this.session();
    if (!current) {
      return '';
    }
    if (pending) {
      return pending.kind === 'verify' ? 'Confirm choice' : 'Follow-up';
    }
    const pair: PairStats | undefined = stats.pairs.get(pairKey(current.upper, current.lower));
    return !pair ? 'New pair' : isClose(pair) ? 'Close match' : 'Revisit';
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
    this.session.set(answerRefine(this.session(), answer));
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

  public ngOnDestroy(): void {
    const { votes, moved, original, pending }: RefineSession = this.session();
    if (this.history()[0]?.pending && !votes.length && !moved.length) {
      this.progress.remember(original, pending);
    }
  }

  protected finish(): void {
    const { draft, votes, pending }: RefineSession = this.session();
    this.dialog.close({ order: draft, votes, followUp: pending });
  }

  protected onArrow(side: 'left' | 'right'): void {
    const cards: CardPair | null = this.cards();
    if (cards && !this.showSummary() && !this.showHistory()) {
      this.answer(cards[side].answer);
    }
  }
}
