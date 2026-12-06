import { TestBed } from '@angular/core/testing';
import { Entry, Store, before } from './store';

describe('Store', () => {
  beforeEach(() => localStorage.clear());

  it('offers recent choices first and Selisih saldo last', () => {
    localStorage.setItem('budget.recent', JSON.stringify({ expense: ['Ngopi', 'Selisih saldo', 'Gone'] }));
    const store = TestBed.inject(Store);
    expect(store.ordered(['Makan', 'Selisih saldo', 'Ngopi', 'Kos'], 'expense')).toEqual(['Ngopi', 'Makan', 'Kos', 'Selisih saldo']);
    expect(store.ordered(['BSI', 'Dompet'], 'wallets')).toEqual(['BSI', 'Dompet']);
  });

  it('sends the row as loaded for the conflict check, without ref or kind', () => {
    const e: Entry = {
      ref: { tab: 'Transactions', block: 'expense', id: 2181 },
      kind: 'expense',
      date: '2026-12-05',
      amount: 1461080.54,
      description: 'Emas 7/7',
      item: 'Investasi',
      wallet: 'JAGO',
    };
    expect(before(e)).toEqual({ date: '2026-12-05', amount: 1461080.54, description: 'Emas 7/7', item: 'Investasi', wallet: 'JAGO' });
  });
});
