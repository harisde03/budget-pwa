import { Component, ElementRef, Injectable, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import { Icon } from './icon';
import { Store } from './store';
import { S } from './strings';

// ---- Toast ------------------------------------------------------------------------------------------

export type ToastMsg = { text: string; icon?: 'ok' | 'clock'; action?: { label: string; run: () => void } };

/** One message at a time, above the tab bar (top of the screen on Add, where the bottom panel sits). */
@Injectable({ providedIn: 'root' })
export class Toast {
  readonly current = signal<ToastMsg | null>(null);
  private timer?: ReturnType<typeof setTimeout>;

  show(msg: ToastMsg, ms = 2400) {
    clearTimeout(this.timer);
    this.current.set(msg);
    this.timer = setTimeout(() => this.current.set(null), ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.current.set(null);
  }
}

@Component({
  selector: 'app-toast',
  imports: [Icon],
  template: `
    <div role="status" aria-live="polite">
      @if (toast.current(); as t) {
        <div class="toast">
          @if (t.icon === 'ok') {
            <app-icon name="check" class="ok-icon" />
          } @else if (t.icon === 'clock') {
            <app-icon name="clock" class="clock-icon" />
          }
          <span class="grow">{{ t.text }}</span>
          @if (t.action; as a) {
            <button type="button" (click)="a.run(); toast.hide()">{{ a.label }}</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      z-index: 20;
      left: 0;
      right: 0;
      bottom: calc(var(--bar-h) + 0.75rem + env(safe-area-inset-bottom));
      pointer-events: none;
    }
    :host(.top) {
      top: calc(4rem + env(safe-area-inset-top));
      bottom: auto;
    }
    .toast {
      pointer-events: auto;
      max-width: calc(var(--measure) - 2.5rem);
      margin: 0 var(--page-x);
      margin-inline: max(var(--page-x), calc((100vw - var(--measure)) / 2 + var(--page-x)));
      min-height: 2.875rem;
      padding: 0.5rem 0.5rem 0.5rem 0.875rem;
      border-radius: 0.75rem;
      background: #14181f;
      color: #ffffff;
      display: flex;
      align-items: center;
      gap: 0.625rem;
      font-size: 0.875rem;
      box-shadow: 0 6px 24px rgb(0 0 0 / 0.18);
    }
    app-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .ok-icon {
      color: #7fd1ae;
    }
    .clock-icon {
      color: #f2c98a;
    }
    button {
      flex: none;
      height: 2.25rem;
      padding: 0 0.75rem;
      border: 0;
      border-radius: 0.5rem;
      background: transparent;
      color: #f3c9b4;
      font-weight: 600;
    }
  `,
})
export class ToastView {
  protected readonly toast = inject(Toast);
}

// ---- Bottom sheet -----------------------------------------------------------------------------------

/** A native modal <dialog> styled as a bottom sheet: focus is trapped, Esc and the backdrop close it. */
@Component({
  selector: 'app-sheet',
  template: `
    <dialog #dlg [attr.aria-label]="label()" (close)="open.set(false)" (click)="backdrop($event)">
      <div class="body">
        <span class="handle" aria-hidden="true"></span>
        <ng-content />
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      width: 100%;
      max-width: var(--measure);
      max-height: 82dvh;
      margin: auto auto 0;
      padding: 0;
      border: 0;
      border-radius: 1.25rem 1.25rem 0 0;
      background: var(--surface);
      color: var(--ink);
      box-shadow: 0 -8px 32px rgb(0 0 0 / 0.12);
    }
    dialog::backdrop {
      background: rgb(20 24 31 / 0.35);
    }
    .body {
      padding: 0.625rem var(--page-x) calc(1.5rem + env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .handle {
      align-self: center;
      width: 2.25rem;
      height: 0.25rem;
      margin-bottom: 0.5rem;
      border-radius: 2px;
      background: light-dark(#d5dae1, #3c4245);
    }
  `,
})
export class Sheet {
  readonly open = model(false);
  readonly label = input('');
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const d = this.dlg().nativeElement;
      if (this.open() && !d.open) d.showModal();
      if (!this.open() && d.open) d.close();
    });
  }

  /** A click on the dialog element itself (not its content) is a click on the backdrop. */
  protected backdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.open.set(false);
  }
}

