import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Icon } from './icon';
import { dayTitle, fullDate, grouped, monthTitle, rp, signed } from './money';
import { Entry, Kind, Pending, Store, UNDO_MS } from './store';
import { S } from './strings';
import { MonthSheet, Sheet, Toast, WalletBadge } from './ui';

type Row = { key: string; kind: Kind; e: Entry; pending?: Pending };
type Cat = { name: string; items: { name: string; emoji: string }[] };

const keyOf = (e: Entry) => `${e.ref.block}-${e.ref.id}`;

/**
 * Activity: the month's expenses, income and transfers in one list, newest first, grouped by day.
 * Filters (type, wallet, category) live in the URL so Home's wallet links and Back keep them; so does the
 * open entry, so closing Edit returns to it.
 */
@Component({
  selector: 'app-activity',
  imports: [Icon, NgTemplateOutlet, RouterLink, MonthSheet, Sheet, WalletBadge],
  template: `
    <header class="title-row">
      <h1>{{ S.activity.title }}</h1>
      <button type="button" class="month" aria-haspopup="dialog" [attr.aria-label]="S.month.change(title())" (click)="monthOpen.set(true)">
        {{ title() }} <app-icon name="down" />
      </button>
    </header>
    <app-month-sheet [(open)]="monthOpen" />

    <div class="page">
      <div class="controls">
        <div class="totals">
          <div class="card total"><span class="label">{{ S.activity.in }}</span><strong class="pos">{{ rp(totals().in) }}</strong></div>
          <div class="card total"><span class="label">{{ S.activity.out }}</span><strong>{{ rp(totals().out) }}</strong></div>
        </div>
        <label class="search">
          <app-icon name="search" />
          <input type="search" [attr.aria-label]="S.activity.search" [placeholder]="S.activity.searchPlaceholder" [value]="q()"
            (input)="q.set($any($event.target).value)" />
          @if (q().trim()) {
            <button type="button" class="clear" [attr.aria-label]="S.activity.clearSearch" (click)="q.set('')"><app-icon name="close" /></button>
          }
        </label>
        <div class="filters">
          <button type="button" class="filter" [class.active]="!!type()" aria-haspopup="dialog" [attr.aria-label]="S.activity.typeAria(typeLabel())" (click)="sheet.set('type')">
            <span class="ellipsis">{{ typeLabel() }}</span><app-icon name="down" />
          </button>
          <button type="button" class="filter" [class.active]="!!wallet()" aria-haspopup="dialog" [attr.aria-label]="S.activity.walletAria(wallet() || S.activity.allWallets)" (click)="sheet.set('wallet')">
            <span class="ellipsis">{{ wallet() || S.activity.allWallets }}</span><app-icon name="down" />
          </button>
          <button type="button" class="filter" [class.active]="!!cat()" aria-haspopup="dialog" [attr.aria-label]="S.activity.categoryAria(catLabel())" (click)="sheet.set('cat')">
            <span class="ellipsis">{{ catLabel() }}</span><app-icon name="down" />
          </button>
        </div>
        @if (active().length) {
          <div class="showing">
            <span class="ellipsis">{{ S.activity.showing(active()) }}</span>
            <button type="button" class="link" (click)="clearFilters()">{{ S.activity.clearFilters }}</button>
          </div>
        }
      </div>

      @if (asOf(); as a) {
        <p class="meta" role="status">{{ a }}</p>
      }

      @for (d of days(); track d.date) {
        <section class="day">
          <h2 class="day-head"><span>{{ d.label }}</span><span>{{ d.total }}</span></h2>
          <div class="card">
            @for (r of d.rows; track r.key) {
              @if (r.pending; as p) {
                <div class="row entry">
                  <ng-container [ngTemplateOutlet]="body" [ngTemplateOutletContext]="{ $implicit: r }" />
                </div>
                @if (p.state === 'failed') {
                  <div class="row failed-line">
                    <span class="meta grow">{{ p.error }}</span>
                    <button type="button" class="link" (click)="store.retry(p.clientId)">{{ S.sync.retry }}</button>
                    <button type="button" class="link danger" (click)="store.discard(p.clientId)">{{ S.sync.discard }}</button>
                  </div>
                }
              } @else {
                <button type="button" class="row entry" aria-haspopup="dialog" (click)="openEntry(r.e)">
                  <ng-container [ngTemplateOutlet]="body" [ngTemplateOutletContext]="{ $implicit: r }" />
                </button>
              }
            }
          </div>
        </section>
      } @empty {
        @if (list()) {
          <div class="empty none">
            <span class="big-badge" aria-hidden="true"><app-icon name="activity" /></span>
            @if (q().trim()) {
              <strong>{{ S.activity.noMatchTitle }}</strong>
              <p>{{ S.activity.noMatchText(title(), q().trim()) }}</p>
              <button type="button" class="btn pill" (click)="q.set('')">{{ S.activity.clearSearch }}</button>
            } @else if (monthEmpty()) {
              <strong>{{ S.activity.emptyMonthTitle(title()) }}</strong>
              <p>{{ S.activity.emptyMonthText }}</p>
              <a class="btn primary pill" routerLink="/add">{{ S.home.addEntry }}</a>
            } @else {
              <strong>{{ S.activity.noFilterTitle }}</strong>
              <p>{{ S.activity.noFilterText }}</p>
            }
          </div>
        }
      }
    </div>

    <ng-template #body let-r>
      <span class="icons" aria-hidden="true">
        <app-wallet [name]="r.e.wallet ?? r.e.from" />
        @if (r.kind === 'transfer') {
          <app-wallet class="to" [name]="r.e.to" />
        }
      </span>
      <span class="lines">
        <span class="ellipsis">{{ entryTitle(r.e) }}</span>
        <span class="meta-line">
          @if (r.pending; as p) {
            <span class="tag" [class.failed]="p.state === 'failed'">
              <app-icon name="clock" />{{ p.state === 'failed' ? S.sync.failed : S.sync.notSynced }}
            </span>
          }
          <span class="meta ellipsis">{{ meta(r.e) }}</span>
        </span>
      </span>
      <span class="amount" [class]="tone(r.e)">{{ amount(r.e) }}</span>
    </ng-template>

    <app-sheet [open]="sheet() === 'type'" (openChange)="!$event && sheet.set(null)" [label]="S.activity.type">
      <h2 class="title sheet-title">{{ S.activity.type }}</h2>
      @for (o of typeOptions(); track o.value) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="o.value === type()" (click)="setType(o.value)">
          <span class="grow">{{ o.label }}</span><span class="meta">{{ o.count }}</span>
          @if (o.value === type()) { <app-icon name="check" class="tick" /> }
        </button>
      }
    </app-sheet>

    <app-sheet [open]="sheet() === 'wallet'" (openChange)="!$event && sheet.set(null)" [label]="S.activity.wallet">
      <h2 class="title sheet-title">{{ S.activity.wallet }}</h2>
      <button type="button" class="sheet-row" [attr.aria-pressed]="!wallet()" (click)="setFilter({ wallet: null })">
        <span class="badge" aria-hidden="true"><app-icon name="grid" class="small" /></span>
        <span class="grow">{{ S.activity.allWallets }}</span>
        @if (!wallet()) { <app-icon name="check" class="tick" /> }
      </button>
      @for (w of walletNames(); track w) {
        <button type="button" class="sheet-row" [attr.aria-pressed]="w === wallet()" (click)="setFilter({ wallet: w })">
          <app-wallet [name]="w" />
          <span class="grow">{{ w }}</span>
          @if (w === wallet()) { <app-icon name="check" class="tick" /> }
        </button>
      }
    </app-sheet>

    <app-sheet [open]="sheet() === 'cat'" (openChange)="!$event && sheet.set(null)" [label]="S.activity.category">
      <h2 class="title">{{ S.activity.category }}</h2>
      <p class="meta hint">{{ S.activity.categoryHint }}</p>
      <button type="button" class="sheet-row" [attr.aria-pressed]="!cat()" (click)="setCat(null)">
        <span class="grow">{{ S.activity.allCategories }}</span>
        @if (!cat()) { <app-icon name="check" class="tick" /> }
      </button>
      @for (g of cats(); track g.name) {
        <button type="button" class="sheet-row group" [attr.aria-pressed]="cat() === 'c:' + g.name" (click)="setCat('c:' + g.name)">
          <span class="grow"><strong>{{ g.name }}</strong> {{ S.activity.allItems }}</span>
          <span class="meta">{{ count('c:' + g.name) }}</span>
          @if (cat() === 'c:' + g.name) { <app-icon name="check" class="tick" /> }
        </button>
        @for (i of g.items; track i.name) {
          <button type="button" class="sheet-row" [attr.aria-pressed]="cat() === 'i:' + i.name" (click)="setCat('i:' + i.name)">
            <span class="badge" aria-hidden="true">{{ i.emoji }}</span>
            <span class="grow">{{ i.name }}</span>
            <span class="meta">{{ count('i:' + i.name) }}</span>
            @if (cat() === 'i:' + i.name) { <app-icon name="check" class="tick" /> }
          </button>
        }
      }
    </app-sheet>

    <app-sheet [open]="!!selected() && sheet() !== 'confirm'" (openChange)="!$event && closeEntry()" [label]="S.activity.details">
      @if (selected(); as e) {
        <div class="detail">
          <span class="label">{{ S.kinds[e.kind] }} · #{{ e.ref.id }}</span>
          <strong class="hero" [class.pos]="tone(e) === 'pos'">{{ bigAmount(e) }}</strong>
          <span class="desc">{{ entryTitle(e) }}</span>
        </div>
        <dl class="fields">
          @if (e.kind === 'transfer') {
            <div><dt>{{ S.activity.from }}</dt><dd><app-wallet [name]="e.from!" style="--size: 1.5rem" />{{ e.from }}</dd></div>
            <div><dt>{{ S.activity.to }}</dt><dd><app-wallet [name]="e.to!" style="--size: 1.5rem" />{{ e.to }}</dd></div>
          } @else {
            <div><dt>{{ S.activity.item }}</dt><dd><span class="emoji" aria-hidden="true">{{ itemInfo().get(e.kind + ':' + e.item)?.emoji ?? '•' }}</span>{{ e.item }}</dd></div>
            <div><dt>{{ e.kind === 'income' ? S.activity.into : S.activity.from }}</dt><dd><app-wallet [name]="e.wallet!" style="--size: 1.5rem" />{{ e.wallet }}</dd></div>
          }
          <div><dt>{{ S.activity.date }}</dt><dd>{{ fullDate(e.date) }}</dd></div>
        </dl>
        <span class="two">
          <button type="button" class="btn big danger" [disabled]="offline()" (click)="sheet.set('confirm')">{{ S.activity.delete }}</button>
          <a class="btn big primary" [class.disabled]="offline()" [attr.aria-disabled]="offline()"
            [routerLink]="offline() ? null : ['/edit', e.kind, e.ref.id]">{{ S.activity.edit }}</a>
        </span>
        @if (offline()) {
          <p class="meta center">{{ S.entry.needsConnection }}</p>
        }
      }
    </app-sheet>

    <app-sheet [open]="sheet() === 'confirm'" (openChange)="!$event && sheet.set(null)" [label]="S.activity.deleteTitle">
      @if (selected(); as e) {
        <h2 class="title">{{ S.activity.deleteTitle }}</h2>
        <p class="confirm-text">{{ deleteText(e) }}</p>
        <span class="two">
          <button type="button" class="btn big plain" (click)="sheet.set(null)">{{ S.activity.keep }}</button>
          <button type="button" class="btn big danger solid" (click)="remove(e)">{{ S.activity.delete }}</button>
        </span>
      }
    </app-sheet>
  `,
  styles: `
    .month {
      height: 2.75rem;
      margin-right: -0.375rem;
      padding: 0 0.375rem;
      border: 0;
      background: transparent;
      display: flex;
      align-items: center;
      gap: 0.375rem;
      font-size: 0.875rem;
    }
    .month app-icon {
      width: 0.75rem;
      height: 0.75rem;
      color: var(--secondary);
    }
    .controls {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .totals {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.625rem;
    }
    .total {
      padding: 0.75rem 0.875rem;
      border-radius: 0.875rem;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .total .label {
      font-size: 0.75rem;
    }
    .total strong {
      font-size: 1rem;
      font-weight: 600;
    }
    .search {
      height: 2.5rem;
      border-radius: 999px;
      border: 1px solid var(--control-border);
      background: var(--surface);
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0 0.375rem 0 0.875rem;
    }
    .search:focus-within {
      outline: 2px solid var(--link);
      outline-offset: -1px;
    }
    .search > app-icon {
      width: 1rem;
      height: 1rem;
      color: var(--secondary);
    }
    .search input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      padding: 0;
      color: var(--ink);
    }
    .search input::-webkit-search-cancel-button {
      display: none;
    }
    .clear {
      flex: none;
      width: 2rem;
      height: 2rem;
      border: 0;
      border-radius: 50%;
      background: var(--paper);
      color: var(--secondary);
      display: grid;
      place-items: center;
    }
    .clear app-icon {
      width: 0.875rem;
      height: 0.875rem;
    }
    .filters {
      display: flex;
      gap: 0.375rem;
    }
    .filter {
      flex: 1;
      min-width: 0;
      height: 2.25rem;
      padding: 0 0.625rem 0 0.75rem;
      border-radius: 999px;
      border: 1px solid var(--control-border);
      background: var(--surface);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem;
      font-size: 0.8125rem;
      color: var(--ink);
    }
    .filter.active {
      border-color: var(--press);
    }
    .filter app-icon {
      width: 0.75rem;
      height: 0.75rem;
      color: var(--secondary);
    }
    .showing {
      margin-top: -0.25rem;
      padding: 0 0.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.75rem;
      color: var(--secondary);
    }
    .showing .link {
      flex: none;
      font-size: 0.75rem;
    }
    .day {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .day-head {
      display: flex;
      justify-content: space-between;
      padding: 0 0.25rem;
      font-size: 0.71875rem;
      font-weight: 400;
      color: var(--secondary);
    }
    .day-head span:first-child {
      font-weight: 600;
    }
    .row.entry {
      padding: 0.75rem 0.875rem;
    }
    .icons {
      position: relative;
      flex: none;
    }
    .icons .to {
      --size: 1.25rem;
      position: absolute;
      right: -0.25rem;
      bottom: -0.25rem;
      background: var(--surface);
      box-shadow: 0 0 0 1px var(--border);
    }
    .meta-line {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      min-width: 0;
    }
    .tag app-icon {
      width: 0.625rem;
      height: 0.625rem;
    }
    .failed-line {
      border-top: 0 !important;
      padding-top: 0;
      padding-left: 3.75rem;
      min-height: 0;
    }
    .none {
      padding: 3rem 0.75rem;
    }
    .none .big-badge {
      width: 3rem;
      height: 3rem;
      background: var(--segment-track);
    }
    .hint {
      padding: 0.125rem 0 0.375rem;
    }
    .sheet-row.group {
      min-height: 2.75rem;
      padding-top: 0.75rem;
      font-size: 0.8125rem;
      color: var(--secondary);
    }
    .sheet-row.group strong {
      font-weight: 600;
    }
    .sheet-row .badge {
      width: 1.875rem;
      height: 1.875rem;
    }
    .small {
      width: 1rem;
      height: 1rem;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding-bottom: 1rem;
    }
    .hero {
      font-size: 1.625rem;
      font-weight: 600;
      letter-spacing: -0.015em;
    }
    .desc {
      font-size: 0.9375rem;
    }
    .fields {
      margin: 0 0 1rem;
      border-top: 1px solid var(--divider);
    }
    .fields div {
      display: flex;
      justify-content: space-between;
      padding: 0.625rem 0;
      border-bottom: 1px solid var(--divider);
    }
    .fields dt {
      color: var(--secondary);
    }
    .fields dd {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .fields .emoji {
      width: 1.5rem;
      height: 1.5rem;
      border-radius: 50%;
      background: var(--paper);
      display: grid;
      place-items: center;
      font-size: 0.8125rem;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.625rem;
    }
    .btn.plain {
      color: var(--ink);
    }
    .btn.disabled {
      opacity: 0.55;
      pointer-events: none;
    }
    .center {
      padding-top: 0.5rem;
      text-align: center;
    }
    .confirm-text {
      padding: 0.5rem 0 1rem;
      color: var(--secondary);
      line-height: 1.5;
    }
  `,
})
export class Activity {
  protected readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly S = S;
  protected readonly rp = rp;
  protected readonly fullDate = fullDate;

