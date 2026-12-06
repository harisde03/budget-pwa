import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Api } from './api';
import { ICONS, Icon } from './icon';
import { Store } from './store';
import { S } from './strings';
import { Theme } from './theme';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly S = S;
  protected readonly tabs: { path: string; label: string; icon: keyof typeof ICONS; exact: boolean }[] = [
    { path: '/', label: S.tabs.home, icon: 'home', exact: true },
    { path: '/transactions', label: S.tabs.transactions, icon: 'transactions', exact: false },
    { path: '/budget', label: S.tabs.budget, icon: 'budget', exact: false },
    { path: '/portfolio', label: S.tabs.portfolio, icon: 'portfolio', exact: false },
    { path: '/more', label: S.tabs.more, icon: 'more', exact: false },
  ];
  private readonly url = toSignal(
    inject(Router).events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: '' },
  );
  private readonly api = inject(Api);
  /** First-run setup stands alone; once connected, Setup (from More) keeps the tab bar as its way back. No "+" on Add itself. */
  protected readonly bare = () => this.url().startsWith('/setup') && !this.api.connection();
  protected readonly onAdd = () => this.url().startsWith('/add');

  constructor() {
    inject(Theme); // applies the saved theme at start-up
    // Fresh wallets, items and this month's figures on every open; the cached copies show meanwhile.
    if (this.api.connection()) inject(Store).refreshBoot();
  }
}
