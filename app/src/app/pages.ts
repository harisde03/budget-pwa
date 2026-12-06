import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError } from './api';
import { S } from './strings';

/** Placeholder for screens that later milestones fill in. `title` comes from route data. */
@Component({
  selector: 'app-soon',
  template: `<h1>{{ title() }}</h1>
    <p class="muted">{{ S.soon }}</p>`,
})
export class Soon {
  readonly title = input('');
  protected readonly S = S;
}

@Component({
  selector: 'app-more',
  imports: [RouterLink],
  template: `<h1>{{ S.tabs.more }}</h1>
    <nav class="list">
      <a routerLink="/more/history">{{ S.more.history }}</a>
      <a routerLink="/more/loans">{{ S.more.loans }}</a>
      <a routerLink="/more/settings">{{ S.more.settings }}</a>
      <a routerLink="/setup">{{ S.more.connection }}</a>
    </nav>`,
})
export class More {
  protected readonly S = S;
}

@Component({
  selector: 'app-setup',
  template: `<h1>{{ S.setup.title }}</h1>
    <p class="muted">{{ S.setup.intro }}</p>
    <form (submit)="$event.preventDefault(); save(url.value.trim(), token.value.trim())">
      <label for="url">{{ S.setup.url }}</label>
      <input id="url" #url type="url" inputmode="url" autocomplete="off" required [value]="api.connection()?.url ?? ''" />
      <small class="muted">{{ S.setup.urlHint }}</small>
      <label for="token">{{ S.setup.token }}</label>
      <input id="token" #token type="password" autocomplete="off" required [value]="api.connection()?.token ?? ''" />
      <button type="submit" class="primary" [disabled]="busy()">{{ busy() ? S.setup.testing : S.setup.save }}</button>
    </form>
    <p role="status" [class.error]="failed()">{{ message() }}</p>
    @if (api.connection()) {
      <button type="button" class="link" (click)="api.save(null)">{{ S.setup.disconnect }}</button>
    }`,
})
export class Setup {
  protected readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly S = S;
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal('');

  async save(url: string, token: string) {
    if (!url.startsWith('https://')) return this.show(S.setup.badUrl, true);
    this.busy.set(true);
    try {
      // bootstrap proves the URL and token work before anything is stored.
      const data = await this.api.call<{ wallets: unknown[] }>('bootstrap', {}, { url, token });
      this.api.save({ url, token });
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
