// Transactions: three side-by-side blocks (Expenses B:G, Income I:N, Transfers P:U). Sheet rules 1-11.
import { budgetItems, walletList } from './bootstrap';
import { COUNTERS, nextId, numberBlanks } from './ids';
import { AppError, bustCache, cached, Loc, locate, parseMonth, parseYmd, withLock, ymd } from './sheet';
import { summaryAfterWrite } from './summary';

export type Block = 'expense' | 'income' | 'transfer';
export const BLOCKS: Block[] = ['expense', 'income', 'transfer'];
const SELISIH = 'Selisih saldo';
const WIDTH = 6; // ID + Date, Amount, Description, then item & wallet (or from & to)

export type Entry = { date: string; amount: number; description: string; item?: string; wallet?: string; from?: string; to?: string };
export type Ref = { tab: 'Transactions'; block: Block; id: number };
type Lists = { wallets: string[]; items: string[] };

/** Pure, rules 10 and sign rules: check params and return the five cell values (date still a string). */
export function validateEntry(block: Block, p: Record<string, unknown>, lists: Lists) {
  const fields: Record<string, string> = {};
  const date = parseYmd(p['date']);
  if (!date) fields['date'] = 'Use a real date, YYYY-MM-DD';
  const amount = p['amount'];
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0) fields['amount'] = 'Enter an amount other than zero';
  const description = p['description'] ?? '';
  if (typeof description !== 'string' || description.length > 500) fields['description'] = 'Text up to 500 characters';
  const has = (list: string[], v: unknown) => typeof v === 'string' && list.includes(v);
  let a: unknown, b: unknown;
  if (block === 'transfer') {
    [a, b] = [p['from'], p['to']];
    if (!has(lists.wallets, a)) fields['from'] = 'Pick a wallet from the sheet';
    if (!has(lists.wallets, b)) fields['to'] = 'Pick a wallet from the sheet';
    if (a === b) fields['to'] = 'From and To must differ';
    if (typeof amount === 'number' && amount < 0) fields['amount'] = 'Transfers are positive; the direction is From → To';
  } else {
    [a, b] = [p['item'], p['wallet']];
    if (!has(lists.items, a)) fields['item'] = `Pick an ${block} item from the Budget tab`;
    if (!has(lists.wallets, b)) fields['wallet'] = 'Pick a wallet from the sheet';
    if (a === SELISIH && typeof amount === 'number' && amount < 0)
      fields['amount'] = 'Selisih saldo is positive only; record missing money as an expense, found money as income';
  }
  if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Check the highlighted fields', fields);
  return { date: p['date'] as string, ymd: date!, amount: amount as number, description: (description as string).trim(), a: a as string, b: b as string };
}

/** Pure: a block row [id, date, amount, desc, a, b] → the API's entry shape (date already YYYY-MM-DD). */
export function toEntry(block: Block, r: unknown[], date: string): Entry & { id: number } {
  const base = { id: r[0] as number, date, amount: r[2] as number, description: String(r[3]) };
  return block === 'transfer' ? { ...base, from: String(r[4]), to: String(r[5]) } : { ...base, item: String(r[4]), wallet: String(r[5]) };
}

/** Pure: does the row still hold what the app last loaded? (CONFLICT check) */
export function sameEntry(block: Block, row: Entry, before: Record<string, unknown>) {
  const keys = block === 'transfer' ? ['date', 'amount', 'description', 'from', 'to'] : ['date', 'amount', 'description', 'item', 'wallet'];
  return keys.every((k) => String((row as Record<string, unknown>)[k] ?? '') === String(before[k] ?? ''));
}

// shortcut: setup lists are cached 5 minutes outside the write generation, so a wallet or item just added
// in the sheet can be refused for up to 5 minutes; read them fresh if that ever bites.
export function lists(block: Block): Lists {
  const cache = CacheService.getScriptCache();
  const key = `lists:${block}`;
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const v = { wallets: walletList().map((w) => w.name), items: block === 'transfer' ? [] : budgetItems(block).map((i) => i.name) };
  cache.put(key, JSON.stringify(v), 300);
  return v;
}

/** Every row of a block from its first data row to the sheet's last row, with sheet row numbers. */
function blockRows(loc: Loc) {
  const last = loc.sheet.getLastRow();
  const vals = last >= loc.firstRow ? loc.sheet.getRange(loc.firstRow, loc.col, last - loc.firstRow + 1, WIDTH).getValues() : [];
  return vals.map((r, i) => ({ row: loc.firstRow + i, r }));
}

/** Rows of all three blocks from a single getValues over B..U (the blocks share one sheet and first row). */
function readAllBlocks(): Record<Block, unknown[][]> {
  const locs = BLOCKS.map((b) => locate(b));
  const first = Math.min(...locs.map((l) => l.firstRow));
  const left = Math.min(...locs.map((l) => l.col));
  const right = Math.max(...locs.map((l) => l.col + WIDTH - 1));
  const sheet = locs[0].sheet;
  const n = sheet.getLastRow() - first + 1;
  const vals = n > 0 ? sheet.getRange(first, left, n, right - left + 1).getValues() : [];
  const out = {} as Record<Block, unknown[][]>;
  BLOCKS.forEach((b, i) => {
    const off = locs[i].col - left;
    out[b] = vals.slice(locs[i].firstRow - first).map((r) => r.slice(off, off + WIDTH));
  });
  return out;
}

