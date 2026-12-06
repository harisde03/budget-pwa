import { Component, computed, inject } from '@angular/core';
import { Icon } from './icon';
import { shiftMonth } from './money';
import { Store } from './store';
import { S } from './strings';

/** ‹ › on the band: steps the app-wide month, within the months the Budget tab covers. */
@Component({
  selector: 'app-month-nav',
  imports: [Icon],
  template: `
    <button type="button" class="prev" [attr.aria-label]="S.month.prev" [disabled]="!canPrev()" (click)="step(-1)">
      <app-icon name="chevron" />
    </button>
    <button type="button" [attr.aria-label]="S.month.next" [disabled]="!canNext()" (click)="step(1)">
      <app-icon name="chevron" />
    </button>
  `,
  styles: `
    :host {
      display: flex;
      gap: 0.5rem;
    }
    button {
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border: 1.5px solid rgb(246 241 228 / 0.55);
      border-radius: 50%;
      background: transparent;
      color: var(--on-note);
      transition: background-color 150ms ease-out;
    }
    button:hover:not(:disabled) {
      background: rgb(246 241 228 / 0.12);
    }
    button:disabled {
      opacity: 0.35;
      cursor: default;
    }
    button:focus-visible {
      outline-color: var(--on-note);
    }
    .prev app-icon {
      transform: scaleX(-1);
    }
  `,
})
export class MonthNav {
  private readonly store = inject(Store);
  protected readonly S = S;
  private readonly range = computed(() => this.store.boot()?.data.months);
  protected readonly canPrev = computed(() => !this.range() || this.store.month() > this.range()![0]);
  protected readonly canNext = computed(() => !this.range() || this.store.month() < this.range()![1]);

  step(by: number) {
    this.store.month.update((m) => shiftMonth(m, by));
  }
}