// ---- Month picker -----------------------------------------------------------------------------------

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Choose month": the year with its 4×3 months, limited to the months the Budget tab covers. */
@Component({
  selector: 'app-month-sheet',
  imports: [Sheet, Icon],
  template: `
    <app-sheet [(open)]="open" [label]="S.month.choose">
      <h2 class="title">{{ S.month.choose }}</h2>
      <div class="year">
        <button type="button" class="step" [attr.aria-label]="S.month.prevYear" [disabled]="!can(year() - 1, 11)" (click)="year.set(year() - 1)">
          <app-icon name="back" />
        </button>
        <span>{{ year() }}</span>
        <button type="button" class="step" [attr.aria-label]="S.month.nextYear" [disabled]="!can(year() + 1, 0)" (click)="year.set(year() + 1)">
          <app-icon name="chevron" />
        </button>
      </div>
      <div class="grid" role="radiogroup" [attr.aria-label]="S.month.month">
        @for (m of months; track $index) {
          <button type="button" role="radio" class="chip" [class.on]="key($index) === store.month()" [attr.aria-checked]="key($index) === store.month()"
            [disabled]="!can(year(), $index)" (click)="pick($index)">{{ m }}</button>
        }
      </div>
    </app-sheet>
  `,
  styles: `
    .title {
      padding-bottom: 0.5rem;
    }
    .year {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--secondary);
      padding-bottom: 0.5rem;
    }
    .step {
      width: 2.75rem;
      height: 2.75rem;
      border: 0;
      background: none;
      color: var(--link);
      display: grid;
      place-items: center;
    }
    .step:first-child {
      margin-left: -0.75rem;
    }
    .step:disabled {
      opacity: 0.3;
      cursor: default;
    }
    .step app-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .chip {
      height: 2.75rem;
      border-radius: 0.75rem;
      justify-content: center;
      font-weight: 500;
    }
    .chip:disabled {
      opacity: 0.35;
      cursor: default;
    }
  `,
})
export class MonthSheet {
  protected readonly store = inject(Store);
  protected readonly S = S;
  readonly open = model(false);
  protected readonly months = SHORT;
  protected readonly year = signal(Number(this.store.month().slice(0, 4)));
  private readonly range = computed(() => this.store.boot()?.data.months);

  constructor() {
    // Each time it opens, start on the year being shown.
    effect(() => {
      if (this.open()) this.year.set(Number(this.store.month().slice(0, 4)));
    });
  }

  protected key(i: number) {
    return `${this.year()}-${String(i + 1).padStart(2, '0')}`;
  }

  protected can(year: number, i: number) {
    const r = this.range();
    const k = `${year}-${String(i + 1).padStart(2, '0')}`;
    return !r || (k >= r[0] && k <= r[1]);
  }

  protected pick(i: number) {
    this.store.month.set(this.key(i));
    this.open.set(false);
  }
}

// ---- Wallet badge -----------------------------------------------------------------------------------

// shortcut: the icon set is the canvas's uploaded images, matched by wallet name; a new wallet shows its
// first letter until Settings (milestone 10) lets the owner pick an icon.
const WALLET_ICONS = new Set(['dompet', 'bsi', 'bas', 'jago', 'cimb', 'mandiri', 'rdn']);

export const walletIcon = (name: string | undefined) => {
  const k = (name ?? '').toLowerCase();
  return WALLET_ICONS.has(k) ? `wallets/${k}.png` : null;
};

/** A wallet's icon in a round paper badge, or its first letter in maroon. */
@Component({
  selector: 'app-wallet',
  template: `
    @if (src(); as s) {
      <img [src]="s" alt="" />
    } @else {
      <span aria-hidden="true">{{ (name() ?? '?').charAt(0) }}</span>
    }
  `,
  styles: `
    :host {
      flex: none;
      width: var(--size, 2.125rem);
      height: var(--size, 2.125rem);
      border-radius: 50%;
      background: var(--paper);
      display: grid;
      place-items: center;
    }
    img {
      width: 62%;
      height: 62%;
      object-fit: contain;
    }
    span {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--link);
    }
  `,
})
export class WalletBadge {
  readonly name = input<string>();
  protected readonly src = computed(() => walletIcon(this.name()));
}

/** Leave a full-screen route: back where the person came from, or to a fallback when opened directly. */
export function goBack(fallback: () => void) {
  if (history.length > 1 && (history.state?.navigationId ?? 1) > 1) history.back();
  else fallback();
}