function sortBlock(loc: Loc) {
  const rows = blockRows(loc).filter((x) => x.r[1] !== '');
  if (!rows.length) return;
  const last = rows[rows.length - 1].row;
  // Rule 4: only this block's six columns, oldest first; ID breaks ties so same-day order is stable.
  loc.sheet.getRange(loc.firstRow, loc.col, last - loc.firstRow + 1, WIDTH).sort([
    { column: loc.col + 1, ascending: true },
    { column: loc.col, ascending: true },
  ]);
}

function findById(block: Block, loc: Loc, id: unknown) {
  if (typeof id !== 'number' || !Number.isInteger(id)) throw new AppError('VALIDATION', 'ref.id must be a whole number', { ref: 'id' });
  const hit = blockRows(loc).find((x) => x.r[0] === id);
  if (!hit) throw new AppError('NOT_FOUND', `No ${block} with ID ${id}; it may have been deleted in the sheet`);
  return hit;
}

function checkRef(block: Block, ref: unknown): Ref {
  const r = ref as Ref;
  if (!r || r.tab !== 'Transactions' || r.block !== block) throw new AppError('VALIDATION', `ref must point at the ${block} block`, { ref: 'block' });
  return r;
}

const asDate = ([y, m, d]: [number, number, number]) => new Date(y, m - 1, d); // midnight in the script's zone
const monthOf = (date: string) => date.slice(0, 7);

