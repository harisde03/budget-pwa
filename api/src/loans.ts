// Loans (milestone 7): entries B:H from row 11, the per-borrower spill J:M and "Still owed" K3. Rules 1-3, 6-11, 19-20.
import { lists } from './entries';
import { COUNTERS, nextId, numberBlanks } from './ids';
import { AppError, bustCache, cached, cell, Loc, locate, parseYmd, readRows, untilBlank, withLock, ymd } from './sheet';
import { summaryAfterWrite } from './summary';

const WIDTH = 7; // ID, Date, Borrower, Description, Type, Amount, Wallet
export const TYPES = ['Lent', 'Repaid', 'Adjust'] as const;
type LoanType = (typeof TYPES)[number];
export type Loan = { date: string; borrower: string; description: string; type: string; amount: number; wallet: string };
export type LoanRef = { tab: 'Loans'; block: 'loan'; id: number };
const loanRef = (id: number): LoanRef => ({ tab: 'Loans', block: 'loan', id });

/** Pure, rule 10 and the sign rules: Lent/Repaid positive with a wallet, Adjust not zero and no wallet. */
export function validateLoan(p: Record<string, unknown>, wallets: string[]) {
  const fields: Record<string, string> = {};
  const date = parseYmd(p['date']);
  if (!date) fields['date'] = 'Use a real date, YYYY-MM-DD';
  const borrower = typeof p['borrower'] === 'string' ? p['borrower'].trim() : '';
  if (!borrower || borrower.length > 100) fields['borrower'] = 'Pick a borrower or type a new name';
  const type = p['type'] as LoanType;
  if (!TYPES.includes(type)) fields['type'] = 'Lent, Repaid or Adjust';
  const amount = p['amount'];
  const isNum = typeof amount === 'number' && Number.isFinite(amount);
  if (!isNum || amount === 0) fields['amount'] = 'Enter an amount other than zero';
  else if (type !== 'Adjust' && amount < 0) fields['amount'] = 'Lent and Repaid are positive; use Adjust to correct the other way';
  const wallet = p['wallet'] ?? '';
  if (type === 'Adjust' && wallet !== '') fields['wallet'] = 'Adjust has no wallet';
  if (type !== 'Adjust' && !(typeof wallet === 'string' && wallets.includes(wallet))) fields['wallet'] = 'Pick a wallet from the sheet';
  const description = p['description'] ?? '';
  if (typeof description !== 'string' || description.length > 500) fields['description'] = 'Text up to 500 characters';
  if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Check the highlighted fields', fields);
  return { date: p['date'] as string, ymd: date!, borrower, type, amount: amount as number, wallet: wallet as string, description: (description as string).trim() };
}
type Valid = ReturnType<typeof validateLoan>;

/** Pure: a sheet row [id, date, borrower, desc, type, amount, wallet] → the API's loan shape. */
export const toLoan = (r: unknown[], date: string): Loan & { id: number } => ({
  id: r[0] as number,
  date,
  borrower: String(r[2]),
  description: String(r[3]),
  type: String(r[4]),
  amount: r[5] as number,
  wallet: String(r[6]),
});

/** Pure: does the row still hold what the app last loaded? (CONFLICT check) */
export const sameLoan = (row: Loan, before: Record<string, unknown>) =>
  (['date', 'borrower', 'description', 'type', 'amount', 'wallet'] as const).every((k) => String(row[k] ?? '') === String(before[k] ?? ''));

const asDate = ([y, m, d]: [number, number, number]) => new Date(y, m - 1, d);
const monthOf = (date: string) => date.slice(0, 7);
const wallets = () => lists('transfer').wallets;

function rows(loc: Loc) {
  return readRows(loc).map((r, i) => ({ row: loc.firstRow + i, r }));
}

/** Rule 6: sort the data rows by date, ID inside the range and as tie-break. Only B:H, the spill in J:M stays put. */
function sortLoans(loc: Loc) {
  const last = rows(loc).filter((x) => x.r[1] !== '').pop()?.row;
  if (last) loc.sheet.getRange(loc.firstRow, loc.col, last - loc.firstRow + 1, WIDTH).sort([
    { column: loc.col + 1, ascending: true },
    { column: loc.col, ascending: true },
  ]);
}

/** Rules 3, 6, 7: first empty row by Date, next number from the counter. Caller holds the lock. */
function writeLoan(v: Valid, props: GoogleAppsScript.Properties.Properties) {
  const loc = locate('loan');
  const all = rows(loc);
  const lastData = all.filter((x) => x.r[1] !== '').pop()?.row ?? loc.firstRow - 1;
  if (loc.sheet.getMaxRows() - lastData < 50) loc.sheet.insertRowsAfter(loc.sheet.getMaxRows(), 200);
  const target = all.find((x) => x.r[1] === '')?.row ?? lastData + 1;
  const key = `next:${COUNTERS.loan}`;
  const id = nextId(props.getProperty(key), all.map((x) => x.r[0]));
  props.setProperty(key, String(id + 1));
  loc.sheet.getRange(target, loc.col, 1, WIDTH).setValues([[id, asDate(v.ymd), v.borrower, v.description, v.type, v.amount, v.wallet]]);
  loc.sheet.getRange(target, loc.col).setNumberFormat('0');
  const lastDate = all.filter((x) => x.r[1] instanceof Date).pop()?.r[1] as Date | undefined;
  if (target < lastData || (lastDate && asDate(v.ymd).getTime() < lastDate.getTime())) sortLoans(loc);
  return id;
}

