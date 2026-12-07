import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from './api';
import { Band } from './band';
import { grouped, parseRp, today } from './money';
import { Draft, Entry, Kind, SELISIH, Store } from './store';
import { S } from './strings';

const KINDS: Kind[] = ['expense', 'income', 'transfer'];

/**
 * Add (no route params) or edit (/transactions/:block/:id). Amount first with a numeric keypad, date defaults
 * to today, recent items and wallets first. Adding is optimistic; editing and deleting wait for the sheet.
 */
@Component({
  selector: 'app-entry-form',
  imports: [Band, RouterLink],
  template: `
    <app-band [title]="editing() ? S.entry.editTitle : S.add" />
    <div class="page">
      @if (editing() && !original()) {
        <p>{{ S.entry.notLoaded }}</p>
        <a routerLink="/transactions">{{ S.entry.back }}</a>
      } @else {
        <form (submit)="$event.preventDefault(); save(false)" novalidate>
          <fieldset class="segmented" [disabled]="editing()">
            <legend class="visually-hidden">{{ S.entry.kind }}</legend>
            <div class="options">
              @for (k of kinds; track k) {
                <label>
                  <input type="radio" name="kind" [value]="k" [checked]="kind() === k" (change)="setKind(k)" />
                  <span>{{ S.kinds[k] }}</span>
                </label>
              }
            </div>
          </fieldset>

          <div class="field amount">
            <label for="amount">{{ S.entry.amount }}</label>
            <div class="amount-row">
              <span class="cur" aria-hidden="true">{{ negative() ? '−Rp' : 'Rp' }}</span>
              <input #amountInput id="amount" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next"
                [value]="amountText()" (input)="onAmount($any($event.target))"
                [attr.aria-invalid]="!!errors()['amount']" aria-describedby="amount-err" />
              @if (kind() !== 'transfer') {
                <button type="button" class="toggle" [attr.aria-pressed]="negative()" (click)="toggleNegative()">
                  {{ S.entry.negative }}
                </button>
              }
            </div>
            @if (negative()) {
              <small class="muted">{{ S.entry.negativeHint[kind()] }}</small>
            }
            <small id="amount-err" class="error">{{ errors()['amount'] }}</small>
          </div>

          <div class="field">
            <label for="date">{{ S.entry.date }}</label>
            <input id="date" type="date" [value]="date()" (input)="date.set($any($event.target).value)" required />
          </div>

          @if (kind() === 'transfer') {
            <div class="pair">
              <div class="field">
                <label for="from">{{ S.entry.from }}</label>
                <select id="from" [attr.aria-invalid]="!!errors()['from']" (change)="from.set($any($event.target).value)">
                  <option value="" [selected]="!from()">{{ S.entry.choose }}</option>
                  @for (w of wallets(); track w) { <option [value]="w" [selected]="w === from()">{{ w }}</option> }
                </select>
                <small class="error">{{ errors()['from'] }}</small>
              </div>
              <div class="field">
                <label for="to">{{ S.entry.to }}</label>
                <select id="to" [attr.aria-invalid]="!!errors()['to']" (change)="to.set($any($event.target).value)">
                  <option value="" [selected]="!to()">{{ S.entry.choose }}</option>
                  @for (w of wallets(); track w) { <option [value]="w" [selected]="w === to()">{{ w }}</option> }
                </select>
                <small class="error">{{ errors()['to'] }}</small>
              </div>
            </div>
          } @else {
            <div class="field">
              <label for="item">{{ S.entry.item }}</label>
              <select id="item" [attr.aria-invalid]="!!errors()['item']" (change)="item.set($any($event.target).value)">
                <option value="" [selected]="!item()">{{ S.entry.choose }}</option>
                @for (i of items(); track i) { <option [value]="i" [selected]="i === item()">{{ i }}</option> }
              </select>
              <small class="error">{{ errors()['item'] }}</small>
            </div>
            <div class="field">
              <label for="wallet">{{ S.entry.wallet }}</label>
              <select id="wallet" [attr.aria-invalid]="!!errors()['wallet']" (change)="wallet.set($any($event.target).value)">
                <option value="" [selected]="!wallet()">{{ S.entry.choose }}</option>
                @for (w of wallets(); track w) { <option [value]="w" [selected]="w === wallet()">{{ w }}</option> }
              </select>
              <small class="error">{{ errors()['wallet'] }}</small>
            </div>
          }

          <div class="field">
            <label for="desc">{{ S.entry.description }} <span class="opt">{{ S.entry.optional }}</span></label>
            <input id="desc" type="text" autocomplete="off" enterkeyhint="done" maxlength="500"
              [value]="description()" (input)="description.set($any($event.target).value)" />
          </div>

          <p class="status" role="status" [class.error]="formError()" [class.ok]="!formError() && note()">{{ formError() || note() }}</p>

          @if (editing()) {
            <button type="submit" class="primary" [disabled]="busy() || offline()">{{ busy() === 'save' ? S.entry.saving : S.entry.saveChanges }}</button>
            <button type="button" class="text danger" [disabled]="busy() || offline()" (click)="remove()">
              {{ busy() === 'delete' ? S.entry.deleting : confirmDelete() ? S.entry.confirmDelete : S.entry.delete }}
            </button>
            @if (offline()) { <p class="muted">{{ S.entry.needsConnection }}</p> }
          } @else {
            <button type="submit" class="primary">{{ S.entry.save }}</button>
            <button type="button" class="secondary" (click)="save(true)">{{ S.entry.saveAnother }}</button>
          }
        </form>
      }
    </div>
  `,
  styles: `
    form {
      gap: 1.25rem;
    }
    .amount-row {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: end;
      gap: 0.5rem;
    }
    .cur {
      padding-bottom: 0.625rem;
      color: var(--muted);
      font-size: 1.25rem;
      font-weight: 500;
    }
    #amount {
      min-height: 3.5rem;
      font-size: 2rem;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .toggle {
      min-height: 2.75rem;
      padding: 0 0.875rem;
      border: 0;
      border-radius: 999px;
      background: var(--tint);
      color: var(--muted);
      font-size: 0.875rem;
      font-weight: 500;
      transition: background-color 160ms ease-out, color 160ms ease-out;
    }
    .toggle[aria-pressed='true'] {
      background: color-mix(in srgb, var(--neg) 14%, transparent);
      color: var(--neg);
    }
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1rem;
    }
    .opt {
      color: var(--faint);
    }
    small.error:empty {
      display: none;
    }
    .status:empty {
      display: none;
    }
    button.text {
      justify-self: center;
    }
  `,
})
export class EntryForm {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  protected readonly S = S;
  protected readonly kinds = KINDS;

