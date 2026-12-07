import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiError } from './api';
import { Icon } from './icon';
import { grouped, monthTitle, parseRp, pct, rp, shiftMonth } from './money';
import { ItemFigures, SELISIH, Store } from './store';
import { S } from './strings';
import { MonthSheet, Sheet, Toast } from './ui';

type Kind = 'expense' | 'income';
type Row = { name: string; emoji: string; category: string; f?: ItemFigures };

const plannedCount = (figs: ItemFigures[] | undefined) => (figs ?? []).filter((f) => f.planned).length;

/** Budget: the month's plan as Summary computes it; planned amounts are edited one Budget cell at a time. */
@Component({
  selector: 'app-budget',
  imports: [Icon, MonthSheet, Sheet],
  template: `
    <header class="title-row">
      <h1>{{ S.tabs.budget }}</h1>
      <button type="button" class="month" aria-haspopup="dialog" [attr.aria-label]="S.month.change(title())" (click)="monthOpen.set(true)">
        {{ title() }} <app-icon name="down" />
      </button>
    </header>

    <div class="page">
      @if (!sum()) {
        <p class="card pad muted" role="status">{{ error() || S.budget.notLoaded }}</p>
      } @else if (empty()) {
        <div class="card empty">
          <span class="badge big" aria-hidden="true"><app-icon name="budget" /></span>
          <h2 class="title">{{ S.budget.emptyTitle(title()) }}</h2>
          <p class="label">{{ S.budget.emptyText(prevName()) }}</p>
          <div class="actions">
            <button type="button" class="btn primary big" [disabled]="!canCopy()" [attr.aria-busy]="copying()" (click)="copy()">{{ S.budget.copyLast }}</button>
            <button type="button" class="link" (click)="byHand.set(true)">{{ S.budget.byHand }}</button>
          </div>
        </div>
        @if (prevSum(); as p) {
          <div class="reference">
            <span class="label">{{ S.budget.reference(prevTitle()) }}</span>
            <span class="line"><span>{{ S.budget.refExpenses(plannedCount(p.expenseItems)) }}</span><span>{{ rp(p.expenseTotal?.planned) }}</span></span>
            <span class="line"><span>{{ S.budget.refIncome(plannedCount(p.incomeItems)) }}</span><span>{{ rp(p.incomeTotal?.planned) }}</span></span>
          </div>
        }
      } @else {
        @if (sum()!.categoryTotal; as t) {
          <div class="card pad spent">
            <span class="label">{{ S.budget.spent }}</span>
            <span class="big-line"><strong>{{ rp(t.actual) }}</strong><span class="muted">{{ S.budget.of(rp(t.planned)) }}</span></span>
            <span class="bar" role="img" [attr.aria-label]="S.budget.usedAria(pct(t.pctUsed))"><span [style.width]="width(t.pctUsed)" [class.over]="(t.left ?? 0) < 0"></span></span>
            <span class="label">{{ (t.left ?? 0) < 0 ? S.budget.over(rp(-t.left!), pct(t.pctUsed)) : S.budget.left(rp(t.left), pct(t.pctUsed)) }}</span>
          </div>
        }

        <section class="stack">
          <h2 class="section-title">{{ S.budget.categories }}</h2>
          <div class="card cats">
            @for (c of sum()!.categories ?? []; track c.name) {
              <div class="cat">
                <span class="line"><span>{{ c.name }}</span><span>{{ rp(c.actual) }} <span class="muted">/ {{ rp(c.planned) }}</span></span></span>
                <span class="bar thin" aria-hidden="true"><span [style.width]="width(c.pctUsed)" [class.over]="(c.actual ?? 0) > (c.planned ?? 0)"></span></span>
              </div>
            }
          </div>
        </section>

        <section class="stack">
          <h2 class="section-title">{{ S.budget.items }}</h2>
          <div class="segmented" role="tablist" [attr.aria-label]="S.budget.itemType">
            @for (k of kinds; track k) {
              <button type="button" role="tab" [attr.aria-selected]="kind() === k" (click)="kind.set(k); showAll.set(false)">
                {{ k === 'expense' ? S.budget.expenses : S.budget.income }}
              </button>
            }
          </div>
          @if (planned().length) {
            <div class="card">
              @for (r of planned(); track r.name) {
                <button type="button" class="row" aria-haspopup="dialog" (click)="open(r)">
                  <span class="badge" aria-hidden="true">{{ r.emoji }}</span>
                  <span class="lines"><span>{{ r.name }}</span><span class="meta">{{ r.category }}</span></span>
                  <span class="lines end">
                    <span [class.neg]="over(r)">{{ rp(r.f!.actual) }}</span>
                    <span class="meta">{{ S.budget.of(rp(r.f!.planned)) }}</span>
                  </span>
                  <span class="bar thin item-bar" aria-hidden="true"><span [style.width]="width(used(r))" [class.over]="over(r)"></span></span>
                </button>
              }
            </div>
          }
          @if (unplanned().length) {
            <div class="section-head unplanned-head">
              <span class="label strong">{{ S.budget.notPlanned(unplanned().length) }}</span>
              <span class="meta">{{ S.budget.tapToPlan }}</span>
            </div>
            <div class="card">
              @for (r of shownUnplanned(); track r.name) {
                <button type="button" class="row" aria-haspopup="dialog" (click)="open(r)">
                  <span class="badge dim" aria-hidden="true">{{ r.emoji }}</span>
                  <span class="lines"><span class="muted">{{ r.name }}</span><span class="meta">{{ r.category }}</span></span>
                  <span class="lines end">
                    @if (r.f?.actual) {
                      <span [class.neg]="over(r)">{{ rp(r.f.actual) }}</span>
                      <span class="meta" [class.neg]="over(r)">{{ kind() === 'expense' ? S.budget.overUnplanned : S.budget.receivedUnplanned }}</span>
                    } @else {
                      <span class="meta">{{ S.budget.nothingPlanned }}</span>
                    }
                  </span>
                </button>
              }
              @if (unplanned().length > FEW) {
                <button type="button" class="row toggle" (click)="showAll.set(!showAll())">
                  {{ showAll() ? S.budget.showFewer : S.budget.showAll(unplanned().length) }}
                </button>
              }
            </div>
          }
          @if (canCopy()) {
            <button type="button" class="link copy" (click)="confirmOpen.set(true)">{{ S.budget.copyTo(prevName()) }}</button>
          }
        </section>
      }
    </div>

    <app-month-sheet [(open)]="monthOpen" />

    <app-sheet [(open)]="confirmOpen" [label]="S.budget.replaceTitle(title())">
      <h2 class="title">{{ S.budget.replaceTitle(title()) }}</h2>
      <p class="label sheet-text">{{ S.budget.replaceText(prevName(), monthName()) }}</p>
      <button type="button" class="btn primary big" [disabled]="offline()" [attr.aria-busy]="copying()" (click)="copy()">{{ S.budget.replace }}</button>
      <button type="button" class="btn big" (click)="confirmOpen.set(false)">{{ S.budget.cancel }}</button>
    </app-sheet>

    <app-sheet [open]="!!editing()" (openChange)="!$event && editing.set(null)" [label]="S.budget.editLabel">
      @if (editing(); as e) {
        <form class="edit" (submit)="$event.preventDefault(); save(e)">
          <span class="lines">
            <span class="label">{{ e.category }} · {{ title() }}</span>
            <span class="title">{{ e.emoji }} {{ e.name }}</span>
          </span>
          @if (!e.f?.planned) {
            <p class="note label">{{ S.budget.unplannedNote(title()) }}</p>
          }
          @if (e.f) {
            <span class="line"><span class="muted">{{ S.budget.actualSoFar }}</span><span [class.neg]="over(e)">{{ rp(e.f.actual) }}</span></span>
          }
          <label class="amount-box">
            <span class="label">{{ S.budget.planned }}</span>
            <span class="amount-line">
              <span class="rp">Rp</span>
              <input type="text" inputmode="numeric" autocomplete="off" placeholder="0" [attr.aria-label]="S.budget.plannedAria"
                [value]="amountText()" (input)="typed($event)" />
            </span>
          </label>
          @if (editError()) {
            <p class="error label" role="alert">{{ editError() }}</p>
          }
          <button type="submit" class="btn primary big" [disabled]="saving() || offline()" [attr.aria-busy]="saving()">
            {{ saving() ? S.budget.saving : e.f?.planned ? S.budget.save : S.budget.addToPlan }}
          </button>
          @if (offline()) {
            <p class="meta">{{ S.budget.offline }}</p>
          }
        </form>
      }
    </app-sheet>
  `,
  styles: `
    .month {
      height: 2.75rem;
      margin-right: -0.375rem;
      padding: 0 0.375rem;
      border: 0;
      background: none;
      color: var(--ink);
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }
    .month app-icon {
      width: 0.75rem;
      height: 0.75rem;
      color: var(--secondary);
    }
    .badge.big {
      width: 3.25rem;
      height: 3.25rem;
    }
    .badge.big app-icon {
      width: 1.5rem;
      height: 1.5rem;
    }
    .badge.dim {
      opacity: 0.6;
    }
    .empty .label {
      max-width: 18rem;
      line-height: 1.5;
    }
    .actions {
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding-top: 0.5rem;
    }
    .actions .link {
      min-height: 2.75rem;
      font-size: 0.875rem;
    }
    .reference {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0 0.125rem;
    }
    .line {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      font-variant-numeric: tabular-nums;
    }
    .spent {
      gap: 0.625rem;
    }
    .big-line {
      display: flex;
      align-items: baseline;
      gap: 0.375rem;
      font-variant-numeric: tabular-nums;
    }
    .big-line strong {
      font-size: 1.5rem;
      font-weight: 600;
      letter-spacing: -0.02em;
    }
    .bar {
      display: block;
      height: 0.5rem;
      border-radius: 0.25rem;
      background: var(--track);
      overflow: hidden;
    }
    .bar.thin {
      height: 0.375rem;
    }
    .bar > span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--press);
    }
    .bar > span.over {
      background: var(--neg);
    }
    .cats {
      padding: 0.375rem 1rem;
    }
    .cat {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      padding: 0.625rem 0;
    }
    .cat + .cat {
      border-top: 1px solid var(--divider);
    }
    .end {
      flex: none;
      align-items: flex-end;
      font-variant-numeric: tabular-nums;
    }
    .badge {
      font-size: 1.0625rem;
      line-height: 1;
    }
    /* The item's progress line runs under its text, aligned past the emoji badge. */
    .row:has(.item-bar) {
      flex-wrap: wrap;
      row-gap: 0.5rem;
    }
    .item-bar {
      flex-basis: 100%;
      margin-left: 2.875rem;
    }
    .unplanned-head {
      padding-top: 0.625rem;
    }
    .strong {
      font-weight: 600;
    }
    .toggle {
      justify-content: center;
      color: var(--link);
      font-weight: 500;
    }
    .copy {
      min-height: 2.75rem;
      font-size: 0.875rem;
    }
    .sheet-text {
      line-height: 1.5;
      padding-bottom: 0.75rem;
    }
    app-sheet .btn + .btn {
      margin-top: 0.25rem;
    }
    .edit {
      display: flex;
      flex-direction: column;
      gap: 0.875rem;
    }
    .edit .lines {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .note {
      margin: 0;
      padding: 0.75rem 0.875rem;
      border-radius: 0.75rem;
      background: var(--paper);
      line-height: 1.45;
    }
    .amount-box {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }
    .amount-line {
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid var(--control-border);
    }
    .amount-line:focus-within {
      border-bottom-color: var(--link);
    }
    .rp {
      font-size: 1.125rem;
      font-weight: 500;
      color: var(--secondary);
    }
    .amount-line input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: none;
      background: transparent;
      padding: 0;
      color: var(--ink);
      font: inherit;
      font-size: 1.75rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Budget {
  protected readonly store = inject(Store);
  private readonly toast = inject(Toast);
  protected readonly S = S;
  protected readonly rp = rp;
  protected readonly pct = pct;
  protected readonly FEW = 4;
  protected readonly kinds: Kind[] = ['expense', 'income'];

  protected readonly monthOpen = signal(false);
  protected readonly confirmOpen = signal(false);
  protected readonly kind = signal<Kind>('expense');
  protected readonly showAll = signal(false);
  protected readonly byHand = signal(false);
  protected readonly copying = signal(false);
  protected readonly editing = signal<Row | null>(null);
  protected readonly amountText = signal('');
  protected readonly editError = signal('');
  protected readonly saving = signal(false);
  protected readonly offline = this.store.offline;

  protected readonly title = computed(() => monthTitle(this.store.month()));
  protected readonly monthName = computed(() => this.title().split(' ')[0]);
  private readonly prev = computed(() => shiftMonth(this.store.month(), -1));
  protected readonly prevTitle = computed(() => monthTitle(this.prev()));
  protected readonly prevName = computed(() => this.prevTitle().split(' ')[0]);
  protected readonly sum = computed(() => this.store.summaries()[this.store.month()]?.data);
  protected readonly prevSum = computed(() => this.store.summaries()[this.prev()]?.data);
  protected readonly error = computed(() => this.store.errors()[`summary:${this.store.month()}`]);
  /** Summary lists planned items plus unplanned ones with spending; no planned amount on either side means no plan. */
  protected readonly empty = computed(() => {
    const s = this.sum();
    return !!s && !this.byHand() && !plannedCount(s.expenseItems) && !plannedCount(s.incomeItems);
  });
  protected readonly plannedCount = plannedCount;
  /** The month before must be on the Budget tab too. */
  protected readonly canCopy = computed(() => {
    const first = this.store.boot()?.data.months[0];
    return !this.offline() && !this.copying() && (!first || this.prev() >= first);
  });

  private readonly bootItems = computed(() => (this.kind() === 'expense' ? this.store.boot()?.data.expenseItems : this.store.boot()?.data.incomeItems) ?? []);
  private readonly emoji = computed(() => new Map(this.bootItems().map((i) => [i.name, i.emoji ?? '•'])));

  /** Planned items in Summary's order, with Summary's planned and actual. */
  protected readonly planned = computed<Row[]>(() => {
    const k = this.kind();
    const figs = (k === 'expense' ? this.sum()?.expenseItems : this.sum()?.incomeItems) ?? [];
    return figs.filter((f) => f.planned).map((f) => ({ name: f.name, category: f.category, emoji: this.emoji().get(f.name) ?? '•', f }));
  });

  /** Every other item of the Budget tab, in its order, Selisih saldo last. */
  protected readonly unplanned = computed<Row[]>(() => {
    const done = new Set(this.planned().map((r) => r.name));
    const figs = new Map(((this.kind() === 'expense' ? this.sum()?.expenseItems : this.sum()?.incomeItems) ?? []).map((f) => [f.name, f]));
    return this.bootItems()
      .filter((i) => !done.has(i.name))
      .sort((a, b) => Number(a.name === SELISIH) - Number(b.name === SELISIH))
      .map((i) => ({ name: i.name, category: i.category, emoji: i.emoji ?? '•', f: figs.get(i.name) }));
  });
  protected readonly shownUnplanned = computed(() => (this.showAll() ? this.unplanned() : this.unplanned().slice(0, this.FEW)));

  constructor() {
    // Same as Home: show the cached month at once, refresh when older than a minute. The month before
    // is loaded only for the empty state's reference figures.
    effect(() => {
      const m = this.store.month();
      const at = this.store.summaries()[m]?.at;
      untracked(() => {
        if (this.store.stale(at)) this.store.loadSummary(m);
      });
    });
    effect(() => {
      this.store.month();
      untracked(() => this.byHand.set(false));
    });
    effect(() => {
      if (!this.empty()) return;
      const p = this.prev();
      untracked(() => {
        if (!this.store.summaries()[p]) this.store.loadSummary(p);
      });
    });
  }

  protected width(share: number | null | undefined) {
    return `${Math.max(0, Math.min(100, Math.round((share ?? 0) * 100)))}%`;
  }

  /** Share of the plan used, as Add's item tiles show it. */
  protected used(r: Row) {
    return r.f?.planned ? (r.f.actual ?? 0) / r.f.planned : 0;
  }

  /** Only spending can run over; income above plan is good news. */
  protected over(r: Row) {
    return this.kind() === 'expense' && (r.f?.actual ?? 0) > (r.f?.planned ?? 0);
  }

  protected open(r: Row) {
    this.amountText.set(r.f?.planned ? grouped(r.f.planned) : '');
    this.editError.set('');
    this.editing.set(r);
  }

  protected typed(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const n = parseRp(input.value);
    input.value = n === null ? '' : grouped(n);
    this.amountText.set(input.value);
  }

  protected async save(r: Row) {
    const amount = parseRp(this.amountText()) ?? 0;
    const month = this.store.month();
    this.saving.set(true);
    this.editError.set('');
    try {
      await this.store.setPlanned(this.kind(), r.name, month, amount);
      this.editing.set(null);
      this.toast.show({ text: r.f?.planned ? S.budget.saved : S.budget.added(r.name, this.monthName()), icon: 'ok' });
    } catch (e) {
      this.editError.set(e instanceof ApiError ? e.message : S.errors['generic']);
    } finally {
      this.saving.set(false);
    }
  }

  protected async copy() {
    const prevName = this.prevName();
    this.copying.set(true);
    try {
      const n = await this.store.copyPlan(this.prev(), this.store.month());
      this.confirmOpen.set(false);
      this.toast.show({ text: S.budget.copied(prevName, n), icon: 'ok' }, 4000);
    } catch (e) {
      this.confirmOpen.set(false);
      this.toast.show({ text: e instanceof ApiError ? e.message : S.errors['generic'] }, 5000);
    } finally {
      this.copying.set(false);
    }
  }
}
