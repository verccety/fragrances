import { Component, InputSignal, OutputEmitterRef, input, output } from '@angular/core';

@Component({
  selector: 'app-fragrance-controls',
  templateUrl: './fragrance-controls.html',
  styleUrl: './fragrance-controls.scss',
})
export class FragranceControls {
  public readonly canRefine: InputSignal<boolean> = input.required<boolean>();
  public readonly add: OutputEmitterRef<string> = output<string>();
  public readonly openImport: OutputEmitterRef<void> = output();
  public readonly openRefine: OutputEmitterRef<void> = output();

  protected addItem(input: HTMLInputElement): void {
    this.add.emit(input.value);
    input.value = '';
  }
}