  /** URL query params. type: expense|income|transfer; cat: "c:<category>" or "i:<item>"; entry: "<block>-<id>". */
  readonly type = input<Kind | undefined>();
  readonly wallet = input<string | undefined>();
  readonly cat = input<string | undefined>();
  readonly entry = input<string | undefined>();

  protected readonly q = signal('');
  protected readonly monthOpen = signal(false);
  protected readonly sheet = signal<'type' | 'wallet' | 'cat' | 'confirm' | null>(null);
  protected readonly offline = signal(!navigator.onLine);

  protected readonly title = computed(() => monthTitle(this.store.month()));
  private readonly stamped = computed(() => this.store.lists()[this.store.month()]);
  protected readonly list = computed(() => this.stamped()?.data);
  private readonly boot = computed(() => this.store.boot()?.data);
  protected readonly walletNames = computed(() => (this.boot()?.wallets ?? []).map((w) => w.name));

  protected readonly asOf = computed(() => {
    const err = this.store.errors()[`list:${this.store.month()}`];
    return err ?? '';
  });

  /** item → category and emoji, per kind (Selisih saldo is both an expense and an income item). */
  protected readonly itemInfo = computed(() => {
    const m = new Map<string, { category: string; emoji: string }>();
    for (const [k, list] of [['expense', this.boot()?.expenseItems], ['income', this.boot()?.incomeItems]] as const)
      for (const i of list ?? []) m.set(`${k}:${i.name}`, { category: i.category, emoji: i.emoji ?? '•' });
    return m;
  });

