import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Api } from './api';
import { EntryForm } from './entry-form';
import { Home } from './home';
import { More, Setup, Soon } from './pages';
import { Transactions } from './transactions';
import { S } from './strings';

const connected = () => !!inject(Api).connection() || inject(Router).parseUrl('/setup');

export const routes: Routes = [
  { path: 'setup', component: Setup },
  {
    path: '',
    canActivateChild: [connected],
    children: [
      { path: '', component: Home },
      { path: 'transactions', component: Transactions },
      { path: 'transactions/:block/:id', component: EntryForm },
      { path: 'budget', component: Soon, data: { title: S.tabs.budget, month: true } },
      { path: 'portfolio', component: Soon, data: { title: S.tabs.portfolio } },
      { path: 'add', component: EntryForm },
      { path: 'more', component: More },
      { path: 'more/history', component: Soon, data: { title: S.more.history } },
      { path: 'more/loans', component: Soon, data: { title: S.more.loans } },
      { path: 'more/settings', component: Soon, data: { title: S.more.settings } },
    ],
  },
  { path: '**', redirectTo: '' },
];
