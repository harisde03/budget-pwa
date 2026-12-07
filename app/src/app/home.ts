import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Band } from './band';
import { Icon } from './icon';
import { clock, monthTitle, relDay, rp, shiftMonth, signed } from './money';
import { Entry, Pending, Store } from './store';
import { S } from './strings';
import { MonthSheet, WalletBadge } from './ui';

type RecentRow = { key: string; title: string; meta: string; amount: string; tone: string; pending?: Pending };

/** Home: the month's figures from Summary, exactly as the sheet computes them. */
@Component({
  selector: 'app-home',
  imports: [Band, RouterLink, Icon, MonthSheet, WalletBadge],
  template: `
    <app-band>
      <div class="top">
        <button type="button" class="month" aria-haspopup="dialog" [attr.aria-label]="S.month.change(title())" (click)="monthOpen.set(true)">
          {{ title() }} <app-icon name="down" />
        </button>
        <span class="tools">
          <button type="button" class="tool" [attr.aria-label]="hide() ? S.home.show : S.home.hide" [attr.aria-pressed]="hide()"
            (click)="store.hideAmounts.set(!hide())">
            <app-icon [name]="hide() ? 'eyeOff' : 'eye'" />
          </button>
          <a class="tool" routerLink="/more" [attr.aria-label]="S.home.settings"><app-icon name="settings" /></a>
        </span>
      </div>
      @if (sum(); as s) {
        <div class="figure">
          <span class="caption">{{ S.home.endBalance }}</span>
          <strong>{{ money(s.endBalance) }}</strong>
          <span class="sub">
            <span>{{ S.home.startedAt(money(s.startBalance)) }}</span>
            <span aria-hidden="true">·</span>
            <span class="saved">{{ (s.savedThisMonth ?? 0) < 0 ? S.home.spent(money(-s.savedThisMonth!)) : S.home.saved('+' + money(s.savedThisMonth)) }}</span>
          </span>
        </div>
      }
    </app-band>
    <app-month-sheet [(open)]="monthOpen" />

    <div class="page body">
      @if (asOf(); as a) {
        <p class="meta" role="status">{{ a }}</p>
      }

      @switch (syncState()) {
        @case ('offline') {
          <div class="card sync offline" role="status">
            <span class="sync-icon"><app-icon name="offline" /></span>
            <span class="grow lines">
              <strong>{{ S.sync.offlineTitle }}</strong>
              <span>{{ S.sync.offlineText(store.outbox().length) }}</span>
            </span>
          </div>
        }
        @case ('failed') {
          <div class="card sync failed" role="status">
            <span class="sync-icon"><app-icon name="warn" /></span>
            <span class="grow lines">
              <strong>{{ S.sync.failedTitle }}</strong>
              <span>{{ S.sync.failedText(store.outbox().length, lastSync()) }}</span>
            </span>
            <button type="button" class="btn pill small" (click)="store.retryFailed()">{{ S.sync.tryAgain }}</button>
          </div>
        }
        @case ('syncing') {
          <div class="card sync waiting" role="status">
            <span class="sync-icon"><app-icon name="spin" /></span>
            <span class="grow lines">
              <strong>{{ S.sync.syncingTitle(store.outbox().length) }}</strong>
              <span>{{ S.sync.syncingText }}</span>
            </span>
          </div>
        }
        @case ('waiting') {
          <div class="card sync waiting" role="status">
            <span class="sync-icon"><app-icon name="clock" /></span>
            <span class="grow lines">
              <strong>{{ S.sync.waitingTitle(store.outbox().length) }}</strong>
              <span>{{ S.sync.waitingText }}</span>
            </span>
            <button type="button" class="btn pill small" (click)="store.sync(true)">{{ S.sync.syncNow }}</button>
          </div>
        }
      }

      @if (store.welcome()) {
        <div class="card pad">
          <span class="lines">
            <strong class="welcome">{{ S.home.welcomeTitle }}</strong>
            <span class="label">{{ S.home.welcomeText(walletCount()) }}</span>
          </span>
          <span class="two">
            <a class="btn primary" routerLink="/add">{{ S.home.addFirst }}</a>
            <a class="btn" routerLink="/budget">{{ S.home.setBudget }}</a>
          </span>
        </div>
      }

      @if (sum()) {
        <section class="stack">
          <h2 class="section-title">{{ S.home.wallets }}</h2>
          @for (g of groups(); track g.name) {
            <div class="card">
              <div class="group-head"><span>{{ g.name }}</span><span>{{ money(g.total) }}</span></div>
              @for (w of g.rows; track w.name) {
                <a class="row wallet" routerLink="/activity" [queryParams]="{ wallet: w.name }" [attr.aria-label]="S.home.walletLink(w.name)">
                  <app-wallet [name]="w.name" />
                  <span class="grow">{{ w.name }}</span>
                  <span class="amount">{{ money(w.balance) }}</span>
                </a>
              }
            </div>
          }
        </section>

        <div class="card">
          <button type="button" class="row toggle" [attr.aria-expanded]="moreOpen()" aria-controls="more-figures" (click)="moreOpen.set(!moreOpen())">
            <span class="grow">{{ S.home.moreFigures }}</span>
            <app-icon name="down" [class.flip]="moreOpen()" />
          </button>
          @if (moreOpen()) {
            <dl id="more-figures" class="figures">
              @for (f of figures(); track f.label) {
                <div><dt>{{ f.label }}</dt><dd>{{ money(f.value) }}</dd></div>
              }
            </dl>
          }
        </div>
      } @else if (!summaryBusy()) {
        <p class="muted">{{ S.home.notLoaded }}</p>
      }

      <section class="stack">
        <div class="section-head">
          <h2 class="section-title">{{ S.home.recent }}</h2>
          <a class="link" routerLink="/activity">{{ S.home.seeAll }}</a>
        </div>
        @if (recent().length) {
          <div class="card">
            @for (r of recent(); track r.key) {
              <div class="row">
                <span class="lines">
                  <span class="ellipsis">{{ r.title }}</span>
                  <span class="meta-line">
                    @if (r.pending; as p) {
                      <span class="tag" [class.failed]="p.state === 'failed'">
                        <app-icon name="clock" />{{ p.state === 'failed' ? S.sync.failed : S.sync.notSynced }}
                      </span>
                    }
                    <span class="meta ellipsis">{{ r.meta }}</span>
                  </span>
                </span>
                <span class="amount" [class]="r.tone">{{ hide() ? S.home.hidden : r.amount }}</span>
              </div>
            }
          </div>
        } @else if (listLoaded()) {
          <div class="card empty">
            <span class="big-badge" aria-hidden="true"><app-icon name="calendar" /></span>
            @if (store.welcome()) {
              <strong>{{ S.home.noEntriesTitle }}</strong>
              <p>{{ S.home.noEntriesText }}</p>
            } @else {
              <strong>{{ S.home.newMonthTitle(monthName()) }}</strong>
              <p>{{ S.home.newMonthText(prevMonthName(), monthName()) }}</p>
              <a class="btn primary pill" routerLink="/add">{{ S.home.addEntry }}</a>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .month {
      padding: 0.625rem 0;
      border: 0;
      background: transparent;
      color: var(--on-note);
      font-size: 1.0625rem;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }
    .month app-icon {
      width: 0.875rem;
      height: 0.875rem;
      color: var(--note-print);
    }
    .tools {
      display: flex;
      gap: 0.25rem;
      margin-right: -0.75rem;
    }
    .tool {
      width: 2.75rem;
      height: 2.75rem;
      border: 0;
      border-radius: 0.75rem;
      background: transparent;
      color: var(--note-print);
      display: grid;
      place-items: center;
    }
    .tool app-icon {
      width: 1.25rem;
      height: 1.25rem;
    }
    .month:focus-visible,
    .tool:focus-visible {
      outline-color: var(--on-note);
    }
    .figure {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }
    .caption {
      font-size: 0.6875rem;
      font-weight: 600;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #e9d9c8;
    }
    .figure strong {
      font-size: 2.125rem;
      font-weight: 600;
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
    .sub {
      display: flex;
      flex-wrap: wrap;
      gap: 0 0.5rem;
      font-size: 0.8125rem;
      color: #e9d9c8;
    }
    .saved {
      color: var(--on-note);
      font-weight: 500;
    }
    .body {
      padding-top: 1.25rem;
      gap: 1.5rem;
    }
    .body > .meta {
      margin-bottom: -0.75rem;
    }
    .sync {
      padding: 0.75rem 0.875rem;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      border-radius: 0.875rem;
    }
    .sync.waiting {
      background: var(--waiting-soft);
      border-color: light-dark(#ebddbf, #4a3d22);
    }
    .sync.offline {
      background: var(--segment-track);
      border-color: var(--control-border);
    }
    .offline .sync-icon {
      color: var(--secondary);
    }
    .sync.failed {
      background: var(--neg-soft);
      border-color: light-dark(#ebc9bb, #5a3328);
    }
    .sync.failed strong {
      color: var(--neg);
    }
    .sync .lines {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .sync strong {
      font-weight: 500;
    }
    .sync .lines span {
      font-size: 0.75rem;
      color: var(--secondary);
      line-height: 1.4;
    }
    .sync-icon {
      flex: none;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      background: var(--surface);
      display: grid;
      place-items: center;
      color: var(--waiting);
    }
    .failed .sync-icon {
      color: var(--neg);
    }
    .sync-icon app-icon {
      width: 1.0625rem;
      height: 1.0625rem;
    }
    .btn.small {
      min-height: 2.25rem;
      padding: 0 0.75rem;
      font-size: 0.8125rem;
    }
    .welcome {
      font-size: 1rem;
      font-weight: 600;
    }
    .card .lines {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .group-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 0.75rem 1rem 0.375rem;
      font-size: 0.75rem;
      color: var(--secondary);
    }
    .group-head span:first-child {
      font-weight: 600;
    }
    .row.wallet {
      padding-block: 0.625rem;
      font-size: 0.9375rem;
      border-top: 0;
    }
    .toggle {
      padding-block: 0.875rem;
      font-size: 0.9375rem;
    }
    .toggle app-icon {
      width: 1rem;
      height: 1rem;
      color: var(--secondary);
      transition: transform 200ms ease-out;
    }
    .toggle app-icon.flip {
      transform: rotate(180deg);
    }
    .figures {
      margin: 0;
      padding: 0.375rem 1rem 0.75rem;
      border-top: 1px solid var(--divider);
    }
    .figures div {
      display: flex;
      justify-content: space-between;
      padding: 0.5rem 0;
    }
    .figures dt {
      color: var(--secondary);
    }
    .figures dd {
      margin: 0;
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
    @media (prefers-reduced-motion: reduce) {
      .toggle app-icon {
        transition: none;
      }
    }
  `,
})
export class Home {
  protected readonly store = inject(Store);
  protected readonly S = S;
  protected readonly monthOpen = signal(false);
  protected readonly moreOpen = signal(false);
  protected readonly hide = this.store.hideAmounts;
  protected readonly title = computed(() => monthTitle(this.store.month()));
  protected readonly monthName = computed(() => this.title().split(' ')[0]);
  protected readonly prevMonthName = computed(() => monthTitle(shiftMonth(this.store.month(), -1)).split(' ')[0]);
  private readonly stamped = computed(() => this.store.summaries()[this.store.month()]);
  protected readonly sum = computed(() => this.stamped()?.data);
  protected readonly summaryBusy = computed(() => !!this.store.busy()[`summary:${this.store.month()}`]);
  private readonly list = computed(() => this.store.lists()[this.store.month()]);
  protected readonly listLoaded = computed(() => !!this.list());
  /** Which sync card Home shows, if any (build spec, Sync and offline). */
  protected readonly syncState = computed(() => {
    const o = this.store.outbox();
    if (!o.length) return null;
    if (this.store.offline()) return 'offline';
    if (o.some((p) => p.state === 'failed')) return 'failed';
    return o.some((p) => p.state === 'syncing') ? 'syncing' : 'waiting';
  });
  protected readonly lastSync = computed(() => {
    const at = this.store.lastSync();
    return at ? clock(at) : null;
  });
  protected readonly walletCount = computed(() => this.store.boot()?.data.wallets.length ?? 0);

