import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Api } from './api';
import { More, Setup, Soon } from './pages';
import { S } from './strings';

const connected = () => !!inject(Api).connection() || inject(Router).parseUrl('/setup');

export const routes: Routes = [
  { path: 'setup', component: Setup },
  {
    path: '',
    canActivateChild: [connected],
    children: [
      { path: '', component: Soon, data: { title: S.tabs.home, month: true } },
      { path: 'transactions', component: Soon, data: { title: S.tabs.transactions, month: true } },
      { path: 'budget', component: Soon, data: { title: S.tabs.budget, month: true } },
      { path: 'portfolio', component: Soon, data: { title: S.tabs.portfolio } },
      { path: 'add', component: Soon, data: { title: S.add } },
      { path: 'more', component: More },
      { path: 'more/history', component: Soon, data: { title: S.more.history } },
      { path: 'more/loans', component: Soon, data: { title: S.more.loans } },
      { path: 'more/settings', component: Soon, data: { title: S.more.settings } },
    ],
  },
  { path: '**', redirectTo: '' },
];
