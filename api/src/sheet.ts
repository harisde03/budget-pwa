// Shared plumbing: errors, the script lock, and finding every Workbook-map range by its header text.

type Sheet = GoogleAppsScript.Spreadsheet.Sheet;

export type ErrorCode = 'UNAUTHORIZED' | 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'BUSY' | 'INTERNAL';

export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

/** Rule 1: every write runs under the script lock; a timeout becomes BUSY. */
export function withLock<T>(fn: () => T, waitMs = 10000): T {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs)) throw new AppError('BUSY', 'Another write is in progress, try again');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Each table is found by its header texts as one contiguous run in a row.
 * `nth` picks among identical runs, left to right then top to bottom (Expenses and Income share headers).
 * `skip` jumps the summary row some tables have between header and data.
 */
type TableSpec = { sheet: string; headers: string[]; nth?: number; skip?: number };

const TX = ['ID', 'Date', 'Amount', 'Description', 'Category', 'Transaction'];
const TRADE_TAIL = ['Cost (avg)', 'Realized P/L'];

export const TABLES = {
  wallets: { sheet: '[MASTER]', headers: ['Wallet', 'Group', 'Color', 'Opening', 'Broker account'] },
  categoryTargets: { sheet: '[MASTER]', headers: ['Category', 'Percentage', 'Expectation', 'Custom Value', 'Cust. Percentage', 'Diff.'] },
  funds: { sheet: '[MASTER]', headers: ['Fund', 'Bibit URL', 'Nav'] },
  expense: { sheet: 'Transactions', headers: TX },
  income: { sheet: 'Transactions', headers: TX, nth: 1 },
  transfer: { sheet: 'Transactions', headers: ['ID', 'Date', 'Amount', 'Description', 'From', 'To'] },
  budgetExpense: { sheet: 'Budget', headers: ['Item', 'Category'] },
  budgetIncome: { sheet: 'Budget', headers: ['Item', 'Category'], nth: 1 },
  loan: { sheet: 'Loans', headers: ['ID', 'Date', 'Borrower', 'Description', 'Type', 'Amount', 'Wallet'], skip: 1 },
  loanBorrowers: { sheet: 'Loans', headers: ['Borrower', 'Lent', 'Repaid', 'Still owed'], skip: 1 },
  stockTrade: { sheet: 'Stock Trades', headers: ['ID', 'Date', 'Type', 'Ticker', 'Lot', 'Price', 'Amount', 'Fee', ...TRADE_TAIL], skip: 1 },
  fundTrade: { sheet: 'Fund Trades', headers: ['ID', 'Date', 'Type', 'Fund', 'Portfolio', 'Units', 'NAV', 'Amount', ...TRADE_TAIL], skip: 1 },
  warrantPrices: { sheet: 'Portfolio', headers: ['Ticker', 'Price'] },
  history: {
    sheet: 'History',
    headers: ['Month', 'Start', 'Income', 'Planned', 'Spent', 'Spent vs Planned', 'Needs', 'Wants', 'Savings', 'Emergency', 'Other',
      'Spending mix', 'Lent', 'Repaid', 'Owed to you', 'Invested', 'Invested total', 'End', 'Saved', 'Save rate', 'Portfolio value', 'Net worth'],
    skip: 1,
  },
} satisfies Record<string, TableSpec>;

/** Single cells found by the label next to them: `dCol` columns to the right of the label. */
export const CELLS = {
  asOf: { sheet: '[MASTER]', label: 'As of', dCol: 1 },
  summaryMonth: { sheet: 'Summary', label: 'Month:', dCol: 2 },
  summaryYear: { sheet: 'Summary', label: 'Year:', dCol: 2 },
  loansStillOwed: { sheet: 'Loans', label: 'Still owed', dCol: 1 },
  portfolioValueToday: { sheet: 'History', label: 'Portfolio value today', dCol: 3 },
};

