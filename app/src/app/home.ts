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

        <h2>{{ S.home.wallets }}</h2>
        <ul class="ledger">
          @for (w of wallets(); track w.name) {
            <li>
              <a [routerLink]="['/transactions']" [queryParams]="{ wallet: w.name }" [attr.aria-label]="S.home.walletLink(w.name)">
                <span class="name"><i class="chip" [style.background-color]="w.color"></i>{{ w.name }}
                  @if (w.broker) { <small>{{ S.home.broker }}</small> }
                </span>
                <span class="share">{{ pct(w.share) }}</span>
                <span class="amt">{{ rp(w.balance) }}</span>
                <app-icon name="chevron" />
              </a>
            </li>
          }
          <li class="sum"><span>{{ S.home.walletsTotal }}</span><span class="amt">{{ rp(s.totals.full) }}</span></li>
        </ul>

        <h2>{{ S.home.totals }}</h2>
        <dl class="ledger pairs">
          <div><dt>{{ S.home.direct }}</dt><dd>{{ rp(s.totals.direct) }}</dd></div>
          <div><dt>{{ S.home.indirect }}</dt><dd>{{ rp(s.totals.indirect) }}</dd></div>
          <div><dt>{{ S.home.float }}</dt><dd>{{ rp(s.totals.float) }}</dd></div>
          <div><dt>{{ S.home.portfolio }}</dt><dd>{{ rp(s.totals.portfolio) }}</dd></div>
          <div>
            <dt>{{ S.home.gainToday }}</dt>
            <dd [class.pos]="(s.portfolioGainToday ?? 0) > 0" [class.neg]="(s.portfolioGainToday ?? 0) < 0">{{ rp(s.portfolioGainToday) }}</dd>
          </div>
          <div><dt>{{ S.home.lent }}</dt><dd>{{ rp(s.totals.lentThisMonth) }}</dd></div>
          <div><dt>{{ S.home.repaid }}</dt><dd>{{ rp(s.totals.repaidThisMonth) }}</dd></div>
          <div class="sum"><dt>{{ S.home.asset }}</dt><dd>{{ rp(s.totals.asset) }}</dd></div>
        </dl>
      } @else if (!busy()) {
        <p class="muted">{{ S.home.empty }}</p>
      }
    </div>
  `,
  styles: `
    h2 {
      margin-top: 2rem;
    }
    .ledger .name small {
      margin-left: 0.5rem;
      font-size: 0.6875rem;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .share {
      color: var(--muted);
      font-size: 0.875rem;
      min-width: 3ch;
      text-align: right;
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
    return (this.sum()?.wallets ?? []).map((w) => ({ ...w, color: meta.get(w.name)?.color ?? 'transparent', broker: !!meta.get(w.name)?.broker }));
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