  /** Route params when editing: /transactions/:block/:id. */
  readonly block = input<string>();
  readonly id = input<string>();
  protected readonly editing = computed(() => !!this.block() && !!this.id());
  protected readonly original = computed<Entry | undefined>(() =>
    this.editing() ? this.store.find(this.block() as Kind, Number(this.id())) : undefined,
  );

  protected readonly kind = signal<Kind>('expense');
  protected readonly amountText = signal('');
  protected readonly negative = signal(false);
  protected readonly date = signal(today());
  protected readonly item = signal('');
  protected readonly wallet = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly description = signal('');
  /** Editing keeps the sheet's exact amount (it can hold fractions) unless the person retypes it. */
  private amountTouched = false;

  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly note = signal('');
  protected readonly busy = signal<'' | 'save' | 'delete'>('');
  protected readonly confirmDelete = signal(false);
  private confirmNegative = false;
  protected readonly offline = signal(!navigator.onLine);
  private readonly amountInput = viewChild<ElementRef<HTMLInputElement>>('amountInput');

  private readonly boot = computed(() => this.store.boot()?.data);
  protected readonly wallets = computed(() => this.store.ordered((this.boot()?.wallets ?? []).map((w) => w.name), 'wallets'));
  protected readonly items = computed(() => {
    const k = this.kind();
    const list = k === 'income' ? this.boot()?.incomeItems : this.boot()?.expenseItems;
    return this.store.ordered((list ?? []).map((i) => i.name), k);
  });

  private filledFrom: Entry | undefined;