  /** Shown only when the figures on screen are a cached copy because the last load failed. */
  protected readonly asOf = computed(() => {
    const err = this.store.errors()[`summary:${this.store.month()}`];
    const at = this.stamped()?.at;
    return err ? (at ? `${S.sync.asOf(clock(at))}. ${err}` : err) : '';
  });

  protected money(n: number | null | undefined) {
    return this.hide() ? `Rp ${S.home.hidden}` : rp(n);
  }

  /** Summary's wallet balances, grouped Direct and Indirect as [MASTER] says, with Summary's group totals. */
  protected readonly groups = computed(() => {
    const s = this.sum();
    if (!s) return [];
    const group = new Map((this.store.boot()?.data.wallets ?? []).map((w) => [w.name, w.group]));
    const names = [...new Set(s.wallets.map((w) => group.get(w.name) ?? 'Direct'))];
    const total = (g: string) => (g === 'Direct' ? s.totals.direct : g === 'Indirect' ? s.totals.indirect : null);
    return names.map((name) => ({ name, total: total(name), rows: s.wallets.filter((w) => (group.get(w.name) ?? 'Direct') === name) }));
  });

  protected readonly figures = computed(() => {
    const s = this.sum()!;
    return [
      { label: S.home.expected, value: s.expected },
      { label: S.home.portfolio, value: s.totals.portfolio },
      { label: S.home.lent, value: s.totals.lentThisMonth },
      { label: S.home.float, value: s.totals.float },
      { label: S.home.full, value: s.totals.full },
      { label: S.home.asset, value: s.totals.asset },
    ];
  });

