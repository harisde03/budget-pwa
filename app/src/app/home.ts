import { Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Band } from './band';
import { Icon } from './icon';
import { MonthNav } from './month-nav';
import { clock, monthTitle, pct, rp } from './money';
import { Store } from './store';
import { S } from './strings';

/** Home: the month's figures from Summary, exactly as the sheet computes them. */
@Component({
  selector: 'app-home',
  imports: [Band, MonthNav, RouterLink, Icon],
  template: `
    <app-band [title]="title()">
      <app-month-nav bandNav />
      @if (sum(); as s) {
        <div class="note-figure">
          <span>{{ S.home.endBalance }}</span>
          <strong>{{ rp(s.endBalance) }}</strong>
        </div>
      }
    </app-band>
    <div class="page">
      <p class="sync" [class.error]="error()" role="status">{{ status() }}</p>

      @if (sum(); as s) {
        <dl class="trio">
          <div><dt>{{ S.home.start }}</dt><dd>{{ rp(s.startBalance) }}</dd></div>
          <div><dt>{{ S.home.expected }}</dt><dd>{{ rp(s.expected) }}</dd></div>
          <div>
            <dt>{{ (s.savedThisMonth ?? 0) < 0 ? S.home.spent : S.home.saved }}</dt>
            <dd [class.pos]="(s.savedThisMonth ?? 0) > 0" [class.neg]="(s.savedThisMonth ?? 0) < 0">{{ rp(s.savedThisMonth) }}</dd>
          </div>
        </dl>

        <div class="section-head section">
          <h2>{{ S.home.wallets }}</h2>
          <span>{{ rp(s.totals.full) }}</span>
        </div>
        <ul class="cards">
          @for (w of wallets(); track w.name) {
            <li>
              <a class="card wallet" [routerLink]="['/transactions']" [queryParams]="{ wallet: w.name }" [attr.aria-label]="S.home.walletLink(w.name)">
                <span class="top">
                  <i class="chip" [style.background-color]="w.color"></i>
                  <span class="name">{{ w.name }}</span>
                  @if (w.broker) { <small class="tag">{{ S.home.broker }}</small> }
                </span>
                <strong>{{ rp(w.balance) }}</strong>
                <span class="share">{{ S.home.shareOf(pct(w.share), w.group) }}</span>
              </a>
            </li>
          }
        </ul>

        <details class="more-figures section">
          <summary><app-icon name="chevron" />{{ S.home.totals }}</summary>
          <dl class="cards">
            @for (t of totals(); track t.label) {
              <div class="card stat">
                <dt>{{ t.label }}</dt>
                <dd [class.pos]="t.signed && (t.value ?? 0) > 0" [class.neg]="t.signed && (t.value ?? 0) < 0">{{ rp(t.value) }}</dd>
              </div>
            }
          </dl>
        </details>
      } @else if (!busy()) {
        <p class="muted">{{ S.home.empty }}</p>
      }
    </div>
  `,
  styles: `
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 1rem;
      margin-bottom: 0.625rem;
    }
    .section-head h2 {
      margin: 0;
    }
    .section-head span {
      color: var(--muted);
      font-size: 0.875rem;
      font-weight: 500;
    }
    /* Two cards per row on a phone, three when there is room. */
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
      gap: 0.625rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .card {
      display: grid;
      align-content: start;
      gap: 0.375rem;
      min-height: 5.75rem;
      padding: 0.875rem 1rem;
      border-radius: var(--radius);
      background: var(--panel);
      color: var(--ink);
      text-decoration: none;
    }
    a.card {
      transition: background-color 160ms ease-out, transform 160ms ease-out;
    }
    a.card:hover {
      background: color-mix(in srgb, var(--panel) 92%, var(--ink));
    }
    a.card:active {
      transform: scale(0.98);
    }
    .wallet .top {
      display: flex;
      align-items: center;
      min-width: 0;
      font-size: 0.9375rem;
      font-weight: 500;
    }
    .wallet .chip {
      margin-right: 0.5rem;
    }
    .wallet .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tag {
      margin-left: auto;
      padding: 0 0.375rem;
      border-radius: 999px;
      background: var(--tint);
      color: var(--muted);
      font-size: 0.6875rem;
    }
    .wallet strong {
      margin-top: auto;
      font-size: 1.0625rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .share {
      color: var(--muted);
      font-size: 0.8125rem;
    }
    .stat {
      min-height: 4.5rem;
    }
    .stat dt {
      color: var(--muted);
      font-size: 0.8125rem;
    }
    .stat dd {
      margin: 0;
      font-weight: 600;
      white-space: nowrap;
    }
  `,
})
export class Home {
  protected readonly store = inject(Store);
  protected readonly S = S;
  protected readonly rp = rp;
  protected readonly pct = pct;
  protected readonly title = computed(() => monthTitle(this.store.month()));
  private readonly stamped = computed(() => this.store.summaries()[this.store.month()]);
  protected readonly sum = computed(() => this.stamped()?.data);
  protected readonly busy = computed(() => !!this.store.busy()[`summary:${this.store.month()}`]);
  protected readonly error = computed(() => this.store.errors()[`summary:${this.store.month()}`]);
  /** Summary's wallet rows, with each wallet's colour and broker flag from [MASTER]. */
  protected readonly wallets = computed(() => {
    const meta = new Map((this.store.boot()?.data.wallets ?? []).map((w) => [w.name, w]));
    return (this.sum()?.wallets ?? []).map((w) => ({
      ...w,
      color: meta.get(w.name)?.color ?? 'transparent',
      broker: !!meta.get(w.name)?.broker,
      group: meta.get(w.name)?.group ?? '',
    }));
  });
  protected readonly totals = computed(() => {
    const s = this.sum();
    if (!s) return [];
    const t = s.totals;
    return [
      { label: S.home.direct, value: t.direct },
      { label: S.home.indirect, value: t.indirect },
      { label: S.home.float, value: t.float },
      { label: S.home.asset, value: t.asset },
      { label: S.home.portfolio, value: t.portfolio },
      { label: S.home.gainToday, value: s.portfolioGainToday, signed: true },
      { label: S.home.lent, value: t.lentThisMonth },
      { label: S.home.repaid, value: t.repaidThisMonth },
    ];
  });
  protected readonly status = computed(() =>
    this.busy() ? S.sync.updating : this.error() ? this.error() : this.stamped() ? S.sync.asOf(clock(this.stamped()!.at)) : S.sync.never,
  );

  constructor() {
    // Show the cached month at once; refresh it when it is older than a minute.
    // untracked: the load touches the store's busy/error signals, which must not re-trigger this effect
    // (that would retry in a loop whenever the API is unreachable).
    effect(() => {
      const m = this.store.month();
      const at = this.store.summaries()[m]?.at;
      untracked(() => this.store.stale(at) && this.store.loadSummary(m));
    });
  }
}
