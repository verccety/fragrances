import { Component, InputSignal, input } from '@angular/core';
import { CollectionStats } from '../fragrance/fragrance.store';

@Component({
  selector: 'app-fragrance-stats',
  templateUrl: './fragrance-stats.html',
  styleUrl: './fragrance-stats.scss',
})
export class FragranceStats {
  public readonly stats: InputSignal<CollectionStats> = input.required<CollectionStats>();
}
