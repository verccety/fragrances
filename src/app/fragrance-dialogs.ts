import { Injectable, inject } from '@angular/core';
import { Dialog, DialogConfig } from '@angular/cdk/dialog';
import { Fragrance, FragranceData, FragranceSelection } from './fragrance/fragrance.model';
import { FragranceStore } from './fragrance/fragrance.store';
import { ComparisonLog } from './fragrance/fragrance.comparison-log';
import { ImportDialog } from './import-dialog/import-dialog';
import { LineDialog } from './line-dialog/line-dialog';
import { PlacementDialog } from './placement-dialog/placement-dialog';
import { RefineData, RefineDialog, RefineResult } from './refine-dialog/refine-dialog';
import { SuggestLinesDialog } from './suggest-lines-dialog/suggest-lines-dialog';

export type DialogRequest =
  | { kind: 'import' | 'refine' | 'suggest' }
  | { kind: 'line' | 'placement'; fragrance: Fragrance };

const OPTIONS: Pick<
  DialogConfig,
  'backdropClass' | 'width' | 'maxWidth' | 'ariaLabelledBy' | 'ariaModal' | 'autoFocus'
> = {
  backdropClass: 'modal-backdrop',
  width: '600px',
  maxWidth: 'calc(100vw - 48px)',
  ariaLabelledBy: 'modal-title',
  ariaModal: true,
  autoFocus: 'dialog',
};

@Injectable({ providedIn: 'root' })
export class FragranceDialogs {
  private readonly dialog: Dialog = inject(Dialog);
  private readonly store: FragranceStore = inject(FragranceStore);
  private readonly comparisons: ComparisonLog = inject(ComparisonLog);
  private lastRefine: Pick<RefineResult, 'order' | 'followUp'> | null = null;

  public open(request: DialogRequest): void {
    if (this.dialog.openDialogs.length) {
      return;
    }
    const ranking: readonly Fragrance[] = this.store.items();

    switch (request.kind) {
      case 'import':
        this.dialog
          .open<FragranceData[]>(ImportDialog, {
            ...OPTIONS,
            autoFocus: '.modal__textarea',
          })
          .closed.subscribe((items) => {
            if (items) {
              this.store.replaceAll(items);
            }
          });
        break;
      case 'refine':
        this.dialog
          .open<RefineResult, RefineData>(RefineDialog, {
            ...OPTIONS,
            data: {
              ranking,
              comparisons: this.comparisons.snapshot(),
              followUp:
                this.lastRefine?.order.length === ranking.length &&
                this.lastRefine.order.every((id, index) => id === ranking[index].id)
                  ? this.lastRefine.followUp
                  : undefined,
            },
          })
          .closed.subscribe((result) => {
            if (!result) {
              return;
            }
            if (result.order.some((id, index) => id !== ranking[index].id)) {
              this.store.reorder(result.order);
            }
            this.comparisons.record(result.votes);
            if (result.votes.length) {
              this.lastRefine = { order: result.order, followUp: result.followUp };
            }
          });
        break;
      case 'suggest':
        this.dialog
          .open<ReadonlyMap<string, string>, readonly Fragrance[]>(SuggestLinesDialog, {
            ...OPTIONS,
            data: ranking,
          })
          .closed.subscribe((lines) => {
            if (lines) {
              this.store.setLines(lines);
            }
          });
        break;
      case 'placement':
        this.dialog
          .open<number, FragranceSelection>(PlacementDialog, {
            ...OPTIONS,
            data: { ranking, fragrance: request.fragrance },
          })
          .closed.subscribe((index) => {
            if (index !== undefined) {
              this.store.moveTo(request.fragrance.id, index);
            }
          });
        break;
      case 'line':
        this.dialog
          .open<string | null, FragranceSelection>(LineDialog, {
            ...OPTIONS,
            autoFocus: '.line-dialog__input',
            data: { ranking, fragrance: request.fragrance },
          })
          .closed.subscribe((line) => {
            if (line !== undefined) {
              this.store.setLine(request.fragrance.id, line);
            }
          });
        break;
    }
  }
}
