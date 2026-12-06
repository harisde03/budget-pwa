import { Injectable, effect, inject, signal } from '@angular/core';
import { Api, ApiError } from './api';
import { thisMonth } from './money';
import { S } from './strings';

export type Kind = 'expense' | 'income' | 'transfer';
export type Wallet = { name: string; group: string; color: string; opening: number; broker: boolean };
export type Item = { name: string; category: string };
export type Boot = { wallets: Wallet[]; expenseItems: Item[]; incomeItems: Item[]; months: [string, string] };
export type Summary = {
  month: string;
  startBalance: number | null;
  expected: number | null;
  endBalance: number | null;
  savedThisMonth: number | null;
  portfolioGainToday: number | null;
  wallets: { name: string; balance: number | null; share: number | null }[];
  totals: Record<'direct' | 'indirect' | 'portfolio' | 'lentThisMonth' | 'repaidThisMonth' | 'float' | 'full' | 'asset', number | null>;
};
/** What a person fills in. Expense/income use item + wallet, transfers use from + to. */
export type Draft = { date: string; amount: number; description: string; item?: string; wallet?: string; from?: string; to?: string };
export type Ref = { tab: 'Transactions'; block: Kind; id: number };
export type Entry = Draft & { ref: Ref; kind: Kind };
/** A save on its way to the sheet. Milestone 4 turns this into the offline queue. */
export type Pending = { clientId: string; kind: Kind; draft: Draft; state: 'syncing' | 'failed'; error?: string };
type Stamped<T> = { data: T; at: number };

export const SELISIH = 'Selisih saldo';
const FRESH_MS = 60_000;

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the app still works, it just won't open with cached figures
  }
}

/**
 * Everything the screens show, cached on the phone so they open at once and still read offline.
 * The sheet stays the truth: every figure here was read from it, never computed.
 */
@Injectable({ providedIn: 'root' })
export class Store {
  private readonly api = inject(Api);

  readonly month = signal(thisMonth());
  readonly boot = signal<Stamped<Boot> | null>(read('budget.boot', null));
  readonly summaries = signal<Record<string, Stamped<Summary>>>(read('budget.summaries', {}));
  readonly lists = signal<Record<string, Stamped<Entry[]>>>(read('budget.lists', {}));
  readonly outbox = signal<Pending[]>([]);
  /** In-flight reads, by key ("summary:2026-12", "list:2026-12", "boot"), and the last error per key. */
  readonly busy = signal<Record<string, boolean>>({});
  readonly errors = signal<Record<string, string>>({});
  private readonly recent = signal<Record<string, string[]>>(read('budget.recent', {}));

  constructor() {
    effect(() => write('budget.boot', this.boot()));
    effect(() => write('budget.summaries', this.summaries()));
    effect(() => write('budget.lists', this.lists()));
    effect(() => write('budget.recent', this.recent()));
  }

  // ---- reads ---------------------------------------------------------------

  /** Load key once at a time; keep showing the cached copy, note the error if it fails. */
  private async guarded(key: string, fn: () => Promise<void>) {
    if (this.busy()[key]) return;
    this.busy.update((b) => ({ ...b, [key]: true }));
    try {
      await fn();
      this.errors.update(({ [key]: _, ...rest }) => rest);
    } catch (e) {
      this.errors.update((x) => ({ ...x, [key]: e instanceof ApiError ? e.message : S.errors['generic'] }));
    } finally {
      this.busy.update(({ [key]: _, ...rest }) => rest);
    }
  }

  stale(at: number | undefined) {
    return !at || Date.now() - at > FRESH_MS;
  }

  refreshBoot() {
    return this.guarded('boot', async () => {
      const { summary, ...boot } = await this.api.call<Boot & { summary: Summary }>('bootstrap', { month: this.month() });
      this.setBoot(boot, summary);
    });
  }

  /** Setup hands over the bootstrap it already fetched. */
  setBoot(boot: Boot, summary?: Summary) {
    this.boot.set({ data: { wallets: boot.wallets, expenseItems: boot.expenseItems, incomeItems: boot.incomeItems, months: boot.months }, at: Date.now() });
    if (summary) this.putSummary(summary);
  }

  loadSummary(month: string) {
    return this.guarded(`summary:${month}`, async () => this.putSummary(await this.api.call<Summary>('summary.get', { month })));
  }

