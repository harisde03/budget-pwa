import { Injectable, effect, inject, signal } from '@angular/core';
import { Api, ApiError } from './api';
import { thisMonth } from './money';
import { S } from './strings';
import { Toast } from './ui';

export type Kind = 'expense' | 'income' | 'transfer';
export type Wallet = { name: string; group: string; color: string; opening: number; broker: boolean };
/** emoji comes from the Budget tab's Emoji column; null shows a plain dot. */
export type Item = { name: string; category: string; emoji: string | null };
export type Boot = { wallets: Wallet[]; expenseItems: Item[]; incomeItems: Item[]; months: [string, string] };
export type ItemFigures = { name: string; category: string; planned: number | null; actual: number | null; diff: number | null };
export type Summary = {
  month: string;
  startBalance: number | null;
  expected: number | null;
  endBalance: number | null;
  savedThisMonth: number | null;
  portfolioGainToday: number | null;
  wallets: { name: string; balance: number | null; share: number | null }[];
  totals: Record<'direct' | 'indirect' | 'portfolio' | 'lentThisMonth' | 'repaidThisMonth' | 'float' | 'full' | 'asset', number | null>;
  categories?: { name: string; planned: number | null; actual: number | null; pctUsed: number | null }[];
  expenseItems?: ItemFigures[];
  incomeItems?: ItemFigures[];
  /** Summary's category Total row and the "Left" under it. */
  categoryTotal?: { planned: number | null; actual: number | null; left: number | null; pctUsed: number | null };
  expenseTotal?: { planned: number | null; actual: number | null; diff: number | null };
  incomeTotal?: { planned: number | null; actual: number | null; diff: number | null };
};
/** What a person fills in. Expense/income use item + wallet, transfers use from + to (and an optional fee on create). */
export type Draft = { date: string; amount: number; description: string; item?: string; wallet?: string; from?: string; to?: string; fee?: number };
export type Ref = { tab: 'Transactions'; block: Kind; id: number };
export type Entry = Draft & { ref: Ref; kind: Kind };
/** A new entry in the offline queue: waiting to be sent, being sent, or refused / unreachable (Retry). */
export type Pending = { clientId: string; kind: Kind; draft: Draft; state: 'waiting' | 'syncing' | 'failed'; error?: string };
type Stamped<T> = { data: T; at: number };
export type LoanType = 'Lent' | 'Repaid' | 'Adjust';
export type LoanDraft = { date: string; borrower: string; type: LoanType; amount: number; wallet: string; description: string };
export type Loan = LoanDraft & { ref: { tab: 'Loans'; block: 'loan'; id: number } };
/** The sheet's per-borrower figures; a settled borrower has owed 0 and no figures. */
export type Borrower = { name: string; lent: number | null; repaid: number | null; owed: number; settled?: boolean };
export type Loans = { stillOwed: number | null; borrowers: Borrower[]; entries: Loan[] };

export const SELISIH = 'Selisih saldo';
const FRESH_MS = 60_000;
/** Delete waits this long on the phone so Undo can cancel it before anything is sent. */
export const UNDO_MS = 4_000;
const refKey = (r: Ref) => `${r.block}:${r.id}`;
/** Errors that say nothing about the entry itself: the sheet was out of reach, so try again later. */
const UNREACHABLE = new Set(['OFFLINE', 'TIMEOUT', 'BUSY', 'BAD_RESPONSE']);
const message = (e: unknown) => (e instanceof ApiError ? e.message : S.errors['generic']);

