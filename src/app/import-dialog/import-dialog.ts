import { Component, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { DialogFrame } from '../dialog-frame/dialog-frame';
import { FragranceData, grandmaStatus, personalStatus } from '../fragrance/fragrance.model';
import { parseList } from '../fragrance/fragrance.format';
import { BackupReadResult, CollectionImport, readBackup } from '../fragrance/fragrance.backup';

const PREVIEW_LIMIT: number = 5;

/**
 * Modal that reads a pasted text export or a JSON backup file
 * and offers to replace the whole list with it.
 */
@Component({
  selector: 'app-import-dialog',
  imports: [DialogFrame],
  templateUrl: './import-dialog.html',
  styleUrl: './import-dialog.scss',
})
export class ImportDialog {
  protected readonly dialog: DialogRef<CollectionImport> = inject(DialogRef);
  private readId: number = 0;
  protected readonly text: WritableSignal<string> = signal('');
  protected readonly fileName: WritableSignal<string | null> = signal(null);
  protected readonly fileError: WritableSignal<string | null> = signal(null);
  protected readonly collection: WritableSignal<CollectionImport> = signal({ items: [] });
  protected readonly parsed: Signal<FragranceData[]> = computed(() => this.collection().items);
  protected readonly preview: Signal<FragranceData[]> = computed(() =>
    this.parsed().slice(0, PREVIEW_LIMIT),
  );
  protected readonly hiddenCount: Signal<number> = computed(
    () => this.parsed().length - this.preview().length,
  );
  protected readonly personalStatus: typeof personalStatus = personalStatus;
  protected readonly grandmaStatus: typeof grandmaStatus = grandmaStatus;

  protected onTextInput(text: string): void {
    this.readId++;
    this.text.set(text);
    this.fileName.set(null);
    this.fileError.set(null);
    this.collection.set({ items: parseList(text) });
  }

  protected async onFileSelected(input: HTMLInputElement): Promise<void> {
    const file: File | undefined = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    this.onTextInput('');
    const id: number = this.readId;
    try {
      const content: string = await file.text();
      if (id !== this.readId) {
        return;
      }
      const result: BackupReadResult = readBackup(content);
      if (result.ok) {
        this.fileName.set(file.name);
        this.collection.set(result);
      } else {
        this.fileError.set(`${file.name}: ${result.error}`);
      }
    } catch {
      if (id === this.readId) {
        this.fileError.set(`Could not read ${file.name}.`);
      }
    }
  }

  protected confirm(): void {
    if (this.parsed().length) {
      this.dialog.close(this.collection());
    }
  }
}
