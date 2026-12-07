import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError } from './api';
import { Band } from './band';
import { Icon } from './icon';
import { S } from './strings';
import { Boot, Store, Summary } from './store';
import { Theme, ThemePref } from './theme';

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** Placeholder for screens that later milestones fill in. `title` comes from route data. */
@Component({
  selector: 'app-soon',
  imports: [Band],
  template: `<app-band [title]="month() ? thisMonth : title()" />
    <div class="page">
      @if (month()) {
        <h2>{{ title() }}</h2>
      }
      <p class="muted">{{ S.soon }}</p>
    </div>`,
})
export class Soon {
  readonly title = input('');
  /** Month screens open on the month, as they will once they hold data. */
  readonly month = input(false);
  protected readonly thisMonth = MONTH.format(new Date());
  protected readonly S = S;
}

@Component({
  selector: 'app-more',
  imports: [RouterLink, Band, Icon],
  template: `<app-band [title]="S.tabs.more" />
    <div class="page">
      <nav class="rows">
        @for (l of links; track l.path) {
          <a [routerLink]="l.path">
            <span class="badge"><app-icon [name]="l.icon" /></span>
            <span>{{ l.label }}</span>
            <app-icon name="chevron" />
          </a>
        }
      </nav>
      <fieldset class="segmented">
        <legend>{{ S.appearance.title }}</legend>
        <div class="options">
          @for (o of themes; track o) {
            <label>
              <input type="radio" name="theme" [value]="o" [checked]="theme.pref() === o" (change)="theme.pref.set(o)" />
              <span>{{ S.appearance[o] }}</span>
            </label>
          }
        </div>
        <p class="muted hint">{{ S.appearance.hint }}</p>
      </fieldset>
    </div>`,
})
export class More {
  protected readonly S = S;
  protected readonly theme = inject(Theme);
  protected readonly themes: ThemePref[] = ['system', 'light', 'dark'];
  protected readonly links = [
    { path: '/more/history', label: S.more.history, icon: 'history' },
    { path: '/more/loans', label: S.more.loans, icon: 'loans' },
    { path: '/more/settings', label: S.more.settings, icon: 'settings' },
    { path: '/setup', label: S.more.connection, icon: 'link' },
  ] as const;
}

@Component({
  selector: 'app-setup',
  imports: [Band],
  template: `<app-band [title]="S.setup.title" />
    <div class="page">
      <p class="lede">{{ S.setup.intro }}</p>
      <form (submit)="$event.preventDefault(); save(url.value.trim(), token.value.trim())">
        <div class="field">
          <label for="url">{{ S.setup.url }}</label>
          <input id="url" #url type="url" inputmode="url" autocomplete="off" spellcheck="false" required
            aria-describedby="url-hint" [value]="api.connection()?.url ?? ''" />
          <small id="url-hint" class="muted">{{ S.setup.urlHint }}</small>
        </div>
        <div class="field">
          <label for="token">{{ S.setup.token }}</label>
          <input id="token" #token type="password" autocomplete="off" spellcheck="false" required [value]="api.connection()?.token ?? ''" />
        </div>
        <button type="submit" class="primary" [attr.aria-busy]="busy()" [disabled]="busy()">
          {{ busy() ? S.setup.testing : S.setup.save }}
        </button>
      </form>
      <p class="status" role="status" [class.error]="failed()" [class.ok]="!failed() && message()">{{ message() }}</p>
      @if (api.connection()) {
        <button type="button" class="text danger" (click)="api.save(null)">{{ S.setup.disconnect }}</button>
      }
    </div>`,
})
export class Setup {
  protected readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  protected readonly S = S;
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal('');

  async save(url: string, token: string) {
    if (!url.startsWith('https://')) return this.show(S.setup.badUrl, true);
    this.busy.set(true);
    this.show('', false);
    try {
      // bootstrap proves the URL and token work before anything is stored.
      const data = await this.api.call<Boot & { summary: Summary }>('bootstrap', { month: this.store.month() }, { conn: { url, token } });
      this.api.save({ url, token });
      this.store.setBoot(data, data.summary);
      this.show(S.setup.connected(data.wallets.length), false);
      setTimeout(() => this.router.navigateByUrl('/'), 1200);
    } catch (e) {
      this.show(e instanceof ApiError ? e.message : S.errors['generic'], true);
    } finally {
      this.busy.set(false);
    }
  }

  private show(text: string, failed: boolean) {
    this.message.set(text);
    this.failed.set(failed);
  }
}
