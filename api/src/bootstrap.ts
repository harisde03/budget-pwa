import { locate, readRows, untilBlank } from './sheet';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A Budget month header ("Mar 2025" text, or a real date) → "2025-03"; anything else → null. */
export function toMonth(v: unknown): string | null {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM');
  const m = /^([A-Za-z]{3})\w*\s+(\d{4})$/.exec(String(v).trim());
  const i = m ? MONTHS.indexOf(m[1][0].toUpperCase() + m[1].slice(1, 3).toLowerCase()) : -1;
  return i < 0 ? null : `${m![2]}-${String(i + 1).padStart(2, '0')}`;
}

const unique = (vals: unknown[]) => [...new Set(vals.filter((v) => v !== '').map(String))];

/** Budget item rows: name and category both set (skips blanks and the "Income" section label). */
const items = (rows: unknown[][]) =>
  rows.filter(([name, cat]) => name !== '' && cat !== '').map(([name, category]) => ({ name: String(name), category: String(category) }));

export function bootstrap() {
  const exp = locate('budgetExpense');
  const inc = locate('budgetIncome');
  const lastCol = exp.sheet.getLastColumn();
  const months = exp.sheet
    .getRange(exp.headerRow, exp.col + 2, 1, lastCol - exp.col - 1)
    .getValues()[0]
    .map(toMonth)
    .filter((m): m is string => m !== null);

  return {
    wallets: untilBlank(readRows(locate('wallets'))).map(([name, group, color, opening, broker]) => ({
      name: String(name),
      group: String(group),
      color: String(color),
      opening: Number(opening) || 0,
      broker: broker === true || String(broker).toUpperCase() === 'TRUE',
    })),
    expenseItems: items(readRows(exp).slice(0, inc.headerRow - exp.firstRow)),
    incomeItems: items(readRows(inc)),
    borrowers: unique(readRows(locate('loan')).map((r) => r[2])),
    tickers: unique(readRows(locate('stockTrade')).map((r) => r[3])),
    funds: untilBlank(readRows(locate('funds'))).map((r) => String(r[0])),
    bibitPortfolios: unique(readRows(locate('fundTrade')).map((r) => r[4])),
    months: [months[0], months[months.length - 1]],
    summary: null, // shortcut: summary.get lands in milestone 3 (Home); bootstrap will include it then
  };
}
