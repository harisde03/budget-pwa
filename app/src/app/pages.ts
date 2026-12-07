import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from './api';
import { Icon, IconName } from './icon';
import { S } from './strings';
import { Boot, Store, Summary } from './store';
import { Theme, ThemePref } from './theme';

/** Placeholder for screens that later releases fill in. `title` comes from route data. */
@Component({
  selector: 'app-soon',
  template: `<header class="title-row"><h1>{{ title() }}</h1></header>
    <div class="page"><p class="muted">{{ S.soon }}</p></div>`,
})
export class Soon {
  readonly title = input('');
  protected readonly S = S;
}

@Component({
  selector: 'app-more',
  imports: [RouterLink, Icon],
  template: `<header class="title-row"><h1>{{ S.tabs.more }}</h1></header>
    <div class="page">
      <nav class="card">
        @for (l of links; track l.path) {
          <a class="row" [routerLink]="l.path">
            <span class="badge"><app-icon [name]="l.icon" /></span>
            <span class="lines"><span>{{ l.label }}</span><span class="meta">{{ l.hint }}</span></span>
            <app-icon name="chevron" class="chev" />
          </a>
        }
      </nav>
      <fieldset class="appearance">
        <legend class="section-title">{{ S.appearance.title }}</legend>
        <div class="segmented">
          @for (o of themes; track o) {
            <label>
              <input type="radio" name="theme" [value]="o" [checked]="theme.pref() === o" (change)="theme.pref.set(o)" />
              <span>{{ S.appearance[o] }}</span>
            </label>
          }
        </div>
        <p class="meta">{{ S.appearance.hint }}</p>
      </fieldset>
    </div>`,
  styles: `
    .badge app-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .chev {
      width: 1rem;
      height: 1rem;
      color: var(--meta);
    }
    .appearance {
      margin: 0;
      padding: 0;
      border: 0;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class More {
  protected readonly S = S;
  protected readonly theme = inject(Theme);
  protected readonly themes: ThemePref[] = ['system', 'light', 'dark'];
  protected readonly links: { path: string; label: string; hint: string; icon: IconName }[] = [
    { path: '/more/portfolio', label: S.more.portfolio, hint: S.more.portfolioHint, icon: 'portfolio' },
    { path: '/more/loans', label: S.more.loans, hint: S.more.loansHint, icon: 'loans' },
    { path: '/more/history', label: S.more.history, hint: S.more.historyHint, icon: 'history' },
    { path: '/more/settings', label: S.more.settings, hint: S.more.settingsHint, icon: 'settings' },
    { path: '/setup', label: S.more.connection, hint: S.more.connectionHint, icon: 'link' },
  ];
}

/** Connect sheet: API URL and token, checked with bootstrap before anything is stored. */
@Component({
  selector: 'app-setup',
  imports: [Icon, RouterLink],
  template: `<div class="page setup">
      <div class="intro">
        <span class="badge big"><app-icon name="sheet" /></span>
        <h1 class="title">{{ S.setup.title }}</h1>
        <p class="label">{{ S.setup.intro }}</p>
      </div>
      <form class="stack" (submit)="$event.preventDefault(); save(url.value.trim(), token.value.trim())">
        <label class="field">
          <span>{{ S.setup.url }}</span>
          <input #url class="input" type="url" inputmode="url" autocomplete="off" spellcheck="false" required
            [placeholder]="S.setup.urlPlaceholder" [value]="api.connection()?.url ?? ''" />
        </label>
        <label class="field">
          <span>{{ S.setup.token }}</span>
          <span class="token">
            <input #token class="input" [type]="showToken() ? 'text' : 'password'" autocomplete="off" spellcheck="false" required
              [placeholder]="S.setup.tokenPlaceholder" [value]="api.connection()?.token ?? ''" />
            <button type="button" class="eye" [attr.aria-label]="showToken() ? S.setup.hideToken : S.setup.showToken"
              [attr.aria-pressed]="showToken()" (click)="showToken.set(!showToken())">
              <app-icon [name]="showToken() ? 'eyeOff' : 'eye'" />
            </button>
          </span>
        </label>
        @if (error()) {
          <p class="card pad error-box" role="alert">{{ error() }}</p>
        }
        @if (found(); as f) {
          <div class="card found" role="status">
            <strong class="row ok"><app-icon name="check" />{{ S.setup.connected }}</strong>
            <details class="row">
              <summary><span class="grow">{{ S.setup.wallets }}</span><span>{{ f.wallets.length }}</span></summary>
              <p class="label">{{ walletList() }}</p>
            </details>
            <details class="row">
              <summary><span class="grow">{{ S.setup.expenseItems }}</span><span>{{ f.expenseItems.length }}</span></summary>
              <p class="label">{{ itemList(f.expenseItems) }}</p>
            </details>
            <details class="row">
              <summary><span class="grow">{{ S.setup.incomeItems }}</span><span>{{ f.incomeItems.length }}</span></summary>
              <p class="label">{{ itemList(f.incomeItems) }}</p>
            </details>
          </div>
          <a class="btn primary big" routerLink="/">{{ S.setup.open }}</a>
        } @else {
          <button type="submit" class="btn primary big" [attr.aria-busy]="busy()" [disabled]="busy()">
            {{ busy() ? S.setup.testing : S.setup.save }}
          </button>
        }
      </form>
      <details class="where">
        <summary class="link">{{ S.setup.where }}</summary>
        <ol class="label">
          @for (s of S.setup.steps; track s) { <li>{{ s }}</li> }
        </ol>
      </details>
      @if (api.connection() && !found()) {
        <button type="button" class="link danger" (click)="api.save(null)">{{ S.setup.disconnect }}</button>
      }
    </div>`,
  styles: `
    .setup {
      padding-top: calc(2rem + env(safe-area-inset-top));
    }
    .intro {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .badge.big {
      width: 2.75rem;
      height: 2.75rem;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .intro .label {
      line-height: 1.5;
    }
    .token {
      position: relative;
      display: flex;
    }
    .token .input {
      padding-right: 3rem;
    }
    .eye {
      position: absolute;
      right: 0.125rem;
      top: 50%;
      translate: 0 -50%;
      width: 2.75rem;
      height: 2.75rem;
      border: 0;
      background: none;
      color: var(--secondary);
      display: grid;
      place-items: center;
    }
    .eye app-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .error-box {
      color: var(--neg);
      background: var(--neg-soft);
    }
    .found .ok {
      gap: 0.375rem;
      font-weight: 600;
      color: var(--pos);
    }
    .found details {
      display: block;
    }
    .found summary {
      display: flex;
      cursor: pointer;
    }
    .found details p {
      padding-top: 0.5rem;
      line-height: 1.6;
    }
    .where ol {
      margin: 0.5rem 0 0;
      padding-left: 1.25rem;
      line-height: 1.6;
    }
    .where summary {
      cursor: pointer;
    }
  `,
})
export class Setup {
  protected readonly api = inject(Api);
  private readonly store = inject(Store);
  protected readonly S = S;
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly showToken = signal(false);
  protected readonly found = signal<Boot | null>(null);
  protected readonly walletList = computed(() => (this.found()?.wallets ?? []).map((w) => w.name).join(', '));

  protected itemList(items: Boot['expenseItems']) {
    return items.map((i) => `${i.emoji ?? '•'} ${i.name}`).join(', ');
  }

  async save(url: string, token: string) {
    if (!url.startsWith('https://')) return this.error.set(S.setup.badUrl);
    this.busy.set(true);
    this.error.set('');
    try {
      // bootstrap proves the URL and token work before anything is stored.
      const data = await this.api.call<Boot & { summary: Summary }>('bootstrap', { month: this.store.month() }, { conn: { url, token } });
      const firstRun = !this.api.connection();
      this.api.save({ url, token });
      this.store.setBoot(data, data.summary);
      if (firstRun) this.store.welcome.set(true);
      this.found.set(data);
    } catch (e) {
      this.error.set(e instanceof ApiError ? e.message : S.errors['generic']);
    } finally {
      this.busy.set(false);
    }
  }
}
