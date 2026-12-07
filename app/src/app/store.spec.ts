import { TestBed } from '@angular/core/testing';
import { Api, ApiError } from './api';
import { Entry, Store, UNDO_MS, before } from './store';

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

  describe('delete with Undo', () => {
    const e: Entry = {
      ref: { tab: 'Transactions', block: 'expense', id: 2204 },
      kind: 'expense',
      date: '2026-12-06',
      amount: 20000,
      description: 'Alfamidi',
      item: 'Makan',
      wallet: 'Dompet',
    };
    let calls: string[];
    beforeEach(() => {
      vi.useFakeTimers();
      calls = [];
      vi.spyOn(TestBed.inject(Api), 'call').mockImplementation(async (action: string) => {
        calls.push(action);
        return action === 'transactions.list' ? { items: [] } : { summary: null };
      });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('hides the row at once and sends nothing when undone in time', async () => {
      const store = TestBed.inject(Store);
      const undo = store.holdDelete(e, () => {});
      expect(store.isHeld(e)).toBe(true);
      await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
      undo();
      await vi.advanceTimersByTimeAsync(UNDO_MS);
      expect(calls).toEqual([]);
      expect(store.isHeld(e)).toBe(false);
    });

    it('sends one delete with the row as loaded once the window passes', async () => {
      const store = TestBed.inject(Store);
      const api = TestBed.inject(Api);
      store.holdDelete(e, () => {});
      await vi.advanceTimersByTimeAsync(UNDO_MS);
      expect(calls.filter((c) => c === 'expense.delete')).toHaveLength(1);
      expect(api.call).toHaveBeenCalledWith('expense.delete', { ref: e.ref, before: before(e) });
      expect(store.isHeld(e)).toBe(false);
    });
  });

  it('finishes an edit without waiting for the list reload, and shows the new values at once', async () => {
    const e: Entry = {
      ref: { tab: 'Transactions', block: 'expense', id: 2206 },
      kind: 'expense',
      date: '2026-12-07',
      amount: 1234,
      description: 'test',
      item: 'Makan',
      wallet: 'Dompet',
    };
    const store = TestBed.inject(Store);
    store.lists.set({ '2026-12': { data: [e], at: Date.now() } });
    vi.spyOn(TestBed.inject(Api), 'call').mockImplementation((action: string) =>
      action === 'transactions.list' ? new Promise(() => {}) : Promise.resolve({ summary: null }),
    );
    await store.update(e, 'expense', { ...before(e), amount: 2000, item: 'Ngopi' });
    expect(store.lists()['2026-12'].data).toEqual([{ ...e, amount: 2000, item: 'Ngopi' }]);
    vi.restoreAllMocks();
  });

  describe('offline queue', () => {
    const settle = () => new Promise((r) => setTimeout(r));
    const draft = (n: number) => ({ date: '2026-12-07', amount: n, description: `e${n}`, item: 'Makan', wallet: 'Dompet' });
    afterEach(() => vi.restoreAllMocks());

    it('keeps entries made offline, then sends each once, oldest first, when the connection returns', async () => {
      const sent: { action: string; amount: number; clientId?: string }[] = [];
      vi.spyOn(TestBed.inject(Api), 'call').mockImplementation(async (action: string, params: any, opts?: { clientId?: string }) => {
        if (action.endsWith('.create')) sent.push({ action, amount: params.amount, clientId: opts?.clientId });
        return action === 'transactions.list' ? { items: [] } : { summary: null };
      });
      const store = TestBed.inject(Store);
      await settle();
      store.offline.set(true);
      for (const n of [1, 2, 3]) await store.create('expense', draft(n));
      expect(sent).toEqual([]);
      expect(store.outbox().map((p) => p.state)).toEqual(['waiting', 'waiting', 'waiting']);
      const ids = store.outbox().map((p) => p.clientId).reverse();

      dispatchEvent(new Event('online'));
      await vi.waitFor(() => expect(store.outbox()).toEqual([]));
      expect(sent.map((x) => x.amount)).toEqual([1, 2, 3]);
      expect(sent.map((x) => x.clientId)).toEqual(ids);
      expect(store.lastSync()).not.toBeNull();
    });

    it('stops at an unreachable sheet and retries with the same clientId', async () => {
      const api = TestBed.inject(Api);
      const call = vi.spyOn(api, 'call').mockRejectedValue(new ApiError('OFFLINE', 'no'));
      const store = TestBed.inject(Store);
      await settle();
      store.offline.set(true);
      await store.create('expense', draft(1));
      await store.create('expense', draft(2));
      store.offline.set(false);
      await store.sync();
      expect(call.mock.calls.filter(([a]) => a === 'expense.create')).toHaveLength(1); // stopped after the first
      expect(store.outbox().map((p) => p.state)).toEqual(['waiting', 'failed']);

      call.mockImplementation(async (action: string) => (action === 'transactions.list' ? { items: [] } : { summary: null }));
      const first = store.outbox()[1].clientId;
      await store.retryFailed();
      expect(store.outbox()).toEqual([]);
      const creates = call.mock.calls.filter(([a]) => a === 'expense.create');
      expect(creates[1][2]).toEqual({ clientId: first });
    });

    it('a delete in flight at reload stays hidden and is sent again; NOT_FOUND means it already went', async () => {
      const e: Entry = { ref: { tab: 'Transactions', block: 'expense', id: 2210 }, kind: 'expense', ...draft(5) };
      localStorage.setItem('budget.deleting', JSON.stringify([e]));
      localStorage.setItem('budget.lists', JSON.stringify({ '2026-12': { data: [e], at: 0 } }));
      let list: Entry[] = [e];
      const call = vi.spyOn(TestBed.inject(Api), 'call').mockImplementation(async (action: string) => {
        if (action === 'expense.delete') throw new ApiError('NOT_FOUND', 'gone');
        return action === 'transactions.list' ? { items: list } : { summary: null };
      });
      list = [];
      const store = TestBed.inject(Store);
      expect(store.isHeld(e)).toBe(true);
      await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('budget.deleting')!)).toEqual([]));
      expect(call).toHaveBeenCalledWith('expense.delete', { ref: e.ref, before: before(e) });
      expect(store.lists()['2026-12'].data).toEqual([]);
    });
  });
});