  /** The latest four: saves still on their way first, then the sheet's rows, newest first. */
  protected readonly recent = computed<RecentRow[]>(() => {
    const m = this.store.month();
    const pending = this.store
      .outbox()
      .filter((p) => p.draft.date.startsWith(`${m}-`))
      .map((p) => row({ ...p.draft, kind: p.kind } as Entry, p.clientId, p));
    const loaded = (this.list()?.data ?? []).filter((e) => !this.store.isHeld(e)).map((e) => row(e, `${e.ref.block}:${e.ref.id}`));
    return [...pending, ...loaded].slice(0, 4);
  });

  constructor() {
    // Show the cached month at once; refresh it when it is older than a minute.
    // untracked: the load touches the store's busy/error signals, which must not re-trigger this effect
    // (that would retry in a loop whenever the API is unreachable).
    effect(() => {
      const m = this.store.month();
      const at = this.store.summaries()[m]?.at;
      const listAt = this.store.lists()[m]?.at;
      untracked(() => {
        if (this.store.stale(at)) this.store.loadSummary(m);
        if (this.store.stale(listAt)) this.store.loadList(m);
      });
    });
  }
}

function row(e: Entry, key: string, pending?: Pending): RecentRow {
  const day = relDay(e.date, { today: S.today, yesterday: S.yesterday });
  if (e.kind === 'transfer')
    return { key, pending, title: e.description || S.kinds['transfer'], meta: `${S.activity.transferMeta(e.from!, e.to!)} · ${day}`, amount: signed(e.amount, ''), tone: 'move' };
  const out = (e.kind === 'expense') === e.amount > 0;
  return {
    key,
    pending,
    title: e.description || e.item!,
    meta: `${e.item} · ${e.wallet} · ${day}`,
    amount: signed(Math.abs(e.amount), out ? '−' : '+'),
    tone: out ? '' : 'pos',
  };
}
