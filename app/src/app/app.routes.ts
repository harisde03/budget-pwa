import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Activity } from './activity';
import { Budget } from './budget';
import { Api } from './api';
import { EntryForm } from './entry-form';
import { Home } from './home';
import { Loans } from './loans';
import { More, Setup, Soon } from './pages';
import { S } from './strings';

const connected = () => !!inject(Api).connection() || inject(Router).parseUrl('/setup');

export const routes: Routes = [
  { path: 'setup', component: Setup },
  {
    path: '',
    canActivateChild: [connected],
    children: [
      { path: '', component: Home },
      { path: 'activity', component: Activity },
      { path: 'add', component: EntryForm },
      { path: 'edit/:block/:id', component: EntryForm },
      { path: 'budget', component: Budget },
      { path: 'more', component: More },
      { path: 'more/portfolio', component: Soon, data: { title: S.more.portfolio } },
      { path: 'more/history', component: Soon, data: { title: S.more.history } },
      { path: 'more/loans', component: Loans },
      { path: 'more/settings', component: Soon, data: { title: S.more.settings } },
      // Milestone 3's links and installs open on the old names.
      { path: 'transactions', redirectTo: 'activity' },
      { path: 'portfolio', redirectTo: 'more/portfolio' },
    ],
  },
  { path: '**', redirectTo: '' },
];
