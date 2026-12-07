import { AppError, cached, Loc, locate, parseMonth, readRows, untilBlank, withLock } from './sheet';
import { readSummary } from './summary';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A Budget month header ("Mar 2025" text, or a real date) → "2025-03"; anything else → null. */
export function toMonth(v: unknown): string | null {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM');
  const m = /^([A-Za-z]{3})\w*\s+(\d{4})$/.exec(String(v).trim());
  const i = m ? MONTHS.indexOf(m[1][0].toUpperCase() + m[1].slice(1, 3).toLowerCase()) : -1;
  return i < 0 ? null : `${m![2]}-${String(i + 1).padStart(2, '0')}`;
}

const unique = (vals: unknown[]) => [...new Set(vals.filter((v) => v !== '').map(String))];

/** Budget item rows [emoji, name, category]: name and category both set (skips blanks and the "Income" section label). */
export const items = (rows: unknown[][]) =>
  rows
    .filter(([, name, cat]) => name !== '' && cat !== '')
    .map(([emoji, name, category]) => ({ name: String(name), category: String(category), emoji: String(emoji).trim() || null }));

export const walletList = () =>
  untilBlank(readRows(locate('wallets'))).map(([name, group, color, opening, broker]) => ({
    name: String(name),
    group: String(group),
    color: String(color),
    opening: Number(opening) || 0,
    broker: broker === true || String(broker).toUpperCase() === 'TRUE',
  }));

export function budgetItems(kind: 'expense' | 'income') {
  // The Emoji column sits just left of Item (header "😀"), so read one column wider to the left.
  const withEmoji = (l: Loc): Loc => ({ ...l, col: l.col - 1, width: l.width + 1 });
  const exp = withEmoji(locate('budgetExpense'));
  const inc = withEmoji(locate('budgetIncome'));
  return kind === 'expense' ? items(readRows(exp).slice(0, inc.headerRow - exp.firstRow)) : items(readRows(inc));
}

/** summary.get: cached 60 s, read under the lock because it moves the picker. */
export function summaryGet(params: Record<string, unknown>) {
  const month = params['month'];
  if (!parseMonth(month)) throw new AppError('VALIDATION', 'month must be YYYY-MM', { month: 'format' });
  return cached(`summary:${month}`, () => withLock(() => readSummary(month as string)));
}

const thisMonth = () => Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');

export function bootstrap(params: Record<string, unknown> = {}) {
  const exp = locate('budgetExpense');
  const lastCol = exp.sheet.getLastColumn();
  const months = exp.sheet
    .getRange(exp.headerRow, exp.col + 2, 1, lastCol - exp.col - 1)
    .getValues()[0]
    .map(toMonth)
    .filter((m): m is string => m !== null);

  return {
    wallets: walletList(),
    expenseItems: budgetItems('expense'),
    incomeItems: budgetItems('income'),
    borrowers: unique(readRows(locate('loan')).map((r) => r[2])),
    tickers: unique(readRows(locate('stockTrade')).map((r) => r[3])),
    funds: untilBlank(readRows(locate('funds'))).map((r) => String(r[0])),
    bibitPortfolios: unique(readRows(locate('fundTrade')).map((r) => r[4])),
    months: [months[0], months[months.length - 1]],
    summary: summaryGet({ month: params['month'] ?? thisMonth() }),
  };
}