export type TableName = keyof typeof TABLES;
export type Loc = { sheet: Sheet; headerRow: number; col: number; width: number; firstRow: number };

/** Pure: 1-based [row, col] of the nth run of `headers` (trimmed, exact) in the grid, or null. */
export function findRun(grid: unknown[][], headers: string[], nth = 0): [number, number] | null {
  let seen = 0;
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c + headers.length <= grid[r].length; c++)
      if (headers.every((h, i) => String(grid[r][c + i]).trim() === h) && seen++ === nth) return [r + 1, c + 1];
  return null;
}

// Every header in the map sits in the top 80 rows; one read per sheet per request.
const SCAN_ROWS = 80;
const grids: Record<string, { sheet: Sheet; grid: unknown[][] }> = {};

function scan(name: string) {
  if (!grids[name]) {
    const sheet = SpreadsheetApp.getActive().getSheetByName(name);
    if (!sheet) throw new AppError('INTERNAL', `Sheet "${name}" not found`);
    const grid = sheet.getRange(1, 1, Math.min(SCAN_ROWS, sheet.getMaxRows()), sheet.getMaxColumns()).getValues();
    grids[name] = { sheet, grid };
  }
  return grids[name];
}

export function locate(name: TableName): Loc {
  const t: TableSpec = TABLES[name];
  const { sheet, grid } = scan(t.sheet);
  const hit = findRun(grid, t.headers, t.nth);
  if (!hit) throw new AppError('INTERNAL', `Headers "${t.headers.join(' · ')}" not found on ${t.sheet}`);
  return { sheet, headerRow: hit[0], col: hit[1], width: t.headers.length, firstRow: hit[0] + 1 + (t.skip ?? 0) };
}

export function cell(name: keyof typeof CELLS) {
  const c = CELLS[name];
  const { sheet, grid } = scan(c.sheet);
  const hit = findRun(grid, [c.label]);
  if (!hit) throw new AppError('INTERNAL', `Label "${c.label}" not found on ${c.sheet}`);
  return sheet.getRange(hit[0], hit[1] + c.dCol);
}

/** All rows from the table's first data row to the sheet's last used row. */
export function readRows(loc: Loc): unknown[][] {
  const n = loc.sheet.getLastRow() - loc.firstRow + 1;
  return n > 0 ? loc.sheet.getRange(loc.firstRow, loc.col, n, loc.width).getValues() : [];
}

/** Rule 19: lists and spills end at the first empty name cell. */
export function untilBlank(rows: unknown[][]): unknown[][] {
  const end = rows.findIndex((r) => r[0] === '');
  return end < 0 ? rows : rows.slice(0, end);
}

/** Rule 17: sheet dates travel as YYYY-MM-DD in the script's time zone (Asia/Jakarta, same as the sheet). */
export function ymd(v: unknown): string | null {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : null;
}

/** Pure: "YYYY-MM-DD" → [y, m, d] when it names a real calendar date, else null. */
export function parseYmd(s: unknown): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? [y, mo, d] : null;
}

/** Pure: "YYYY-MM" → [y, m], else null. */
export function parseMonth(s: unknown): [number, number] | null {
  const m = /^(\d{4})-(\d{2})$/.exec(String(s));
  return m && +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
}

/** Rule 20: reads are cached 60 s, keyed by a generation that every write bumps. */
export function cached<T>(key: string, fn: () => T): T {
  const gen = PropertiesService.getScriptProperties().getProperty('cacheGen') ?? '0';
  const cache = CacheService.getScriptCache();
  const k = `${gen}:${key}`;
  const hit = cache.get(k);
  if (hit) return JSON.parse(hit);
  const v = fn();
  try {
    cache.put(k, JSON.stringify(v), 60);
  } catch {
    // over the 100 KB value limit: serve uncached
  }
  return v;
}

export function bustCache() {
  PropertiesService.getScriptProperties().setProperty('cacheGen', String(Date.now()));
}
