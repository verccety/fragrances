import { Component, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { Fragrance } from '../fragrance/fragrance.model';
import { LineSuggestion, lineKey, listLines, suggestLines } from '../fragrance/fragrance.lines';

interface Draft {
  name: string;
  excluded: ReadonlySet<string>;
}

/** Shows groups that look like lines; checked members of each group get its (editable) name. */
@Component({
  selector: 'app-suggest-lines-dialog',
  imports: [DialogFrame],
  templateUrl: './suggest-lines-dialog.html',
  styleUrl: './suggest-lines-dialog.scss',
})
export class SuggestLinesDialog {
  protected readonly dialog: DialogRef<ReadonlyMap<string, string>> = inject(DialogRef);
  private readonly ranking: readonly Fragrance[] = inject(DIALOG_DATA);
  protected readonly suggestions: LineSuggestion[] = suggestLines(this.ranking);
  protected readonly drafts: WritableSignal<Draft[]> = signal(
    this.suggestions.map((s) => ({ name: s.name, excluded: new Set<string>() })),
  );
  private readonly existingLines: Set<string> = new Set(
    listLines(this.ranking).map((line) => line.key),
  );

  protected readonly assignments: Signal<{ lines: Map<string, string>; groups: number }> = computed(
    () => {
      const result: Map<string, string> = new Map();
      let groups: number = 0;
      this.suggestions.forEach((suggestion, i) => {
        const draft: Draft = this.drafts()[i];
        const name: string = draft.name.trim();
        const checked: Fragrance[] = suggestion.members.filter((m) => !draft.excluded.has(m.id));
        const joinsExisting: boolean = this.existingLines.has(lineKey(name));
        if (!name || checked.length < (joinsExisting ? 1 : 2)) {
          return;
        }
        groups++;
        checked.forEach((member) => result.set(member.id, name));
      });
      return { lines: result, groups };
    },
  );

  protected rankOf(item: Fragrance): number {
    return this.ranking.indexOf(item) + 1;
  }

  protected rename(index: number, name: string): void {
    this.drafts.update((drafts) => drafts.map((d, i) => (i === index ? { ...d, name } : d)));
  }

  protected toggleMember(index: number, id: string): void {
    this.drafts.update((drafts) =>
      drafts.map((d, i) => {
        if (i !== index) {
          return d;
        }
        const excluded: Set<string> = new Set(d.excluded);
        if (!excluded.delete(id)) {
          excluded.add(id);
        }
        return { ...d, excluded };
      }),
    );
  }

  protected apply(): void {
    const { lines } = this.assignments();
    if (lines.size > 0) {
      this.dialog.close(lines);
    }
  }
}
