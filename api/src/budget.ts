// Budget tab: one planned amount per item and month (milestone 6). Rules 1, 11, 20.
import { toMonth } from './bootstrap';
import { AppError, bustCache, locate, parseMonth, readRows, withLock } from './sheet';
import { summaryAfterWrite } from './summary';

type Kind = 'expense' | 'income';

/** Pure: sheet rows → runs of consecutive rows [first, count], so a copy never touches the blank rows between items. */
export function runs(rows: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === r) last[1]++;
    else out.push([r, 1]);
  }
  return out;
}

/** The Budget tab's item rows per block and a month → column lookup (header row of the Expenses block). */
function layout() {
  const exp = locate('budgetExpense');
  const inc = locate('budgetIncome');
  const sheet = exp.sheet;
  const headers = sheet.getRange(exp.headerRow, 1, 1, sheet.getLastColumn()).getValues()[0];
  const col = (month: string, field: string) => {
    const i = headers.findIndex((h) => toMonth(h) === month);
    if (i < 0) throw new AppError('VALIDATION', `${month} has no column on the Budget tab`, { [field]: 'range' });
    return i + 1;
  };
  // An item row has both Item and Category, as in bootstrap's item lists.
  const rowsOf = (loc: typeof exp, rows: unknown[][]) =>
    rows.flatMap(([name, cat], i) => (name !== '' && cat !== '' ? [{ row: loc.firstRow + i, name: String(name) }] : []));
  return {
    sheet,
    col,
    expense: rowsOf(exp, readRows(exp).slice(0, inc.headerRow - exp.firstRow)),
    income: rowsOf(inc, readRows(inc)),
  };
}

function month(v: unknown, field: string) {
  if (!parseMonth(v)) throw new AppError('VALIDATION', `${field} must be YYYY-MM`, { [field]: 'format' });
  return v as string;
}

/** budget.setPlanned: one Budget cell. 0 clears it, which is how the sheet marks "not planned". */
export function setPlanned(p: Record<string, unknown>) {
  const kind = p['kind'];
  if (kind !== 'expense' && kind !== 'income') throw new AppError('VALIDATION', 'kind must be expense or income', { kind: 'enum' });
  const m = month(p['month'], 'month');
  const amount = p['amount'];
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw new AppError('VALIDATION', 'Enter a planned amount of 0 or more', { amount: 'range' });
  return withLock(() => {
    const l = layout();
    const hit = l[kind as Kind].find((r) => r.name === p['item']);
    if (!hit) throw new AppError('VALIDATION', `Pick an ${kind} item from the Budget tab`, { item: 'unknown' });
    const cell = l.sheet.getRange(hit.row, l.col(m, 'month'));
    if (amount) cell.setValue(amount);
    else cell.clearContent();
    bustCache();
    return { summary: summaryAfterWrite(m) };
  });
}

/** budget.copyMonth: every item's planned amount in `from` replaces the one in `to`, blanks included. */
export function copyMonth(p: Record<string, unknown>) {
  const from = month(p['from'], 'from');
  const to = month(p['to'], 'to');
  if (from === to) throw new AppError('VALIDATION', 'Pick two different months', { to: 'same' });
  return withLock(() => {
    const l = layout();
    const [src, dst] = [l.col(from, 'from'), l.col(to, 'to')];
    let copied = 0;
    for (const kind of ['expense', 'income'] as Kind[]) {
      for (const [first, n] of runs(l[kind].map((r) => r.row))) {
        const vals = l.sheet.getRange(first, src, n, 1).getValues();
        copied += vals.filter(([v]) => v !== '' && v !== 0).length;
        l.sheet.getRange(first, dst, n, 1).setValues(vals);
      }
    }
    bustCache();
    return { copied, summary: summaryAfterWrite(to) };
  });
}
