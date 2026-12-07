import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Band } from './band';
import { Icon } from './icon';
import { MonthNav } from './month-nav';
import { clock, dayTitle, monthTitle, rp } from './money';
import { Draft, Entry, Kind, Pending, Store } from './store';
import { S } from './strings';

type Row = { kind: Kind; draft: Draft; entry?: Entry; pending?: Pending };

/** Expenses, income and transfers for the month in one list, newest first, grouped by day with subtotals. */
@Component({
  selector: 'app-transactions',
  imports: [Band, MonthNav, RouterLink, NgTemplateOutlet, Icon],
  template: `
    <app-band [title]="title()">
      <app-month-nav bandNav />
      @if (list()) {
        <div class="note-figure">
          <span>{{ S.list.spent }}</span>
          <strong>{{ rp(totals().out) }}</strong>
        </div>
      }
    </app-band>
    <div class="page">
      <div class="filters">
        <div class="field">
          <label for="f-wallet">{{ S.list.filterWallet }}</label>
          <select id="f-wallet" [value]="wallet() ?? ''" (change)="filter('wallet', $any($event.target).value)">
            <option value="">{{ S.list.all }}</option>
            @for (w of walletNames(); track w) {
              <option [value]="w" [selected]="w === wallet()">{{ w }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label for="f-item">{{ S.list.filterItem }}</label>
          <select id="f-item" [value]="item() ?? ''" (change)="filter('item', $any($event.target).value)">
            <option value="">{{ S.list.all }}</option>
            @for (i of itemNames(); track i) {
              <option [value]="i" [selected]="i === item()">{{ i }}</option>
            }
          </select>
        </div>
      </div>

      <p class="sync" [class.error]="error()" role="status">{{ status() }}</p>

      @for (day of days(); track day.date) {
        <section class="day">
          <h2 class="day-head">
            <span>{{ dayTitle(day.date) }}</span>
            <span class="day-sum">
              @if (day.in) { <span [class.pos]="day.in > 0">{{ plus(day.in) }}</span> }
              @if (day.out) { <span>{{ rp(-day.out) }}</span> }
            </span>
          </h2>
          <ul class="ledger entries">
            @for (r of day.rows; track $index) {
              <li [class.pending]="r.pending" [class.failed]="r.pending?.state === 'failed'">
                @if (r.entry) {
                  <a [routerLink]="['/transactions', r.kind, r.entry.ref.id]" [attr.aria-label]="S.list.edit(label(r))">
                    <ng-container *ngTemplateOutlet="body; context: { $implicit: r }" />
                  </a>
                } @else {
                  <div class="row">
                    <ng-container *ngTemplateOutlet="body; context: { $implicit: r }" />
                  </div>
                  <p class="stamp" role="status">
                    @if (r.pending!.state === 'syncing') {
                      <span class="mark">{{ S.sync.syncing }}</span>
                    } @else {
                      <span class="mark">{{ S.sync.failed }}</span> {{ r.pending!.error }}
                      <button type="button" class="text" (click)="store.retry(r.pending!.clientId)">{{ S.sync.retry }}</button>
                      <button type="button" class="text danger" (click)="store.discard(r.pending!.clientId)">{{ S.sync.discard }}</button>
                    }
                  </p>
                }
              </li>
            }
          </ul>
        </section>
      } @empty {
        @if (list()) {
          <p class="muted">{{ wallet() || item() ? S.list.emptyFiltered : S.list.empty }}</p>
          @if (wallet() || item()) {
            <button type="button" class="text" (click)="clear()">{{ S.list.clear }}</button>
          }
        }
      }

      @if (days().length) {
        <dl class="ledger pairs month-sum">
          <div><dt>{{ S.list.monthIn }}</dt><dd [class.pos]="totals().in > 0">{{ plus(totals().in) }}</dd></div>
          <div class="sum"><dt>{{ S.list.monthOut }}</dt><dd>{{ rp(-totals().out) }}</dd></div>
        </dl>
      }
    </div>

    <ng-template #body let-r>
      <span class="badge" [class.in]="r.kind === 'income'"><app-icon [name]="icon(r.kind)" /></span>
      <span class="what">
        <strong>{{ r.draft.description || r.draft.item || S.kinds[r.kind] }}</strong>
        <small>
          <span class="visually-hidden">{{ S.kinds[r.kind] }}:</span>
          @if (r.kind === 'transfer') {
            {{ r.draft.from }} → {{ r.draft.to }}
          } @else {
            {{ r.draft.item }} · {{ r.draft.wallet }}
          }
        </small>
      </span>
      <span class="amt" [class.pos]="r.kind === 'income' && r.draft.amount > 0" [class.muted]="r.kind === 'transfer'">
        {{ sign(r) }}{{ rp(abs(r.draft.amount)) }}
      </span>
    </ng-template>
  `,
  styles: `
    .filters {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1rem;
      margin-bottom: 0.5rem;
    }
    .day {
      margin-top: 1.25rem;
    }
    .day-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 1rem;
      margin: 0;
      padding: 0 0.25rem 0.5rem;
      color: var(--muted);
      font-size: 0.875rem;
      font-weight: 500;
    }
    .day-sum {
      display: flex;
      gap: 0.75rem;
    }
    .badge.in {
      color: var(--pos);
    }
    .what {
      display: grid;
      min-width: 0;
    }
    .what strong {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .what small {
      color: var(--muted);
      font-size: 0.8125rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .month-sum {
      margin-top: 2rem;
    }
  `,
})
export class Transactions {
  protected readonly store = inject(Store);
  private readonly router = inject(Router);
  protected readonly S = S;
  protected readonly rp = rp;
  protected readonly dayTitle = dayTitle;
  protected readonly abs = Math.abs;
  protected icon(kind: Kind) {
    return ({ expense: 'out', income: 'in', transfer: 'transfer' } as const)[kind];
  }
  /** Filters live in the URL, so Home's wallet links and Back keep them. */
  readonly wallet = input<string | undefined>();
  readonly item = input<string | undefined>();