/** The outbox lives in IndexedDB (PLAN, Offline queue), as one record. Without IndexedDB (tests) it is kept in memory only. */
function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('budget', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = fn(db.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
      req.transaction!.oncomplete = req.transaction!.onerror = () => db.close();
    };
  });
}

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
  private readonly toast = inject(Toast);

  readonly month = signal(thisMonth());
  readonly boot = signal<Stamped<Boot> | null>(read('budget.boot', null));
  readonly summaries = signal<Record<string, Stamped<Summary>>>(read('budget.summaries', {}));
  readonly lists = signal<Record<string, Stamped<Entry[]>>>(read('budget.lists', {}));
  readonly loans = signal<Stamped<Loans> | null>(read('budget.loans', null));
  /** The offline queue, newest first. Read from IndexedDB at start-up; written back on every change once read. */
  readonly outbox = signal<Pending[]>([]);
  private readonly outboxRead = signal(false);
  private saving = Promise.resolve();
  private syncing = false;
  readonly offline = signal(!navigator.onLine);
  /** When the queue last reached the sheet, for "Last synced 07:12". */
  readonly lastSync = signal<number | null>(read('budget.lastSync', null));
  /**
   * Deletes sent but not yet confirmed. Kept on the phone so a reload mid-delete neither shows the row again
   * nor forgets the call: it is sent again on open (an ID is never reused, so NOT_FOUND means it is gone).
   */
  private readonly deleting = signal<Entry[]>(read('budget.deleting', []));
  private readonly inFlight = new Set<string>();
  /** In-flight reads, by key ("summary:2026-12", "list:2026-12", "boot"), and the last error per key. */
  readonly busy = signal<Record<string, boolean>>({});
  readonly errors = signal<Record<string, string>>({});
  /** Home's eye button. */
  readonly hideAmounts = signal<boolean>(read('budget.hide', false));
  /** Set by the first connection, cleared by the first save: Home shows "You're all set" meanwhile. */
  readonly welcome = signal<boolean>(read('budget.welcome', false));
  /** Entries deleted on the phone and waiting out their Undo window; hidden from every list. */
  readonly held = signal<Set<string>>(new Set());
  private readonly recent = signal<Record<string, string[]>>(read('budget.recent', {}));

  constructor() {
    effect(() => write('budget.boot', this.boot()));
    effect(() => write('budget.summaries', this.summaries()));
    effect(() => write('budget.lists', this.lists()));
    effect(() => write('budget.loans', this.loans()));
    effect(() => write('budget.recent', this.recent()));
    effect(() => write('budget.hide', this.hideAmounts()));
    effect(() => write('budget.welcome', this.welcome()));
    effect(() => write('budget.lastSync', this.lastSync()));
    effect(() => write('budget.deleting', this.deleting()));
    effect(() => {
      const o = this.outbox();
      if (!this.outboxRead()) return; // never overwrite the stored queue with the empty start value
      const stored = o.map((p) => (p.state === 'syncing' ? { ...p, state: 'waiting' as const } : p));
      this.saving = this.saving.then(() => idb('readwrite', (s) => s.put(stored, 'outbox'))).then(
        () => {},
        () => {},
      );
    });
    addEventListener('online', () => {
      this.offline.set(false);
      this.resume();
    });
    addEventListener('offline', () => this.offline.set(true));
    void this.open();
  }

  /** App open: bring back the stored queue (behind anything added meanwhile), then send it. */
  private async open() {
    const stored = (await idb<Pending[]>('readonly', (s) => s.get('outbox')).catch(() => undefined)) ?? [];
    this.outbox.update((o) => [...o, ...stored.filter((p) => !o.some((x) => x.clientId === p.clientId))]);
    this.outboxRead.set(true);
    this.resume();
  }

  /** On open and on reconnect: retry everything that is left. */
  private resume() {
    void this.retryFailed(true);
    for (const e of this.deleting()) this.sendDelete(e).catch((err) => this.toast.show({ text: message(err) }, 5000));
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

  /** The newest transfers across every loaded month, for "Repeat a recent transfer". */
  recentTransfers(n: number): Entry[] {
    return Object.values(this.lists())
      .flatMap((l) => l.data)
      .filter((e) => e.kind === 'transfer')
      .sort((a, b) => (a.date === b.date ? b.ref.id - a.ref.id : a.date < b.date ? 1 : -1))
      .slice(0, n);
  }

  // ---- writes --------------------------------------------------------------

  /** Queued first, shown at once as "Not synced"; sent right away when online, otherwise on reconnect or the next open. */
  create(kind: Kind, draft: Draft) {
    const p: Pending = { clientId: crypto.randomUUID(), kind, draft, state: 'waiting' };
    this.outbox.update((o) => [p, ...o]);
    this.remember(kind, draft);
    this.welcome.set(false);
    return this.sync();
  }

  /** Same clientId every time: the server never applies an entry twice (rule 9). */
  retry(clientId: string) {
    this.setPending(clientId, { state: 'waiting' });
    return this.sync();
  }

  retryFailed(announce = true) {
    this.outbox.update((o) => o.map((p) => (p.state === 'failed' ? { ...p, state: 'waiting' } : p)));
    return this.sync(announce);
  }

  discard(clientId: string) {
    this.outbox.update((o) => o.filter((x) => x.clientId !== clientId));
  }

  /**
   * Send waiting entries oldest first, one call at a time (PLAN, Offline queue). A refused entry (VALIDATION)
   * is marked failed and the rest go on; anything else means the sheet is out of reach, so the run stops there.
   * announce: say "N entries sent" at the end (Sync now, reconnect, open), not after an ordinary save.
   */
  async sync(announce = false) {
    if (this.syncing || this.offline() || !this.outboxRead()) return;
    this.syncing = true;
    let sent = 0;
    try {
      for (let p = this.oldestWaiting(); p; p = this.oldestWaiting()) {
        this.setPending(p.clientId, { state: 'syncing', error: undefined });
        try {
          const r = await this.api.call<{ summary: Summary | null }>(`${p.kind}.create`, p.draft, { clientId: p.clientId });
          this.putSummary(r.summary);
          await this.loadList(p.draft.date.slice(0, 7));
          this.discard(p.clientId);
          this.lastSync.set(Date.now());
          sent++;
        } catch (e) {
          this.setPending(p.clientId, { state: 'failed', error: message(e) });
          if (!(e instanceof ApiError && e.code === 'VALIDATION')) break;
        }
      }
    } finally {
      this.syncing = false;
    }
    if (announce && sent) this.toast.show({ text: S.sync.sent(sent), icon: 'ok' });
  }

  private oldestWaiting() {
    return [...this.outbox()].reverse().find((p) => p.state === 'waiting');
  }

  private setPending(clientId: string, patch: Partial<Pending>) {
    this.outbox.update((o) => o.map((x) => (x.clientId === clientId ? { ...x, ...patch } : x)));
  }

  /**
   * Edits need a connection: the server checks the row still matches what was loaded (CONFLICT otherwise).
   * A new type moves the row to the other block: add there first, then delete here, so a failure never loses it.
   */
  async update(entry: Entry, kind: Kind, after: Draft) {
    const months = new Set([entry.date.slice(0, 7), after.date.slice(0, 7)]);
    try {
      if (kind === entry.kind) {
        const r = await this.api.call<{ summary: Summary | null; movedFrom?: string }>(`${kind}.update`, {
          ref: entry.ref,
          before: before(entry),
          after,
        });
        this.putSummary(r.summary);
        this.patchLists(entry, { ...entry, ...after });
      } else {
        const created = await this.api.call<{ summary: Summary | null }>(`${kind}.create`, after, { clientId: crypto.randomUUID() });
        this.putSummary(created.summary);
        const r = await this.api.call<{ summary: Summary | null }>(`${entry.kind}.delete`, { ref: entry.ref, before: before(entry) });
        this.putSummary(r.summary);
        this.patchLists(entry, null);
      }
      this.remember(kind, after);
    } finally {
      // Success or CONFLICT alike: refresh in the background (the write already returned its summary), so Edit closes at once.
      for (const m of months) {
        void this.loadList(m);
        if (m !== after.date.slice(0, 7)) void this.loadSummary(m);
      }
    }
  }

  /** Swap old for next in the cached lists right away (null drops it); the background reload then settles order and ids. */
  private patchLists(old: Entry, next: Entry | null) {
    const from = old.date.slice(0, 7);
    const to = next?.date.slice(0, 7);
    this.lists.update((l) => {
      const out = { ...l };
      if (out[from]) out[from] = { ...out[from], data: out[from].data.filter((x) => refKey(x.ref) !== refKey(old.ref)) };
      if (next && to && out[to]) out[to] = { ...out[to], data: [next, ...out[to].data] };
      return out;
    });
  }

  /**
   * Delete with Undo: the row hides at once, and the call goes out only after UNDO_MS.
   * Returns undo(); onError gets the message if the sheet refuses (the row then reappears).
   */
  holdDelete(entry: Entry, onError: (message: string) => void): () => void {
    const key = refKey(entry.ref);
    this.held.update((h) => new Set(h).add(key));
    const release = () =>
      this.held.update((h) => {
        const n = new Set(h);
        n.delete(key);
        return n;
      });
    const timer = setTimeout(async () => {
      try {
        await this.sendDelete(entry);
      } catch (e) {
        onError(message(e));
      } finally {
        release();
      }
    }, UNDO_MS);
    return () => {
      clearTimeout(timer);
      release();
    };
  }

  isHeld(e: Entry) {
    const k = refKey(e.ref);
    return this.held().has(k) || this.deleting().some((d) => refKey(d.ref) === k);
  }

  /**
   * The delete call. The entry stays in `deleting` (hidden, stored) until the sheet answers; if the sheet was
   * out of reach it stays there and is sent again on reconnect or open, without an error.
   */
  private async sendDelete(entry: Entry) {
    const key = refKey(entry.ref);
    if (this.inFlight.has(key)) return;
    this.inFlight.add(key);
    this.deleting.update((d) => (d.some((x) => refKey(x.ref) === key) ? d : [...d, entry]));
    const month = entry.date.slice(0, 7);
    const forget = () => this.deleting.update((d) => d.filter((x) => refKey(x.ref) !== key));
    try {
      const r = await this.api.call<{ summary: Summary | null }>(`${entry.kind}.delete`, { ref: entry.ref, before: before(entry) });
      this.putSummary(r.summary);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (UNREACHABLE.has(code)) return; // stays hidden and stored; sent again on reconnect or open
      if (code !== 'NOT_FOUND') {
        forget(); // refused (CONFLICT…): the row shows again, as the sheet now has it
        void this.loadList(month);
        throw e;
      }
      // NOT_FOUND: already gone (sent before a reload, or deleted in the sheet); IDs are never reused.
    } finally {
      this.inFlight.delete(key);
    }
    this.lists.update((l) => (l[month] ? { ...l, [month]: { ...l[month], data: l[month].data.filter((x) => refKey(x.ref) !== key) } } : l));
    forget();
    await this.loadList(month);
  }

  // ---- budget (online only: the plan is not an entry, so it is never queued) ----------------------

  async setPlanned(kind: 'expense' | 'income', item: string, month: string, amount: number) {
    const r = await this.api.call<{ summary: Summary | null }>('budget.setPlanned', { kind, item, month, amount });
    if (r.summary) this.putSummary(r.summary);
    else void this.loadSummary(month);
  }

  /** Returns how many items had an amount in `from`. */
  async copyPlan(from: string, to: string) {
    const r = await this.api.call<{ copied: number; summary: Summary | null }>('budget.copyMonth', { from, to });
    if (r.summary) this.putSummary(r.summary);
    else void this.loadSummary(to);
    return r.copied;
  }

  // ---- loans (online only, like the plan: Loans has no offline queue) ----------------------------

  loadLoans() {
    return this.guarded('loans', async () => {
      const data = await this.api.call<Loans>('loans.get', { includeSettled: true });
      this.loans.set({ data, at: Date.now() });
    });
  }

  /** loan.create / .update / .delete / .settle, then the Loans figures again (the write returns only the summary). */
  async loanWrite<T extends { summary: Summary | null; movedFrom?: string }>(action: string, params: object, clientId?: string) {
    const r = await this.api.call<T>(action, params, { clientId });
    this.putSummary(r.summary);
    if (r.movedFrom) void this.loadSummary(r.movedFrom);
    void this.loadLoans();
    return r;
  }

  /** Take a deleted entry out of the cached Loans at once; the background reload brings the figures. */
  /** Show a settle at once; the background reload brings the sheet's own figures. */
  settledLocally(name: string, amount: number) {
    this.loans.update((l) => l && { ...l, data: {
      ...l.data,
      stillOwed: l.data.stillOwed === null ? null : l.data.stillOwed - amount,
      borrowers: l.data.borrowers.map((b) => (b.name === name ? { name, lent: null, repaid: null, owed: 0, settled: true } : b)),
    } });
  }

  dropLoan(id: number) {
    this.loans.update((l) => l && { ...l, data: { ...l.data, entries: l.data.entries.filter((e) => e.ref.id !== id) } });
  }

  // ---- recent choices first ------------------------------------------------

  private remember(kind: Kind, d: Draft) {
    const push = (key: string, v: string | undefined) => {
      if (v) this.recent.update((r) => ({ ...r, [key]: [v, ...(r[key] ?? []).filter((x) => x !== v)].slice(0, 5) }));
    };
    push(kind, d.item);
    push(`wallet:${kind}`, d.wallet);
    push('wallets', d.wallet);
    push('wallets', d.from);
    push('wallets', d.to);
  }

  /** The wallet last used for this kind of entry, so Add opens on it. */
  lastWallet(kind: Kind): string | undefined {
    return this.recent()[`wallet:${kind}`]?.[0] ?? this.recent()['wallets']?.[0];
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