  loadList(month: string) {
    return this.guarded(`list:${month}`, async () => {
      const { items } = await this.api.call<{ items: Entry[] }>('transactions.list', { month });
      this.lists.update((l) => ({ ...l, [month]: { data: items, at: Date.now() } }));
    });
  }

  private putSummary(s: Summary | null) {
    if (s) this.summaries.update((x) => ({ ...x, [s.month]: { data: s, at: Date.now() } }));
  }

  find(block: Kind, id: number): Entry | undefined {
    for (const { data } of Object.values(this.lists())) {
      const e = data.find((x) => x.ref.block === block && x.ref.id === id);
      if (e) return e;
    }
    return undefined;
  }

  // ---- writes --------------------------------------------------------------

  /** Optimistic: the entry shows at once as "syncing", then confirms or stays as "failed" with Retry. */
  create(kind: Kind, draft: Draft) {
    const p: Pending = { clientId: crypto.randomUUID(), kind, draft, state: 'syncing' };
    this.outbox.update((o) => [p, ...o]);
    this.remember(kind, draft);
    return this.send(p);
  }

  retry(clientId: string) {
    const p = this.outbox().find((x) => x.clientId === clientId);
    if (p) return this.send(p); // same clientId: the server never applies it twice
    return Promise.resolve();
  }

  discard(clientId: string) {
    this.outbox.update((o) => o.filter((x) => x.clientId !== clientId));
  }

  private async send(p: Pending) {
    this.setPending(p.clientId, { state: 'syncing', error: undefined });
    try {
      const r = await this.api.call<{ summary: Summary | null }>(`${p.kind}.create`, p.draft, { clientId: p.clientId });
      this.putSummary(r.summary);
      await this.loadList(p.draft.date.slice(0, 7));
      this.discard(p.clientId);
    } catch (e) {
      this.setPending(p.clientId, { state: 'failed', error: e instanceof ApiError ? e.message : S.errors['generic'] });
    }
  }

  private setPending(clientId: string, patch: Partial<Pending>) {
    this.outbox.update((o) => o.map((x) => (x.clientId === clientId ? { ...x, ...patch } : x)));
  }

  /** Edits need a connection: the server checks the row still matches what was loaded (CONFLICT otherwise). */
  async update(entry: Entry, after: Draft) {
    const r = await this.api.call<{ summary: Summary | null; movedFrom?: string }>(`${entry.kind}.update`, {
      ref: entry.ref,
      before: before(entry),
      after,
    });
    this.putSummary(r.summary);
    this.remember(entry.kind, after);
    await Promise.all([...new Set([entry.date.slice(0, 7), after.date.slice(0, 7)])].map((m) => this.loadList(m)));
    if (r.movedFrom) await this.loadSummary(r.movedFrom);
  }

  async remove(entry: Entry) {
    const r = await this.api.call<{ summary: Summary | null }>(`${entry.kind}.delete`, { ref: entry.ref, before: before(entry) });
    this.putSummary(r.summary);
    const month = entry.date.slice(0, 7);
    this.lists.update((l) => (l[month] ? { ...l, [month]: { ...l[month], data: l[month].data.filter((x) => x !== entry) } } : l));
    await this.loadList(month);
  }

  // ---- recent choices first ------------------------------------------------

  private remember(kind: Kind, d: Draft) {
    const push = (key: string, v: string | undefined) => {
      if (v) this.recent.update((r) => ({ ...r, [key]: [v, ...(r[key] ?? []).filter((x) => x !== v)].slice(0, 5) }));
    };
    push(kind, d.item);
    push('wallets', d.wallet);
    push('wallets', d.from);
    push('wallets', d.to);
  }

  /** Recently used first, then the sheet's own order; Selisih saldo always last (Known quirks). */
  ordered(names: string[], key: string): string[] {
    const recent = (this.recent()[key] ?? []).filter((n) => names.includes(n) && n !== SELISIH);
    const rest = names.filter((n) => !recent.includes(n) && n !== SELISIH);
    return [...recent, ...rest, ...names.filter((n) => n === SELISIH)];
  }
}

/** The row as the app loaded it, for the server's CONFLICT check. */
export function before(e: Entry): Draft {
  const { ref: _ref, kind: _kind, ...draft } = e;
  return draft;
}
