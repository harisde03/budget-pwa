import { Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from './api';
import { Icon } from './icon';
import { addDays, grouped, parseRp, relDay, rp, today } from './money';
import { Draft, Entry, ItemFigures, Kind, SELISIH, Store } from './store';
import { S } from './strings';
import { Sheet, Toast, WalletBadge, goBack } from './ui';

const KINDS: Kind[] = ['expense', 'income', 'transfer'];
const FEES = [2500, 6500];

type Tile = { name: string; emoji: string; money: string; over: boolean; budgeted: boolean; pct: number; aria: string };

/**
 * Add (/add) or edit (/edit/:block/:id), drawn to the "Release 1 — calm" Add artboard: the item grid or the
 * transfer cards above, wallet, date, description, amount and save in a fixed panel below.
 * Adding is optimistic; editing waits for the sheet and needs a connection.
 */
@Component({
  selector: 'app-entry-form',
  imports: [Icon, RouterLink, Sheet, WalletBadge],
  template: `
    <div class="screen">
      <header class="head">
        <div class="title-line">
          <button type="button" class="x" [attr.aria-label]="editing() ? S.entry.closeEdit : S.entry.closeNew" (click)="close()">
            <app-icon name="close" />
          </button>
          <h1 class="title">{{ editing() ? S.entry.editHeadings[kind()] : S.entry.headings[kind()] }}</h1>
          <span class="x" aria-hidden="true"></span>
        </div>
        <div class="segmented" role="tablist" [attr.aria-label]="S.entry.tabs">
          @for (k of kinds; track k) {
            <button type="button" role="tab" [attr.aria-selected]="kind() === k" (click)="setKind(k)">{{ S.kinds[k] }}</button>
          }
        </div>
        @if (offline() && !editing()) {
          <span class="offline-line" role="status"><app-icon name="offline" />{{ S.entry.offlineLine }}</span>
        }
      </header>

      @if (editing() && !original()) {
        <div class="scroll">
          <p>{{ S.entry.notLoaded }}</p>
          <a class="link" routerLink="/activity">{{ S.activity.title }}</a>
        </div>
      } @else {
        <div class="scroll">
          @if (kind() !== 'transfer') {
            @for (g of groups(); track g.name) {
              <section class="group">
                <h2 class="label">{{ g.name }}</h2>
                <div class="tiles" role="radiogroup" [attr.aria-label]="g.name">
                  @for (t of g.tiles; track t.name) {
                    <button type="button" role="radio" class="tile" [attr.aria-checked]="item() === t.name" [attr.aria-label]="t.aria" (click)="pickItem(t.name)">
                      <span class="tile-top">
                        <span class="emoji" aria-hidden="true">{{ t.emoji }}</span>
                        <span class="tile-name">{{ t.name }}</span>
                      </span>
                      <span class="tile-foot">
                        <span class="tile-money" [class.neg]="t.over" [class.dim]="!t.budgeted">{{ t.money }}</span>
                        <span class="bar" [class.none]="!t.budgeted" aria-hidden="true">
                          <span [style.width.%]="t.pct * 100" [class.over]="t.over" [class.in]="kind() === 'income'"></span>
                        </span>
                      </span>
                    </button>
                  }
                </div>
              </section>
            }
          } @else {
            <div class="pair">
              <button type="button" class="side" aria-haspopup="dialog" [attr.aria-label]="S.entry.fromAria(from())" (click)="walletSheet.set('from')">
                <span class="label">{{ S.entry.from }}</span>
                <app-wallet [name]="from()" style="--size: 2.75rem" />
                <strong>{{ from() }}</strong>
                <span class="label">{{ rp(balance(from())) }}</span>
              </button>
              <button type="button" class="swap" [attr.aria-label]="S.entry.swap" (click)="swap()"><app-icon name="swap" /></button>
              <button type="button" class="side" aria-haspopup="dialog" [attr.aria-label]="S.entry.toAria(to())" (click)="walletSheet.set('to')">
                <span class="label">{{ S.entry.to }}</span>
                <app-wallet [name]="to()" style="--size: 2.75rem" />
                <strong>{{ to() }}</strong>
                <span class="label">{{ rp(balance(to())) }}</span>
              </button>
            </div>

            <div class="card pad after">
              <span class="label">{{ S.entry.after }}</span>
              @for (a of after(); track a.name) {
                <span class="after-row">
                  <app-wallet [name]="a.name" style="--size: 1.75rem" />
                  <span class="grow name">{{ a.name }}</span>
                  <span class="muted">{{ plain(a.before) }}</span>
                  <app-icon name="arrow" class="arrow" />
                  <strong [class.neg]="a.after < 0" [class.pos]="a.up">{{ plain(a.after) }}</strong>
                </span>
              }
            </div>

            @if (repeats().length && !editing()) {
              <section class="stack">
                <h2 class="label">{{ S.entry.repeat }}</h2>
                @for (r of repeats(); track r.ref.id) {
                  <button type="button" class="card repeat" (click)="repeat(r)">
                    <span class="pair-icons">
                      <app-wallet [name]="r.from" style="--size: 1.5rem" />
                      <app-icon name="arrow" class="arrow" />
                      <app-wallet [name]="r.to" style="--size: 1.5rem" />
                    </span>
                    <span class="grow lines">
                      <span class="ellipsis name">{{ r.description || S.kinds['transfer'] }}</span>
                      <span class="label">{{ r.from }} → {{ r.to }} · {{ day(r.date) }}</span>
                    </span>
                    <strong>{{ plain(r.amount) }}</strong>
                  </button>
                }
              </section>
            }
          }
        </div>

        <form class="panel" (submit)="$event.preventDefault(); save(false)" novalidate>
          @if (kind() !== 'transfer') {
            <button type="button" class="wallet-btn" aria-haspopup="dialog" [attr.aria-label]="S.entry.walletAria(walletLabel(), wallet())" (click)="walletSheet.set('pay')">
              <app-wallet [name]="wallet()" style="--size: 1.875rem" />
              <span class="grow"><span class="muted">{{ walletLabel() }}</span> {{ wallet() }}</span>
              <span class="change">{{ S.entry.change }}</span>
            </button>
          }
          <div class="line">
            <button type="button" class="chip" aria-haspopup="dialog" [attr.aria-label]="S.entry.dateAria(day(date()))" (click)="dateOpen.set(true)">
              <app-icon name="calendar" />{{ day(date()) }}
            </button>
            @if (kind() === 'transfer' && !editing()) {
              <button type="button" class="chip" aria-haspopup="dialog" [attr.aria-label]="S.entry.feeAria(feeText())" (click)="feeOpen.set(true)">
                <app-icon name="tag" />{{ feeText() }}
              </button>
            }
            <input class="input pill grow" type="text" autocomplete="off" enterkeyhint="done" maxlength="500"
              [attr.aria-label]="S.entry.description" [placeholder]="S.entry.description"
              [value]="description()" (input)="description.set($any($event.target).value)" />
          </div>
          <div class="line">
            <label class="amount-box" [class.invalid]="!!error() && !amount()">
              @if (kind() !== 'transfer') {
                <button type="button" class="sign" [attr.aria-label]="S.entry.negative" [attr.aria-pressed]="negative()" (click)="toggleNegative()">−</button>
              }
              <span class="cur" aria-hidden="true">Rp</span>
              <input #amountInput type="text" inputmode="numeric" autocomplete="off" placeholder="0" [attr.aria-label]="S.entry.amount"
                [value]="amountText()" (input)="onAmount($any($event.target))" />
            </label>
            <button type="submit" class="save" [attr.aria-label]="editing() ? S.entry.saveChanges : S.entry.save[kind()]"
              [attr.aria-disabled]="!ready() || busy() || (editing() && offline())" [class.off]="!ready() || (editing() && offline())">
              <app-icon name="check" />
            </button>
          </div>
          <div class="foot">
            <span role="status" class="preview" [class.neg]="warn() || !!error()">{{ error() || preview() }}</span>
            @if (!editing()) {
              <button type="button" class="link" (click)="save(true)">{{ S.entry.saveAnother }}</button>
            } @else if (offline()) {
              <span class="meta">{{ S.entry.needsConnection }}</span>
            }
          </div>
          @if (negative()) {
            <span class="meta">{{ S.entry.negativeHint[kind()] }}</span>
          }
        </form>
      }
    </div>

    <app-sheet [open]="!!walletSheet()" (openChange)="!$event && walletSheet.set(null)" [label]="sheetTitle()">
      <h2 class="title sheet-title">{{ sheetTitle() }}</h2>
      @for (w of walletNames(); track w) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="w === sheetSelected()" (click)="pickWallet(w)">
          <app-wallet [name]="w" />
          <span class="grow">{{ w }}</span>
          <span class="muted">{{ plain(balance(w)) }}</span>
          @if (w === sheetSelected()) { <app-icon name="check" class="tick" /> }
        </button>
      }
    </app-sheet>

    <app-sheet [(open)]="dateOpen" [label]="S.entry.date">
      <h2 class="title sheet-title">{{ S.entry.date }}</h2>
      @for (d of dateOptions(); track d) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="d === date()" (click)="date.set(d); dateOpen.set(false)">
          <span class="grow">{{ day(d) }}</span>
          @if (d === date()) { <app-icon name="check" class="tick" /> }
        </button>
      }
      <label class="field picked">
        <span>{{ S.entry.pickDate }}</span>
        <input class="input" type="date" [value]="date()" (change)="pickDate($any($event.target).value)" />
      </label>
    </app-sheet>

    <app-sheet [(open)]="feeOpen" [label]="S.entry.fee">
      <h2 class="title sheet-title">{{ S.entry.fee }}</h2>
      <p class="meta">{{ S.entry.feeHint }}</p>
      @for (f of feeOptions; track f) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="f === fee()" (click)="fee.set(f); feeOpen.set(false)">
          <span class="grow">{{ f ? grouped(f) : S.entry.noFee }}</span>
          @if (f === fee()) { <app-icon name="check" class="tick" /> }
        </button>
      }
      <form class="typed" (submit)="$event.preventDefault(); typedFee(feeInput.value)">
        <label class="field grow">
          <span>{{ S.entry.feeTyped }}</span>
          <input #feeInput class="input" type="text" inputmode="numeric" autocomplete="off" [value]="feeTypedValue()" />
        </label>
        <button type="submit" class="btn">{{ S.entry.feeDone }}</button>
      </form>
    </app-sheet>
  `,
  styles: `
    .screen {
      max-width: var(--measure);
      margin: 0 auto;
      height: 100dvh;
      display: flex;
      flex-direction: column;
    }
    .head {
      flex: none;
      padding: calc(0.75rem + env(safe-area-inset-top)) var(--page-x) 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .title-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .x {
      width: 2.75rem;
      height: 2.75rem;
      margin-left: -0.75rem;
      border: 0;
      background: none;
      color: var(--link);
      display: grid;
      place-items: center;
    }
    span.x {
      margin: 0 -0.75rem 0 0;
    }
    .offline-line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.75rem;
      color: var(--secondary);
      background: var(--segment-track);
      border-radius: 0.625rem;
      padding: 0.5rem 0.625rem;
    }
    .offline-line app-icon {
      flex: none;
      width: 0.875rem;
      height: 0.875rem;
    }
    .scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 0.25rem var(--page-x) 1rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    /* Keep natural heights and let .scroll scroll; flex would otherwise squash cards on short screens. */
    .scroll > * {
      flex-shrink: 0;
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .group .label {
      font-weight: 400;
      padding: 0 0.125rem;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .tile {
      min-width: 0;
      height: 6.5rem;
      padding: 0.625rem;
      border-radius: 0.875rem;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--ink);
      text-align: left;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .tile[aria-checked='true'] {
      border: 2px solid var(--press);
      padding: calc(0.625rem - 1px);
      background: var(--selected-soft);
    }
    .tile-top {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-width: 0;
    }
    .emoji {
      font-size: 1.375rem;
      line-height: 1;
    }
    .tile-name {
      font-size: 0.84375rem;
      font-weight: 500;
      line-height: 1.2;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .tile-foot {
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
    }
    .tile-money {
      font-size: 0.71875rem;
      color: var(--secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tile-money.dim {
      color: var(--meta);
    }
    .bar {
      display: block;
      height: 3px;
      border-radius: 2px;
      background: var(--track);
      overflow: hidden;
    }
    .bar.none {
      background: transparent;
    }
    .bar span {
      display: block;
      height: 3px;
      border-radius: 2px;
      background: var(--press);
    }
    .bar span.in {
      background: var(--pos);
    }
    .bar span.over {
      background: var(--neg);
    }
    .pair {
      padding-top: 0.25rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .side {
      flex: 1;
      min-width: 0;
      aspect-ratio: 1;
      border-radius: 1rem;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--ink);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.375rem;
    }
    .side strong {
      font-size: 0.9375rem;
      font-weight: 600;
    }
    .swap {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      border-radius: 50%;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--link);
      display: grid;
      place-items: center;
    }
    .after {
      gap: 0.625rem;
      padding: 0.875rem 1rem;
    }
    .after-row {
      display: flex;
      align-items: center;
      gap: 0.625rem;
    }
    .name {
      font-weight: 500;
    }
    .arrow {
      width: 0.875rem;
      height: 0.875rem;
      color: var(--meta);
    }
    .after-row strong {
      font-weight: 600;
    }
    .repeat {
      width: 100%;
      padding: 0.625rem 0.75rem;
      border-radius: 0.875rem;
      display: flex;
      align-items: center;
      gap: 0.625rem;
      color: var(--ink);
      text-align: left;
    }
    .repeat .lines {
      display: flex;
      flex-direction: column;
      gap: 0.0625rem;
    }
    .repeat .label {
      font-size: 0.75rem;
    }
    .pair-icons {
      flex: none;
      display: flex;
      align-items: center;
      gap: 0.1875rem;
    }
    .panel {
      flex: none;
      background: var(--surface);
      border-top: 1px solid var(--border);
      padding: 0.75rem var(--page-x) calc(1.25rem + env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
    .wallet-btn {
      height: 3rem;
      border-radius: 0.75rem;
      border: 1px solid var(--control-border);
      background: var(--surface);
      color: var(--ink);
      padding: 0 0.75rem;
      display: flex;
      align-items: center;
      gap: 0.625rem;
      text-align: left;
    }
    .change {
      color: var(--link);
      font-weight: 500;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .amount-box {
      flex: 1;
      min-width: 0;
      height: 3.5rem;
      border-radius: 0.875rem;
      background: var(--paper);
      padding: 0 0.875rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .amount-box.invalid {
      outline: 1px solid var(--neg);
    }
    .amount-box:focus-within {
      outline: 2px solid var(--link);
    }
    .cur {
      font-size: 1.125rem;
      font-weight: 500;
      color: var(--secondary);
    }
    .amount-box input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      padding: 0;
      font-size: 1.625rem;
      font-weight: 600;
      letter-spacing: -0.015em;
      color: var(--ink);
    }
    .sign {
      flex: none;
      width: 1.75rem;
      height: 1.75rem;
      margin-left: -0.375rem;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--meta);
      font-size: 1.125rem;
      line-height: 1;
    }
    .sign[aria-pressed='true'] {
      background: var(--neg-soft);
      color: var(--neg);
    }
    .save {
      flex: none;
      width: 3.5rem;
      height: 3.5rem;
      border: 0;
      border-radius: 0.875rem;
      background: var(--press);
      color: var(--on-press);
      display: grid;
      place-items: center;
    }
    .save.off {
      background: light-dark(#c9b3b8, #4a3439);
    }
    .save app-icon {
      width: 1.5rem;
      height: 1.5rem;
    }
    .foot {
      min-height: 1.5rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .preview {
      min-width: 0;
      font-size: 0.8125rem;
      color: var(--secondary);
    }
    .preview.neg {
      color: var(--neg);
    }
    .picked {
      padding-top: 0.75rem;
    }
    .typed {
      padding-top: 0.75rem;
      display: flex;
      align-items: flex-end;
      gap: 0.5rem;
    }
    .typed .btn {
      min-height: 3rem;
    }
  `,
})
export class EntryForm {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly S = S;
  protected readonly kinds = KINDS;
  protected readonly rp = rp;
  protected readonly grouped = grouped;
  protected readonly feeOptions = [0, ...FEES];

  /** Route params when editing: /edit/:block/:id. */
  readonly block = input<string>();
  readonly id = input<string>();
  protected readonly editing = computed(() => !!this.block() && !!this.id());
  protected readonly original = computed<Entry | undefined>(() =>
    this.editing() ? this.store.find(this.block() as Kind, Number(this.id())) : undefined,
  );

  protected readonly kind = signal<Kind>('expense');
  /** Each tab keeps its own item and wallet, so switching back and forth loses nothing. */
  private readonly items = signal<Record<'expense' | 'income', string>>({ expense: '', income: '' });
  private readonly wallets = signal<Record<'expense' | 'income', string>>({ expense: '', income: '' });
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly amountText = signal('');
  protected readonly negative = signal(false);
  protected readonly date = signal(today());
  protected readonly description = signal('');
  protected readonly fee = signal(0);

  protected readonly walletSheet = signal<'pay' | 'from' | 'to' | null>(null);
  protected readonly dateOpen = signal(false);
  protected readonly feeOpen = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly offline = this.store.offline;
  private confirmNegative = false;
  /** Editing keeps the sheet's exact amount (it can hold fractions) unless the person retypes it. */
  private amountTouched = false;
  private readonly amountInput = viewChild<ElementRef<HTMLInputElement>>('amountInput');

  private readonly boot = computed(() => this.store.boot()?.data);
  protected readonly item = computed(() => (this.kind() === 'transfer' ? '' : this.items()[this.kind() as 'expense' | 'income']));
  protected readonly wallet = computed(() => (this.kind() === 'transfer' ? '' : this.wallets()[this.kind() as 'expense' | 'income']));
  protected readonly walletNames = computed(() => (this.boot()?.wallets ?? []).map((w) => w.name));
  private readonly month = computed(() => this.date().slice(0, 7));
  private readonly summary = computed(() => this.store.summaries()[this.month()]?.data);

  protected readonly amount = computed(() => {
    const e = this.original();
    if (e && !this.amountTouched && this.amountText() === grouped(e.amount)) return e.amount;
    const n = parseRp(this.amountText());
    return n === null ? null : this.negative() ? -n : n;
  });

  protected readonly ready = computed(() => {
    if (!this.amount()) return false;
    return this.kind() === 'transfer' ? !!this.from() && !!this.to() && this.from() !== this.to() : !!this.item() && !!this.wallet();
  });

  /** Expense and income items in Budget order, grouped by category; anything without a plan this month last. */
  protected readonly groups = computed(() => {
    const k = this.kind() as 'expense' | 'income';
    const list = (k === 'income' ? this.boot()?.incomeItems : this.boot()?.expenseItems) ?? [];
    const s = this.summary();
    const figures = new Map<string, ItemFigures>(((k === 'income' ? s?.incomeItems : s?.expenseItems) ?? []).map((f) => [f.name, f]));
    const budgeted = (name: string) => !!figures.get(name)?.planned;
    // Categories in [MASTER] order (Summary lists them that way), then any others as Budget meets them.
    const order = [...new Set([...(k === 'expense' ? (s?.categories ?? []).map((c) => c.name) : []), ...list.map((i) => i.category)])];
    const groups = order
      .map((cat) => ({ name: cat, tiles: list.filter((i) => i.category === cat && budgeted(i.name)).map((i) => this.tile(k, i.name, i.emoji, i.category, figures.get(i.name))) }))
      .filter((g) => g.tiles.length);
    const loose = list.filter((i) => !budgeted(i.name)).sort((a, b) => Number(a.name === SELISIH) - Number(b.name === SELISIH));
    if (loose.length) groups.push({ name: S.entry.notBudgeted, tiles: loose.map((i) => this.tile(k, i.name, i.emoji, i.category)) });
    return groups;
  });

  /** A tile shows the sheet's own difference as "left" (income: "to come"); the app adds nothing up. */
  private tile(k: 'expense' | 'income', name: string, emoji: string | null, category: string, f?: ItemFigures): Tile {
    const base = { name, emoji: emoji ?? '•' };
    if (!f?.planned) return { ...base, money: category, over: false, budgeted: false, pct: 0, aria: `${name}, ${S.entry.notInBudgetAria}` };
    const diff = f.diff ?? 0;
    const over = k === 'expense' && diff < 0;
    const money =
      k === 'income' ? (diff > 0 ? S.entry.toCome(rp(diff)) : S.entry.allReceived) : over ? S.entry.over(rp(-diff)) : S.entry.left(rp(diff));
    return { ...base, money, over, budgeted: true, pct: Math.max(0, Math.min(1, (f.actual ?? 0) / f.planned)), aria: `${name}, ${money}` };
  }

  /** What this entry already counts for in the sheet's figures, when editing it in place. */
  private prior(match: (e: Entry) => boolean) {
    const e = this.original();
    return e && e.kind === this.kind() && e.date.slice(0, 7) === this.month() && match(e) ? e.amount : 0;
  }

  protected balance(w: string) {
    return this.summary()?.wallets.find((x) => x.name === w)?.balance ?? null;
  }

  protected readonly after = computed(() => {
    const n = (this.amount() ?? 0) - this.prior((e) => e.from === this.from() && e.to === this.to());
    const fb = this.balance(this.from()) ?? 0;
    const tb = this.balance(this.to()) ?? 0;
    return [
      { name: this.from(), before: fb, after: fb - n - this.fee(), up: false },
      { name: this.to(), before: tb, after: tb + n, up: true },
    ];
  });

  protected readonly warn = computed(() => {
    if (this.kind() === 'transfer') return this.after()[0].after < 0;
    const f = this.figure();
    return this.kind() === 'expense' && !!f?.planned && this.leftAfter() < 0;
  });

  private figure() {
    const s = this.summary();
    return ((this.kind() === 'income' ? s?.incomeItems : s?.expenseItems) ?? []).find((x) => x.name === this.item());
  }

  private leftAfter() {
    const n = (this.amount() ?? 0) - this.prior((e) => e.item === this.item());
    return (this.figure()?.diff ?? 0) - n;
  }

  /** The line above save: what this entry does to the item's budget, or to the From wallet. */
  protected readonly preview = computed(() => {
    const k = this.kind();
    if (k === 'transfer') {
      const [a] = this.after();
      if (a.after < 0) return S.entry.belowZero(this.from(), rp(-a.after));
      return this.fee() ? S.entry.feeFrom(rp(this.fee()), this.from()) : S.entry.noFeeLine(this.from(), this.to());
    }
    const item = this.item();
    if (!item) return S.entry.pickItem;
    if (!this.figure()?.planned) return S.entry.notInBudget(item);
    const left = this.leftAfter();
    if (k === 'income') return left > 0 ? S.entry.toComeAfter(rp(left)) : S.entry.fullyReceived(item);
    return left >= 0 ? S.entry.leftAfter(rp(left), item) : S.entry.goesOver(item, rp(-left));
  });

  protected readonly walletLabel = computed(() => (this.kind() === 'income' ? S.entry.receivedInto : S.entry.paidFrom));
  protected readonly sheetTitle = computed(() => {
    const s = this.walletSheet();
    return s === 'from' ? S.entry.moveFrom : s === 'to' ? S.entry.moveTo : this.walletLabel();
  });
  protected readonly sheetSelected = computed(() => {
    const s = this.walletSheet();
    return s === 'from' ? this.from() : s === 'to' ? this.to() : this.wallet();
  });

  protected readonly repeats = computed(() => this.store.recentTransfers(3));
  protected readonly feeText = computed(() => (this.fee() ? S.entry.feeLabel(grouped(this.fee())) : S.entry.noFee));
  protected readonly feeTypedValue = computed(() => (FEES.includes(this.fee()) || !this.fee() ? '' : grouped(this.fee())));
  protected readonly dateOptions = computed(() => {
    const opts = [today(), addDays(today(), -1)];
    const e = this.original();
    return e && !opts.includes(e.date) ? [e.date, ...opts] : opts;
  });

  constructor() {

    // Default wallets: the last one used for each kind, then the sheet's order.
    effect(() => {
      const names = this.walletNames();
      if (!names.length || this.editing()) return;
      untracked(() => {
        const ordered = this.store.ordered(names, 'wallets');
        const last = (k: Kind) => this.store.lastWallet(k) ?? ordered[0];
        this.wallets.update((w) => ({ expense: w.expense || last('expense'), income: w.income || last('income') }));
        if (!this.from()) this.from.set(ordered[0]);
        if (!this.to()) this.to.set(ordered.find((n) => n !== this.from()) ?? '');
      });
    });

    // Editing: fill the form from the loaded row once; a background list refresh must not undo typing.
    let filled = false;
    effect(() => {
      const e = this.original();
      if (!e || filled) return;
      filled = true;
      untracked(() => {
        this.kind.set(e.kind);
        if (e.kind === 'transfer') {
          this.from.set(e.from!);
          this.to.set(e.to!);
        } else {
          this.items.update((i) => ({ ...i, [e.kind]: e.item! }));
          this.wallets.update((w) => ({ ...w, [e.kind]: e.wallet! }));
        }
        this.amountText.set(grouped(e.amount));
        this.negative.set(e.amount < 0);
        this.date.set(e.date);
        this.description.set(e.description);
      });
    });

    // The tiles and balances come from the chosen date's month in Summary.
    effect(() => {
      const m = this.month();
      const at = this.store.summaries()[m]?.at;
      const listAt = this.store.lists()[m]?.at;
      untracked(() => {
        if (this.store.stale(at)) this.store.loadSummary(m);
        if (this.store.stale(listAt)) this.store.loadList(m);
      });
    });
  }

  protected day(d: string) {
    return relDay(d, { today: S.today, yesterday: S.yesterday });
  }

  protected plain(n: number | null) {
    return n === null ? '—' : `${n < 0 ? '−' : ''}${grouped(n)}`;
  }

  setKind(k: Kind) {
    this.kind.set(k);
    if (k === 'transfer') this.negative.set(false);
    this.error.set('');
    this.confirmNegative = false;
  }

  protected pickItem(name: string) {
    this.items.update((i) => ({ ...i, [this.kind()]: name }));
    this.error.set('');
  }

  protected pickWallet(w: string) {
    const side = this.walletSheet();
    if (side === 'pay') this.wallets.update((x) => ({ ...x, [this.kind()]: w }));
    else if ((side === 'from' && w === this.to()) || (side === 'to' && w === this.from())) this.swap();
    else (side === 'from' ? this.from : this.to).set(w);
    this.walletSheet.set(null);
  }

  protected swap() {
    const f = this.from();
    this.from.set(this.to());
    this.to.set(f);
  }

  protected repeat(e: Entry) {
    this.from.set(e.from!);
    this.to.set(e.to!);
    this.amountText.set(grouped(e.amount));
    this.amountTouched = true;
    this.description.set(e.description);
  }

  protected pickDate(v: string) {
    if (v) this.date.set(v);
    this.dateOpen.set(false);
  }

  protected typedFee(text: string) {
    this.fee.set(parseRp(text) ?? 0);
    this.feeOpen.set(false);
  }

  onAmount(el: HTMLInputElement) {
    this.amountTouched = true;
    this.confirmNegative = false;
    this.error.set('');
    const n = parseRp(el.value);
    const text = n === null ? '' : grouped(n);
    this.amountText.set(text);
    el.value = text; // keep the field in step with the grouping
  }

  toggleNegative() {
    this.negative.update((v) => !v);
    this.amountTouched = true;
    this.confirmNegative = false;
  }

  close() {
    goBack(() => this.router.navigateByUrl(this.editing() ? '/activity' : '/'));
  }

  /** Client-side check mirroring the server's rule 10 and sign rules, so mistakes show before the round trip. */
  private draft(): Draft | null {
    const k = this.kind();
    const amount = this.amount();
    let err = '';
    if (k === 'transfer') {
      if (this.from() === this.to()) err = S.entry.errors.same;
    } else if (!this.item()) err = S.entry.errors.item;
    else if (!this.wallet()) err = S.entry.errors.wallet;
    else if (this.item() === SELISIH && amount !== null && amount < 0) err = S.entry.errors.selisih;
    if (!err && !amount) err = S.entry.errors.amount;
    this.error.set(err);
    if (err) return null;
    const base = { date: this.date() || today(), amount: amount!, description: this.description().trim() };
    if (k !== 'transfer') return { ...base, item: this.item(), wallet: this.wallet() };
    return { ...base, from: this.from(), to: this.to(), ...(this.fee() && !this.editing() ? { fee: this.fee() } : {}) };
  }

  async save(another: boolean) {
    if (this.busy()) return;
    const d = this.draft();
    if (!d) return;
    const k = this.kind();
    // Negative expense or income is allowed, once confirmed (sign rules).
    if (d.amount < 0 && !this.confirmNegative) {
      this.confirmNegative = true;
      this.error.set(S.entry.errors.confirmNegative(S.kinds[k].toLowerCase()));
      return;
    }
    const e = this.original();
    if (!e) {
      this.store.create(k, d); // optimistic: shows as "Not synced" until the sheet confirms
      const what = k === 'transfer' ? `${d.from} → ${d.to}` : k === 'income' ? S.entry.savedInto(d.item!, d.wallet!) : S.entry.savedFrom(d.item!, d.wallet!);
      if (this.offline()) this.toast.show({ text: S.entry.savedOffline(rp(Math.abs(d.amount)), what), icon: 'clock' }, 3400);
      else this.toast.show({ text: S.entry.saved(rp(Math.abs(d.amount)), what), icon: 'ok' });
      this.store.month.set(d.date.slice(0, 7));
      if (another) {
        this.amountText.set('');
        this.description.set('');
        this.negative.set(false);
        this.confirmNegative = false;
        this.amountInput()?.nativeElement.focus();
      } else {
        this.close();
      }
      return;
    }
    if (this.offline()) return this.error.set(S.entry.needsConnection);
    this.busy.set(true);
    try {
      await this.store.update(e, k, d);
      this.store.month.set(d.date.slice(0, 7));
      this.toast.show({ text: S.entry.changesSaved, icon: 'ok' });
      this.close();
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : S.errors['generic']);
    } finally {
      this.busy.set(false);
    }
  }
}
