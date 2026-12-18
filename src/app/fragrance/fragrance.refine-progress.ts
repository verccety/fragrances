import { Injectable } from '@angular/core';
import { Fragrance } from './fragrance.model';
import { RefineSession } from './fragrance.refine';

type FollowUp = RefineSession['pending'];
const MANUAL_ORDER: string = 'fragrance-app.manual-order.v1';

@Injectable({ providedIn: 'root' })
export class RefineProgress {
  private last: { order: readonly string[]; followUp: FollowUp } | null = null;

  // undefined разрешает восстановление из истории, null явно отменяет старую проверку.
  public forRanking(ranking: readonly Fragrance[]): FollowUp | undefined {
    const order: string[] = ranking.map((item) => item.id);
    if (this.last) {
      return this.last.order.length === order.length &&
        this.last.order.every((id, i) => order[i] === id)
        ? this.last.followUp
        : null;
    }
    try {
      return sessionStorage.getItem(MANUAL_ORDER) === JSON.stringify(order) ? null : undefined;
    } catch {
      return undefined;
    }
  }

  public remember(order: readonly string[], followUp: FollowUp): void {
    this.last = { order, followUp };
    this.markManualOrder(null);
  }

  public manualOrder(ranking: readonly Fragrance[]): void {
    const order: string[] = ranking.map((item) => item.id);
    this.last = { order, followUp: null };
    this.markManualOrder(order);
  }

  private markManualOrder(order: readonly string[] | null): void {
    try {
      if (order) {
        sessionStorage.setItem(MANUAL_ORDER, JSON.stringify(order));
      } else {
        sessionStorage.removeItem(MANUAL_ORDER);
      }
    } catch {
      // При недоступном sessionStorage ручной порядок учитывается до перезагрузки.
    }
  }
}