  /** Categories in [MASTER] order for expenses, then income's, each with its items in Budget order. */
  protected readonly cats = computed<Cat[]>(() => {
    const out = new Map<string, Cat>();
    const order = (this.store.summaries()[this.store.month()]?.data.categories ?? []).map((c) => c.name);
    for (const c of order) out.set(c, { name: c, items: [] });
    for (const i of [...(this.boot()?.expenseItems ?? []), ...(this.boot()?.incomeItems ?? [])]) {
      const g = out.get(i.category) ?? out.set(i.category, { name: i.category, items: [] }).get(i.category)!;
      if (!g.items.some((x) => x.name === i.name)) g.items.push({ name: i.name, emoji: i.emoji ?? '•' });
    }
    return [...out.values()].filter((g) => g.items.length);
  });

  /** Every row of the month: saves still on their way, then the sheet's rows (minus deletes waiting out Undo). */
  private readonly all = computed<Row[]>(() => {
    const m = this.store.month();
    const pending = this.store
      .outbox()
      .filter((p) => p.draft.date.startsWith(`${m}-`))
      .map((p) => ({ key: p.clientId, kind: p.kind, e: { ...p.draft, kind: p.kind, ref: { tab: 'Transactions', block: p.kind, id: 0 } } as Entry, pending: p }));
    const loaded = (this.list() ?? []).filter((e) => !this.store.isHeld(e)).map((e) => ({ key: keyOf(e), kind: e.kind, e }));
    return [...pending, ...loaded];
  });

