import { Component, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { Fragrance, FragranceSelection } from '../fragrance/fragrance.model';
import { LineSummary, lineKey, listLines, matchingLines } from '../fragrance/fragrance.lines';

/** Puts one fragrance into an existing or new line, or takes it out of its line. */
@Component({
  selector: 'app-line-dialog',
  imports: [DialogFrame],
  templateUrl: './line-dialog.html',
  styleUrl: './line-dialog.scss',
})
export class LineDialog {
  protected readonly dialog: DialogRef<string | null> = inject(DialogRef);
  private readonly data: FragranceSelection = inject(DIALOG_DATA);
  protected readonly fragrance: Fragrance = this.data.fragrance;
  protected readonly text: WritableSignal<string> = signal(this.fragrance.name);
  private readonly lines: LineSummary[] = listLines(this.data.ranking);
  protected readonly currentLine: LineSummary | undefined = this.lines.find(
    (line) => line.key === lineKey(this.fragrance.line ?? ''),
  );
  protected readonly options: Signal<LineSummary[]> = computed(() =>
    matchingLines(this.lines, this.text()),
  );
  protected readonly exactMatch: Signal<LineSummary | undefined> = computed(() =>
    this.lines.find((line) => line.key === lineKey(this.text())),
  );

  protected submit(): void {
    const name: string = this.exactMatch()?.name ?? this.text().trim();
    if (name) {
      this.dialog.close(name);
    }
  }
}
