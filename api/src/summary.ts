// Rule 16: Summary follows its month picker (L2 month name, L3 year). Caller holds the script lock.
import { AppError, cell, findRun, parseMonth } from './sheet';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const num = (v: unknown) => (typeof v === 'number' ? v : null); // rule 18: "#N/A" / "Loading…" → null

/** Pure: pull every Summary figure out of the tab's values, locating each block by its label. */
export function parseSummary(g: unknown[][], month: string) {
  const at = (label: string, nth = 0) => {
    const hit = findRun(g, [label], nth);
    if (!hit) throw new AppError('INTERNAL', `Summary label "${label}" not found`);
    return [hit[0] - 1, hit[1] - 1] as const; // 0-based
  };
  const below = (label: string) => {
    const [r, c] = at(label);
    return num(g[r + 1][c]);
  };
  // Some labels flip with the figure's sign ("Saved" / "Spent this month"); a figure that cannot be found is null.
  const aboveAny = (...labels: string[]) => {
    for (const l of labels) {
      const hit = findRun(g, [l]);
      if (hit) return num(g[hit[0] - 2][hit[1] - 1]);
    }
    return null;
  };
  // Right-hand column of each Balance Distribution row: value in L, label/share in M.
  const [, shareCol] = at('Float');
  const valCol = shareCol - 1;
  const [distRow, nameCol] = at('Balance Distribution');
  const rowOf = (label: string) => at(label)[0];

  const wallets = [];
  for (let r = distRow + 1; g[r] && g[r][nameCol] !== '' && String(g[r][nameCol]).trim() !== 'Direct'; r++)
    wallets.push({ name: String(g[r][nameCol]), balance: num(g[r][nameCol + 1]), share: num(g[r][shareCol]) });

  const [catRow] = at('Money Usage by Categories');
  const categories = [];
  for (let r = catRow + 1; g[r] && g[r][nameCol] !== '' && String(g[r][nameCol]).trim() !== 'Total'; r++)
    categories.push({ name: String(g[r][nameCol]), planned: num(g[r][nameCol + 1]), actual: num(g[r][valCol]), pctUsed: num(g[r][shareCol]) });

  // The categories' Total row, and the "Left" figure under its actual.
  const [totalRow] = at('Total');
  const [leftRow] = at('Left');

  // Expenses and Income item tables: header "Planned · Actual · Diff.", a totals row, then the planned items only.
  const table = (nth: number) => {
    const hit = findRun(g, ['Planned', 'Actual', 'Diff.'], nth);
    if (!hit) throw new AppError('INTERNAL', 'Summary item tables not found');
    const [hr, pc] = hit; // 1-based header row/col of "Planned"; the totals row is 0-based hr, items follow
    const items = [];
    for (let r = hr + 1; g[r] && g[r][pc - 3] !== ''; r++)
      items.push({ name: String(g[r][pc - 3]), category: String(g[r][pc - 2]), planned: num(g[r][pc - 1]), actual: num(g[r][pc]), diff: num(g[r][pc + 1]) });
    return { items, total: { planned: num(g[hr][pc - 1]), actual: num(g[hr][pc]), diff: num(g[hr][pc + 1]) } };
  };
  const exp = table(0);
  const inc = table(1);

  return {
    month,
    startBalance: below('START BALANCE'),
    expected: below('EXPECTED'),
    endBalance: below('END BALANCE'),
    savedThisMonth: aboveAny('Saved this month', 'Spent this month'),
    portfolioGainToday: aboveAny('Gain in portfolio today', 'Loss in portfolio today'),
    wallets,
    totals: {
      direct: num(g[rowOf('Direct')][nameCol + 1]),
      indirect: num(g[rowOf('Indirect')][nameCol + 1]),
      portfolio: num(g[rowOf('Portfolio')][nameCol + 1]),
      lentThisMonth: num(g[rowOf('Lent this month')][nameCol + 1]),
      repaidThisMonth: num(g[rowOf('Repaid')][valCol]),
      float: num(g[rowOf('Float')][valCol]),
      full: num(g[rowOf('Full')][valCol]),
      asset: num(g[rowOf('Asset')][valCol]),
    },
    categories,
    categoryTotal: { planned: num(g[totalRow][nameCol + 1]), actual: num(g[totalRow][valCol]), left: num(g[leftRow][valCol]), pctUsed: num(g[totalRow][shareCol]) },
    expenseItems: exp.items,
    incomeItems: inc.items,
    expenseTotal: exp.total,
    incomeTotal: inc.total,
  };
}

export type Summary = ReturnType<typeof parseSummary>;

/** After a write the row is already in the sheet: a failed Summary read must not turn that into an error. */
export function summaryAfterWrite(month: string): Summary | null {
  try {
    return readSummary(month);
  } catch (e) {
    console.error(e);
    return null;
  }
}

/** Point the picker at `month`, recalculate, read. Leaves the picker on that month (plan, rule 16). */
export function readSummary(month: string): Summary {
  const ym = parseMonth(month);
  if (!ym) throw new AppError('VALIDATION', 'month must be YYYY-MM', { month: 'format' });
  const monthCell = cell('summaryMonth');
  const yearCell = cell('summaryYear');
  // Setting the picker forces a recalculation; skip it when it already shows this month.
  if (monthCell.getValue() !== MONTH_NAMES[ym[1] - 1] || Number(yearCell.getValue()) !== ym[0]) {
    monthCell.setValue(MONTH_NAMES[ym[1] - 1]);
    yearCell.setValue(ym[0]);
  }
  SpreadsheetApp.flush();
  const sheet = monthCell.getSheet();
  return parseSummary(sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues(), month);
}