  protected readonly monthEmpty = computed(() => !this.all().length);

  private matchCat(r: Row, cat: string) {
    if (r.kind === 'transfer') return false;
    if (cat.startsWith('i:')) return r.e.item === cat.slice(2);
    return this.itemInfo().get(`${r.kind}:${r.e.item}`)?.category === cat.slice(2);
  }

  private matchWallet(r: Row, w: string) {
    return r.e.wallet === w || r.e.from === w || r.e.to === w;
  }

  private readonly rows = computed(() => {
    const [t, w, c] = [this.type(), this.wallet(), this.cat()];
    const q = this.q().trim().toLowerCase();
    return this.all().filter(
      (r) =>
        (!t || r.kind === t) &&
        (!w || this.matchWallet(r, w)) &&
        (!c || this.matchCat(r, c)) &&
        (!q || `${r.e.description} ${r.e.item ?? ''}`.toLowerCase().includes(q)),
    );
  });

  protected readonly days = computed(() => {
    const byDate = new Map<string, Row[]>();
    for (const r of this.rows()) byDate.set(r.e.date, [...(byDate.get(r.e.date) ?? []), r]);
    return [...byDate.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([date, rows]) => {
        const s = sums(rows);
        return { date, rows, label: dayTitle(date), total: [s.in ? `+${grouped(s.in)}` : '', s.out ? `−${grouped(s.out)}` : ''].filter(Boolean).join('  ') };
      });
  });