/** The sheet's own per-borrower figures (spill J11:M, settled hidden) and K3. */
function borrowerFigures() {
  const spill = untilBlank(readRows(locate('loanBorrowers'))).map(([name, lent, repaid, owed]) => ({
    name: String(name),
    lent: lent as number,
    repaid: repaid as number,
    owed: owed as number,
  }));
  return { stillOwed: cell('loansStillOwed').getValue() as number, spill };
}

/** loans.get: numbers any row still missing an ID (rule 8 backup). Settled borrowers carry owed 0 and no figures. */
export function loansGet(params: Record<string, unknown>) {
  const all = cached('loans', () => {
    const loc = locate('loan');
    if (readRows(loc).some((r) => r[1] !== '' && r[0] === '')) {
      withLock(() => numberBlanks('loan'));
      bustCache();
    }
    const entries = readRows(loc)
      .filter((r) => r[1] instanceof Date)
      .map((r) => {
        const { id, ...l } = toLoan(r, ymd(r[1])!);
        return { ref: loanRef(id), ...l };
      })
      .reverse(); // newest first
    const { stillOwed, spill } = borrowerFigures();
    const owing = new Set(spill.map((b) => b.name));
    const settled = [...new Set(entries.map((e) => e.borrower))].filter((n) => n && !owing.has(n)).sort();
    return { stillOwed, borrowers: spill, settled, entries };
  });
  const { settled, ...rest } = all;
  return {
    ...rest,
    borrowers: params['includeSettled'] ? [...rest.borrowers, ...settled.map((name) => ({ name, lent: null, repaid: null, owed: 0, settled: true }))] : rest.borrowers,
  };
}

function checkClientId(clientId: unknown) {
  if (clientId !== undefined && (typeof clientId !== 'string' || !/^[\w-]{8,64}$/.test(clientId)))
    throw new AppError('VALIDATION', 'clientId must be a UUID', { clientId: 'format' });
}

/** loan.create: rule 9 idempotency by clientId. A new borrower is allowed on purpose. */
export function loanCreate(params: Record<string, unknown>, clientId: unknown) {
  const v = validateLoan(params, wallets());
  checkClientId(clientId);
  const props = PropertiesService.getScriptProperties();
  return withLock(() => {
    const seen = clientId ? props.getProperty(`cid:${clientId}`) : null;
    if (seen) return { ref: loanRef(Number(seen.split(':')[1])), summary: summaryAfterWrite(monthOf(v.date)), duplicate: true };
    const id = writeLoan(v, props);
    if (clientId) props.setProperty(`cid:${clientId}`, `loan:${id}:${Date.now()}`);
    bustCache();
    return { ref: loanRef(id), summary: summaryAfterWrite(monthOf(v.date)) };
  });
}

function findLoan(params: Record<string, unknown>) {
  const ref = params['ref'] as LoanRef;
  if (!ref || ref.tab !== 'Loans' || ref.block !== 'loan') throw new AppError('VALIDATION', 'ref must point at Loans', { ref: 'block' });
  if (typeof ref.id !== 'number' || !Number.isInteger(ref.id)) throw new AppError('VALIDATION', 'ref.id must be a whole number', { ref: 'id' });
  const loc = locate('loan');
  const hit = rows(loc).find((x) => x.r[0] === ref.id);
  if (!hit) throw new AppError('NOT_FOUND', `No loan entry with ID ${ref.id}; it may have been deleted in the sheet`);
  const now = toLoan(hit.r, ymd(hit.r[1]) ?? '');
  if (!sameLoan(now, (params['before'] ?? {}) as Record<string, unknown>)) throw new AppError('CONFLICT', 'This entry changed in the sheet since you loaded it');
  return { ref, loc, row: hit.row, now };
}

export function loanUpdate(params: Record<string, unknown>) {
  const v = validateLoan((params['after'] ?? {}) as Record<string, unknown>, wallets());
  return withLock(() => {
    const { ref, loc, row, now } = findLoan(params);
    loc.sheet.getRange(row, loc.col + 1, 1, WIDTH - 1).setValues([[asDate(v.ymd), v.borrower, v.description, v.type, v.amount, v.wallet]]);
    if (v.date !== now.date) sortLoans(loc);
    bustCache();
    const moved = monthOf(v.date) !== monthOf(now.date);
    return { ref, summary: summaryAfterWrite(monthOf(v.date)), ...(moved ? { movedFrom: monthOf(now.date) } : {}) };
  });
}

/** Only B:H shift up: the per-borrower spill formula sits in J11, on the same sheet rows. */
export function loanDelete(params: Record<string, unknown>) {
  return withLock(() => {
    const { ref, loc, row, now } = findLoan(params);
    loc.sheet.getRange(row, loc.col, 1, WIDTH).deleteCells(SpreadsheetApp.Dimension.ROWS);
    bustCache();
    return { ref, summary: summaryAfterWrite(monthOf(now.date)) };
  });
}

/** loan.settle: one Adjust row for what the sheet says is still owed, with its sign. Settling twice finds nothing owed. */
export function loanSettle(params: Record<string, unknown>) {
  const borrower = typeof params['borrower'] === 'string' ? params['borrower'] : '';
  const description = params['description'] ?? 'Settled';
  return withLock(() => {
    SpreadsheetApp.flush();
    const owed = borrowerFigures().spill.find((b) => b.name === borrower)?.owed;
    if (typeof owed !== 'number' || Math.round(owed) === 0)
      throw new AppError('VALIDATION', `${borrower || 'This borrower'} owes nothing`, { borrower: 'settled' });
    const v = validateLoan({ date: params['date'], borrower, type: 'Adjust', amount: owed, description }, []);
    const id = writeLoan(v, PropertiesService.getScriptProperties());
    bustCache();
    return { ref: loanRef(id), amount: owed, summary: summaryAfterWrite(monthOf(v.date)) };
  });
}
