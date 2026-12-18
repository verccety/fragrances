import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from './app';
import { Fragrance, FragranceData } from './fragrance/fragrance.model';

export const STORAGE_KEY: string = 'fragrance-app.items.v1';

export const SAMPLE: FragranceData[] = [
  { name: 'Creed Aventus', status: 'enjoy', grandmaStatus: 'liked' },
  { name: 'Xerjoff Naxos', status: null, grandmaStatus: 'unknown' },
  { name: 'Tom Ford Noir Extreme', status: 'dislike', grandmaStatus: 'disliked' },
  { name: 'Kilian Smoking Hot', status: null, grandmaStatus: 'indifferent' },
];

export function seed(items: unknown): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

/** Saved items reduced to the user-visible fields, so extra stored fields don't break tests. */
export function savedItems(): FragranceData[] {
  const raw: Fragrance[] = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Fragrance[];
  return raw.map(({ name, status, grandmaStatus }) => ({ name, status, grandmaStatus }));
}

export class Page {
  constructor(public readonly fixture: ComponentFixture<App>) {}

  public query<T extends HTMLElement = HTMLElement>(
    selector: string,
    from: ParentNode = document.body,
  ): T {
    const el: T | null = from.querySelector<T>(selector);
    if (!el) {
      throw new Error(`Element not found: ${selector}`);
    }
    return el;
  }

  public queryAll<T extends HTMLElement = HTMLElement>(
    selector: string,
    from: ParentNode = document.body,
  ): T[] {
    return Array.from(from.querySelectorAll<T>(selector));
  }

  public exists(selector: string, from: ParentNode = document.body): boolean {
    return from.querySelector(selector) !== null;
  }

  public rows(): HTMLElement[] {
    return this.queryAll('.frag-row');
  }

  public row(name: string): HTMLElement {
    const row: HTMLElement | undefined = this.rows().find(
      (r) => r.querySelector('.frag-row__name')?.textContent?.trim() === name,
    );
    if (!row) {
      throw new Error(`Row not found: ${name}`);
    }
    return row;
  }

  public names(): string[] {
    return this.rows().map((r) => r.querySelector('.frag-row__name')?.textContent?.trim() ?? '');
  }

  public ranks(): string[] {
    return this.rows().map((r) => this.query('.frag-row__rank', r).textContent!.trim());
  }

  public personal(row: HTMLElement): string {
    return this.query('.frag-row__status', row).textContent!.trim();
  }

  public grandma(row: HTMLElement): string {
    return this.query('.frag-row__grandma-status', row).getAttribute('aria-label')!;
  }

  public grandmaIcon(row: HTMLElement): string {
    return this.query('.frag-row__grandma-status [aria-hidden]', row).textContent!.trim();
  }

  public stats(): string[] {
    return this.queryAll('.stats__item').map((s) => s.textContent!.trim());
  }

  public exportText(): string {
    return this.query<HTMLTextAreaElement>('.export-section__textarea').value;
  }

  public async click(target: HTMLElement | string): Promise<void> {
    this.el(target).click();
    await this.fixture.whenStable();
  }

  public async dblclick(target: HTMLElement | string): Promise<void> {
    this.el(target).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await this.fixture.whenStable();
  }

  public async type(target: HTMLElement | string, value: string): Promise<void> {
    const input: HTMLInputElement | HTMLTextAreaElement = this.el(target) as
      | HTMLInputElement
      | HTMLTextAreaElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await this.fixture.whenStable();
  }

  public async press(
    target: HTMLElement | string | Document,
    key: string,
    repeat: boolean = false,
  ): Promise<void> {
    const el: Element =
      target instanceof Document ? (document.activeElement ?? document.body) : this.el(target);
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        repeat,
        keyCode: key === 'Escape' ? 27 : 0,
        bubbles: true,
      }),
    );
    await this.fixture.whenStable();
  }

  public async search(query: string): Promise<void> {
    await this.type('.search-area__input', query);
  }

  private el(target: HTMLElement | string): HTMLElement {
    return typeof target === 'string' ? this.query(target) : target;
  }
}

export async function render(): Promise<Page> {
  const fixture: ComponentFixture<App> = TestBed.createComponent(App);
  await fixture.whenStable();
  return new Page(fixture);
}

/** Simulates a page reload: a fresh injector with the same browser storage. */
export async function reload(): Promise<Page> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [App] });
  return render();
}

export function setupApp(): void {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({ imports: [App] });
}