  /** The month's In and Out, as the list shows them: confirmed rows only, whatever the filters. */
  protected readonly totals = computed(() => sums(this.all()));

  protected readonly typeOptions = computed(() =>
    [undefined, 'expense', 'income', 'transfer'].map((v) => ({
      value: v as Kind | undefined,
      label: v ? S.activity.types[v] : S.activity.allTypes,
      count: this.countOf((r) => !v || r.kind === v),
    })),
  );
  protected readonly typeLabel = computed(() => (this.type() ? S.activity.types[this.type()!] : S.activity.allTypes));
  protected readonly catLabel = computed(() => {
    const c = this.cat();
    if (!c) return S.activity.allCategories;
    const name = c.slice(2);
    if (c.startsWith('c:')) return name;
    const emoji = this.itemInfo().get(`expense:${name}`)?.emoji ?? this.itemInfo().get(`income:${name}`)?.emoji;
    return emoji && emoji !== '•' ? `${emoji} ${name}` : name;
  });
  protected readonly active = computed(() =>
    [this.type() ? this.typeLabel() : '', this.wallet() ?? '', this.cat()?.slice(2) ?? ''].filter(Boolean),
  );

  protected readonly selected = computed(() => {
    const k = this.entry();
    return k ? this.all().find((r) => !r.pending && r.key === k)?.e : undefined;
  });

