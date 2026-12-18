import {
  Component,
  InputSignal,
  Signal,
  WritableSignal,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Fragrance } from '../fragrance/fragrance.model';
import { ComparisonLog } from '../fragrance/fragrance.comparison-log';
import { formatList } from '../fragrance/fragrance.format';
import { backupFileName, createBackup } from '../fragrance/fragrance.backup';

@Component({
  selector: 'app-fragrance-export',
  templateUrl: './fragrance-export.html',
  styleUrl: './fragrance-export.scss',
})
export class FragranceExport {
  private readonly comparisons: ComparisonLog = inject(ComparisonLog);
  public readonly items: InputSignal<readonly Fragrance[]> = input.required<readonly Fragrance[]>();

  protected readonly formatted: Signal<string> = computed(() => formatList(this.items()));
  protected readonly copied: WritableSignal<boolean> = signal(false);
  protected readonly copyFailed: WritableSignal<boolean> = signal(false);
  private resetTimer?: ReturnType<typeof setTimeout>;

  protected async copyToClipboard(): Promise<void> {
    clearTimeout(this.resetTimer);
    this.copyFailed.set(false);
    this.copied.set(false);
    try {
      await navigator.clipboard.writeText(this.formatted());
      this.copied.set(true);
      this.resetTimer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copyFailed.set(true);
    }
  }

  protected downloadBackup(): void {
    const now: Date = new Date();
    const blob: Blob = new Blob([createBackup(this.items(), this.comparisons.snapshot(), now)], {
      type: 'application/json',
    });
    const url: string = URL.createObjectURL(blob);
    const link: HTMLAnchorElement = document.createElement('a');
    link.href = url;
    link.download = backupFileName(now);
    link.click();
    // В Safari ранний отзыв URL может прервать загрузку.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
