import { Component, InputSignal, OutputEmitterRef, inject, input, output } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';

@Component({
  selector: 'app-dialog-frame',
  host: { class: 'modal' },
  templateUrl: './dialog-frame.html',
})
export class DialogFrame {
  public readonly heading: InputSignal<string> = input.required<string>();
  public readonly arrow: OutputEmitterRef<'left' | 'right'> = output();
  protected readonly dialog: DialogRef = inject(DialogRef);

  constructor() {
    this.dialog.keydownEvents.subscribe((event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        this.arrow.emit('left');
      }
      if (event.key === 'ArrowRight') {
        this.arrow.emit('right');
      }
    });
  }
}