  constructor() {
    const stop = new AbortController();
    inject(DestroyRef).onDestroy(() => stop.abort());
    addEventListener('online', () => this.offline.set(false), { signal: stop.signal });
    addEventListener('offline', () => this.offline.set(true), { signal: stop.signal });
    // untracked: see Home; the load's busy/error signals must not re-trigger this effect.
    effect(() => {
      const m = this.store.month();
      const at = this.store.lists()[m]?.at;
      const sumAt = this.store.summaries()[m]?.at;
      untracked(() => {
        if (this.store.stale(at)) this.store.loadList(m);
        if (this.store.stale(sumAt)) this.store.loadSummary(m);
      });
    });
  }

  private countOf(fn: (r: Row) => boolean) {
    const n = this.all().filter(fn).length;
    return n ? String(n) : '';
  }

  protected count(cat: string) {
    return this.countOf((r) => this.matchCat(r, cat));
  }

  protected setFilter(params: Record<string, string | null>) {
    this.sheet.set(null);
    this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Picking Transfers clears the category, and a category clears Transfers: transfers have none. */
  protected setType(v: Kind | undefined) {
    this.setFilter({ type: v ?? null, ...(v === 'transfer' ? { cat: null } : {}) });
  }

  protected setCat(v: string | null) {
    this.setFilter({ cat: v, ...(v && this.type() === 'transfer' ? { type: null } : {}) });
  }

  protected clearFilters() {
    this.setFilter({ type: null, wallet: null, cat: null });
  }

  protected openEntry(e: Entry) {
    this.router.navigate([], { queryParams: { entry: keyOf(e) }, queryParamsHandling: 'merge' });
  }

  protected closeEntry() {
    this.sheet.set(null);
    this.router.navigate([], { queryParams: { entry: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** The row goes at once; the delete is sent only after the Undo window. */
  protected remove(e: Entry) {
    this.closeEntry();
    const undo = this.store.holdDelete(e, (message) => this.toast.show({ text: message }, 5000));
    this.toast.show(
      {
        text: S.activity.deleted(this.entryTitle(e)),
        action: {
          label: S.activity.undo,
          run: () => {
            undo();
            setTimeout(() => this.toast.show({ text: S.activity.restored }));
          },
        },
      },
      UNDO_MS,
    );
  }

  protected entryTitle(e: Entry) {
    return e.description || e.item || S.kinds[e.kind];
  }

  protected meta(e: Entry) {
    return e.kind === 'transfer' ? S.activity.transferMeta(e.from!, e.to!) : `${e.item} · ${e.wallet}`;
  }

  private out(e: Entry) {
    return (e.kind === 'expense') === e.amount > 0;
  }

  protected tone(e: Entry) {
    return e.kind === 'transfer' ? 'move' : this.out(e) ? '' : 'pos';
  }

  protected amount(e: Entry) {
    return e.kind === 'transfer' ? signed(e.amount, '') : signed(Math.abs(e.amount), this.out(e) ? '−' : '+');
  }

  protected bigAmount(e: Entry) {
    return e.kind === 'transfer' ? rp(e.amount) : `${this.out(e) ? '−' : '+'}${rp(Math.abs(e.amount))}`;
  }

  protected deleteText(e: Entry) {
    const a = rp(Math.abs(e.amount));
    if (e.kind === 'transfer') return S.activity.deleteTransfer(a, e.from!, e.to!);
    return e.kind === 'income' ? S.activity.deleteIncome(a, e.wallet!, e.item!) : S.activity.deleteExpense(a, e.wallet!, e.item!);
  }
}

/**
 * In and out of the listed rows: expenses out, income in (transfers move money, they are neither).
 * Only rows the sheet has confirmed count; a pending or failed save is shown but not added up.
 */
function sums(rows: Row[]) {
  let out = 0;
  let inn = 0;
  for (const r of rows) {
    if (r.pending) continue;
    if (r.kind === 'expense') out += r.e.amount;
    if (r.kind === 'income') inn += r.e.amount;
  }
  return { out, in: inn };
}