/** transactions.list: one month across all three blocks, newest first. Numbers any row still missing an ID (rule 8 backup). */
export function list(params: Record<string, unknown>) {
  const month = params['month'];
  if (!parseMonth(month)) throw new AppError('VALIDATION', 'month must be YYYY-MM', { month: 'format' });
  const wallet = params['wallet'] ? String(params['wallet']) : null;
  const item = params['item'] ? String(params['item']) : null;
  const all = cached(`list:${month}`, () => {
    // One read covers all three blocks; the lock is taken only if a dated row still lacks its ID.
    let rows = readAllBlocks();
    const blank = BLOCKS.filter((b) => rows[b].some((r) => r[1] !== '' && r[0] === ''));
    if (blank.length) {
      withLock(() => blank.forEach((b) => numberBlanks(b)));
      bustCache();
      rows = readAllBlocks();
    }
    // Compare Date objects first: Utilities.formatDate is slow, so only this month's rows get formatted.
    const [y, m] = parseMonth(month)!;
    const [from, to] = [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
    const items: (Entry & { ref: Ref; kind: Block })[] = [];
    for (const block of BLOCKS)
      for (const r of rows[block]) {
        const t = r[1] instanceof Date ? r[1].getTime() : NaN;
        if (!(t >= from && t < to)) continue;
        const date = ymd(r[1])!;
        const { id, ...entry } = toEntry(block, r, date);
        items.push({ ref: { tab: 'Transactions', block, id }, kind: block, ...entry });
      }
    // Newest first; within a day, the higher (later) ID first.
    return items.sort((x, y) => (x.date === y.date ? y.ref.id - x.ref.id : x.date < y.date ? 1 : -1));
  });
  return {
    items: all.filter(
      (e) => (!wallet || e.wallet === wallet || e.from === wallet || e.to === wallet) && (!item || e.item === item),
    ),
  };
}

export const FEE_ITEM = 'Biaya Transfer';

/** Pure: transfer.create's optional fee → the Biaya Transfer expense params, or null for no fee. */
export function feeEntry(p: Record<string, unknown>) {
  const fee = p['fee'];
  if (fee === undefined || fee === null || fee === 0) return null;
  if (typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0)
    throw new AppError('VALIDATION', 'Check the highlighted fields', { fee: 'A fee is positive, or 0 for none' });
  const desc = typeof p['description'] === 'string' ? p['description'].trim() : '';
  return { date: p['date'], amount: fee, item: FEE_ITEM, wallet: p['from'], description: `Adm: ${desc}`.trim() };
}

type Valid = ReturnType<typeof validateEntry>;

/** Rules 3, 4 and 7: write one row into the block's first empty row and keep it sorted. Caller holds the lock. */
function writeRow(block: Block, v: Valid, props: GoogleAppsScript.Properties.Properties) {
  const loc = locate(block);
  const rows = blockRows(loc);
  // Rule 7: keep 200 spare rows ahead of the data.
  const lastData = rows.filter((x) => x.r[1] !== '').pop()?.row ?? loc.firstRow - 1;
  if (loc.sheet.getMaxRows() - lastData < 50) loc.sheet.insertRowsAfter(loc.sheet.getMaxRows(), 200);
  // Rule 4: first empty row of this block, found by its Date column.
  const target = rows.find((x) => x.r[1] === '')?.row ?? loc.sheet.getLastRow() + 1;
  // Rule 3: next number from the counter, never below the column's max + 1.
  const key = `next:${COUNTERS[block]}`;
  const id = nextId(props.getProperty(key), rows.map((x) => x.r[0]));
  props.setProperty(key, String(id + 1));
  // Rule 11: typed values, never strings for numbers and dates.
  loc.sheet.getRange(target, loc.col, 1, WIDTH).setValues([[id, asDate(v.ymd), v.amount, v.description, v.a, v.b]]);
  loc.sheet.getRange(target, loc.col).setNumberFormat('0');
  // Appending on or after the last date keeps the block in order; only an earlier date needs the sort.
  const lastDate = rows.filter((x) => x.r[1] instanceof Date).pop()?.r[1] as Date | undefined;
  if (target < lastData || (lastDate && asDate(v.ymd).getTime() < lastDate.getTime())) sortBlock(loc);
  return id;
}

const txRef = (block: string, id: number) => ({ tab: 'Transactions' as const, block, id });

/** <block>.create: rule 9 idempotency by clientId. A transfer with a fee also writes its Biaya Transfer expense, in the same lock. */
export function create(block: Block, params: Record<string, unknown>, clientId: unknown) {
  const v = validateEntry(block, params, lists(block));
  const feeParams = block === 'transfer' ? feeEntry(params) : null;
  let fee: Valid | null = null;
  if (feeParams) {
    try {
      fee = validateEntry('expense', feeParams, lists('expense'));
    } catch (e) {
      if (e instanceof AppError && e.fields?.['item']) throw new AppError('VALIDATION', `Add the expense item ${FEE_ITEM} to the Budget tab first`, { fee: 'item' });
      throw e;
    }
  }
  if (clientId !== undefined && (typeof clientId !== 'string' || !/^[\w-]{8,64}$/.test(clientId)))
    throw new AppError('VALIDATION', 'clientId must be a UUID', { clientId: 'format' });
  const props = PropertiesService.getScriptProperties();
  return withLock(() => {
    if (clientId) {
      const seen = props.getProperty(`cid:${clientId}`);
      if (seen) {
        const [b, id, , feeId] = seen.split(':');
        return {
          ref: txRef(b, Number(id)),
          ...(feeId ? { feeRef: txRef('expense', Number(feeId)) } : {}),
          summary: summaryAfterWrite(monthOf(v.date)),
          duplicate: true,
        };
      }
    }
    const id = writeRow(block, v, props);
    const feeId = fee ? writeRow('expense', fee, props) : null;
    if (clientId) props.setProperty(`cid:${clientId}`, `${block}:${id}:${Date.now()}${feeId ? `:${feeId}` : ''}`);
    bustCache();
    return {
      ref: txRef(block, id),
      ...(feeId ? { feeRef: txRef('expense', feeId) } : {}),
      summary: summaryAfterWrite(monthOf(v.date)),
    };
  });
}

/** <block>.update: find by ID, refuse with CONFLICT if the row changed since the app loaded it. */
export function update(block: Block, params: Record<string, unknown>) {
  const ref = checkRef(block, params['ref']);
  const before = (params['before'] ?? {}) as Record<string, unknown>;
  const v = validateEntry(block, (params['after'] ?? {}) as Record<string, unknown>, lists(block));
  return withLock(() => {
    const loc = locate(block);
    const { row, r } = findById(block, loc, ref.id);
    const now = toEntry(block, r, ymd(r[1]) ?? '');
    if (!sameEntry(block, now, before)) throw new AppError('CONFLICT', 'This entry changed in the sheet since you loaded it');
    loc.sheet.getRange(row, loc.col + 1, 1, WIDTH - 1).setValues([[asDate(v.ymd), v.amount, v.description, v.a, v.b]]);
    if (v.date !== now.date) sortBlock(loc);
    bustCache();
    return { ref, summary: summaryAfterWrite(monthOf(v.date)), ...(monthOf(v.date) !== monthOf(now.date) ? { movedFrom: monthOf(now.date) } : {}) };
  });
}

/** <block>.delete: rule 5, only this block's six cells, shifting up. */
export function remove(block: Block, params: Record<string, unknown>) {
  const ref = checkRef(block, params['ref']);
  const before = (params['before'] ?? {}) as Record<string, unknown>;
  return withLock(() => {
    const loc = locate(block);
    const { row, r } = findById(block, loc, ref.id);
    const now = toEntry(block, r, ymd(r[1]) ?? '');
    if (!sameEntry(block, now, before)) throw new AppError('CONFLICT', 'This entry changed in the sheet since you loaded it');
    loc.sheet.getRange(row, loc.col, 1, WIDTH).deleteCells(SpreadsheetApp.Dimension.ROWS);
    bustCache();
    return { ref, summary: summaryAfterWrite(monthOf(now.date)) };
  });
}