  constructor() {
    const stop = new AbortController();
    inject(DestroyRef).onDestroy(() => stop.abort());
    addEventListener('online', () => this.offline.set(false), { signal: stop.signal });
    addEventListener('offline', () => this.offline.set(true), { signal: stop.signal });
    // Editing: fill the form from the loaded row once; a background list refresh must not undo typing.
    effect(() => {
      const e = this.original();
      if (!e || this.filledFrom) return;
      this.filledFrom = e;
      this.kind.set(e.kind);
      this.amountText.set(grouped(e.amount));
      this.negative.set(e.amount < 0);
      this.date.set(e.date);
      this.item.set(e.item ?? '');
      this.wallet.set(e.wallet ?? '');
      this.from.set(e.from ?? '');
      this.to.set(e.to ?? '');
      this.description.set(e.description);
      this.amountTouched = false;
    });
    // Adding: amount first, keypad up.
    effect(() => {
      if (!this.editing()) this.amountInput()?.nativeElement.focus();
    });
  }

  setKind(k: Kind) {
    this.kind.set(k);
    this.item.set('');
    if (k === 'transfer') this.negative.set(false);
    this.errors.set({});
  }

  onAmount(el: HTMLInputElement) {
    this.amountTouched = true;
    this.confirmNegative = false;
    const n = parseRp(el.value);
    const text = n === null ? '' : grouped(n);
    this.amountText.set(text);
    el.value = text; // keep the caret's field in step with the grouping
  }

  toggleNegative() {
    this.negative.update((v) => !v);
    this.amountTouched = true;
    this.confirmNegative = false;
  }

  /** Client-side check mirroring the server's rule 10 and sign rules, so mistakes show before the round trip. */
  private draft(): Draft | null {
    const k = this.kind();
    const errs: Record<string, string> = {};
    const typed = parseRp(this.amountText());
    const e = this.original();
    const amount = !this.amountTouched && e ? e.amount : typed === null ? null : this.negative() ? -typed : typed;
    if (!amount) errs['amount'] = S.entry.errors.amount;
    if (k === 'transfer') {
      if (!this.from()) errs['from'] = S.entry.errors.from;
      if (!this.to()) errs['to'] = S.entry.errors.to;
      else if (this.from() === this.to()) errs['to'] = S.entry.errors.same;
    } else {
      if (!this.item()) errs['item'] = S.entry.errors.item;
      if (!this.wallet()) errs['wallet'] = S.entry.errors.wallet;
      if (this.item() === SELISIH && amount !== null && amount < 0) errs['amount'] = S.entry.errors.selisih;
    }
    this.errors.set(errs);
    if (Object.keys(errs).length) return null;
    const base = { date: this.date() || today(), amount: amount!, description: this.description().trim() };
    return k === 'transfer' ? { ...base, from: this.from(), to: this.to() } : { ...base, item: this.item(), wallet: this.wallet() };
  }

  async save(another: boolean) {
    this.formError.set('');
    this.note.set('');
    const d = this.draft();
    if (!d) return;
    // Negative expense or income is allowed, once confirmed (sign rules).
    if (d.amount < 0 && !this.confirmNegative) {
      this.confirmNegative = true;
      this.formError.set(S.entry.errors.confirmNegative(S.kinds[this.kind()].toLowerCase()));
      return;
    }
    const e = this.original();
    if (!e) {
      this.store.create(this.kind(), d); // optimistic: shows as "syncing" in Transactions
      this.store.month.set(d.date.slice(0, 7));
      if (another) {
        this.amountText.set('');
        this.description.set('');
        this.negative.set(false);
        this.confirmNegative = false;
        this.note.set(S.entry.savedAnother);
        this.amountInput()?.nativeElement.focus();
      } else {
        this.router.navigateByUrl('/transactions');
      }
      return;
    }
    this.busy.set('save');
    try {
      await this.store.update(e, d);
      this.store.month.set(d.date.slice(0, 7));
      this.router.navigateByUrl('/transactions');
    } catch (err) {
      this.showError(err);
    } finally {
      this.busy.set('');
    }
  }

  async remove() {
    const e = this.original();
    if (!e) return;
    if (!this.confirmDelete()) return this.confirmDelete.set(true);
    this.busy.set('delete');
    try {
      await this.store.remove(e);
      this.router.navigateByUrl('/transactions');
    } catch (err) {
      this.showError(err);
    } finally {
      this.busy.set('');
      this.confirmDelete.set(false);
    }
  }

  private showError(err: unknown) {
    if (err instanceof ApiError && err.code === 'VALIDATION' && err.fields) this.errors.set(err.fields);
    this.formError.set(err instanceof ApiError ? err.message : S.errors['generic']);
  }
}
