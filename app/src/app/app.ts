import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { S } from './strings';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly S = S;
  protected readonly tabs = [
    { path: '/', label: S.tabs.home, exact: true },
    { path: '/transactions', label: S.tabs.transactions, exact: false },
    { path: '/budget', label: S.tabs.budget, exact: false },
    { path: '/portfolio', label: S.tabs.portfolio, exact: false },
    { path: '/more', label: S.tabs.more, exact: false },
  ];
  private readonly url = toSignal(
    inject(Router).events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: '' },
  );
  /** No tab bar or "+" on setup; no "+" on Add itself. */
  protected readonly onSetup = () => this.url().startsWith('/setup');
  protected readonly onAdd = () => this.url().startsWith('/add');
}