  protected readonly title = computed(() => monthTitle(this.store.month()));
  private readonly key = computed(() => `list:${this.store.month()}`);
  private readonly stamped = computed(() => this.store.lists()[this.store.month()]);
  protected readonly list = computed(() => this.stamped()?.data);
  protected readonly error = computed(() => this.store.errors()[this.key()]);
  protected readonly status = computed(() =>
    this.store.busy()[this.key()] ? S.sync.updating : this.error() ? this.error() : this.stamped() ? S.sync.asOf(clock(this.stamped()!.at)) : S.sync.never,
  );
  protected readonly walletNames = computed(() => (this.store.boot()?.data.wallets ?? []).map((w) => w.name));
  protected readonly itemNames = computed(() => {
    const b = this.store.boot()?.data;
    return [...new Set([...(b?.expenseItems ?? []), ...(b?.incomeItems ?? [])].map((i) => i.name))];
  });

  private readonly rows = computed<Row[]>(() => {
    const m = this.store.month();
    const pending = this.store.outbox().filter((p) => p.draft.date.startsWith(`${m}-`)).map((p) => ({ kind: p.kind, draft: p.draft, pending: p }));
    const loaded = (this.list() ?? []).map((e) => ({ kind: e.kind, draft: e, entry: e }));
    const [w, i] = [this.wallet(), this.item()];
    return [...pending, ...loaded].filter(
      (r) => (!w || r.draft.wallet === w || r.draft.from === w || r.draft.to === w) && (!i || r.draft.item === i),
    );
  });

  protected readonly days = computed(() => {
    const byDate = new Map<string, Row[]>();
    for (const r of this.rows()) byDate.set(r.draft.date, [...(byDate.get(r.draft.date) ?? []), r]);
    return [...byDate.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([date, rows]) => ({ date, rows, ...sums(rows) }));
  });
  protected readonly totals = computed(() => sums(this.rows()));

  constructor() {
    // untracked: see Home; the load's busy/error signals must not re-trigger this effect.
    effect(() => {
      const m = this.store.month();
      const at = this.store.lists()[m]?.at;
      untracked(() => this.store.stale(at) && this.store.loadList(m));
    });
  }

  filter(key: 'wallet' | 'item', value: string) {
    this.router.navigate([], { queryParams: { [key]: value || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  clear() {
    this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  plus(n: number) {
    return n > 0 ? `+${rp(n)}` : rp(n);
  }

  sign(r: Row) {
    if (r.kind === 'transfer') return '';
    const out = (r.kind === 'expense') === r.draft.amount > 0;
    return out ? '−' : '+';
  }

  label(r: Row) {
    return `${S.kinds[r.kind]} ${r.draft.description || r.draft.item || ''} ${rp(r.draft.amount)}`;
  }
}

/**
 * Display subtotals of the listed rows: expenses out, income in (transfers move money, they are neither).
 * Only rows the sheet has confirmed count; a pending or failed save is shown but not added up.
 */
function sums(rows: Row[]) {
  let out = 0;
  let inn = 0;
  for (const r of rows) {
    if (!r.entry) continue;
    if (r.kind === 'expense') out += r.draft.amount;
    if (r.kind === 'income') inn += r.draft.amount;
  }
  return { out, in: inn };
}
