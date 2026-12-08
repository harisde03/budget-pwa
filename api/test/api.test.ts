import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { findRun, TABLES } from '../src/sheet';
import { expiredClientIds, nextId } from '../src/ids';
import { items, toMonth } from '../src/bootstrap';
import { parseMonth, parseYmd } from '../src/sheet';
import { feeEntry, sameEntry, validateEntry } from '../src/entries';
import { parseSummary } from '../src/summary';
import { runs } from '../src/budget';
import { sameLoan, validateLoan } from '../src/loans';

// copyMonth writes only item rows: consecutive runs, skipping the blank rows between groups.
assert.deepEqual(runs([7, 8, 9, 11, 12, 30]), [[7, 3], [11, 2], [30, 1]]);
assert.deepEqual(runs([]), []);

// Row 4 of Transactions on the test copy: three blocks, Expenses and Income share headers.
const tx = [[], [], [], ['', 'ID', 'Date', 'Amount', 'Description', 'Category', 'Transaction', '', 'ID', 'Date', 'Amount', 'Description', 'Category', 'Transaction', '', 'ID', 'Date', 'Amount', 'Description', 'From', 'To']];
assert.deepEqual(findRun(tx, TABLES.expense.headers), [4, 2]);
assert.deepEqual(findRun(tx, TABLES.income.headers, TABLES.income.nth), [4, 9]);
assert.deepEqual(findRun(tx, TABLES.transfer.headers), [4, 16]);
// Loans row 9 has "Borrower" twice; the per-borrower run starts at J.
const loans = [[], [], ['', '', 'Loans', '', '', '', '', '', '', 'Still owed', 1496000], [], [], [], [], [],
  ['', 'ID', 'Date', 'Borrower', 'Description', 'Type', 'Amount', 'Wallet', '', 'Borrower', 'Lent', 'Repaid', 'Still owed']];
assert.deepEqual(findRun(loans, TABLES.loan.headers), [9, 2]);
assert.deepEqual(findRun(loans, TABLES.loanBorrowers.headers), [9, 10]);
assert.deepEqual(findRun(loans, ['Still owed']), [3, 10]); // label for K3, first in row order
assert.deepEqual(findRun([['', ' Month: ']], ['Month:']), [1, 2]); // trimmed
assert.equal(findRun(tx, ['Nope']), null);

// Rule 3: counter never goes down, catches up with typed IDs.
assert.equal(nextId(null, [1, 2, '', 5]), 6);
assert.equal(nextId('10', [1, 2]), 10);
assert.equal(nextId('3', [7, 'x']), 8);
assert.equal(nextId(null, []), 1);

// Rule 9: clientIds expire after 30 days; other properties and unreadable values stay.
{
  const now = Date.UTC(2026, 11, 31);
  const day = 86_400_000;
  const props = { 'cid:old': `expense:5:${now - 31 * day}`, 'cid:fee': `transfer:9:${now - 40 * day}:7`, 'cid:new': `income:2:${now - day}`, 'cid:odd': 'x', 'next:expense': '6' };
  assert.deepEqual(expiredClientIds(props, now), ['cid:old', 'cid:fee']);
}

assert.equal(toMonth('Mar 2025'), '2025-03');
assert.equal(toMonth('dec 2027'), '2027-12');
assert.equal(toMonth('Category'), null);
assert.equal(toMonth(''), null);

assert.deepEqual(parseYmd('2026-12-06'), [2026, 12, 6]);
assert.equal(parseYmd('2026-02-30'), null);
assert.equal(parseYmd('06/12/26'), null);
assert.deepEqual(parseMonth('2026-12'), [2026, 12]);
assert.equal(parseMonth('2026-13'), null);

// Rule 10 and the sign rules.
const L = { wallets: ['Dompet', 'BSI', 'JAGO'], items: ['Makan', 'Selisih saldo'] };
const fieldsOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as { code: string; fields: Record<string, string> }).code === 'VALIDATION' ? Object.keys((e as { fields: object }).fields) : 'other';
  }
  return null;
};
const ok = validateEntry('expense', { date: '2026-12-06', amount: 12000, item: 'Makan', wallet: 'Dompet', description: ' Martabak ' }, L);
assert.deepEqual([ok.ymd, ok.amount, ok.description, ok.a, ok.b], [[2026, 12, 6], 12000, 'Martabak', 'Makan', 'Dompet']);
assert.equal(fieldsOf(() => validateEntry('expense', { date: '2026-12-06', amount: -5000, item: 'Makan', wallet: 'Dompet' }, L)), null); // negative expense allowed
assert.deepEqual(fieldsOf(() => validateEntry('expense', { date: '2026-12-06', amount: -5000, item: 'Selisih saldo', wallet: 'Dompet' }, L)), ['amount']);
assert.deepEqual(fieldsOf(() => validateEntry('income', { date: 'x', amount: 0, item: 'Nope', wallet: 'Bank' }, L)), ['date', 'amount', 'item', 'wallet']);
assert.deepEqual(fieldsOf(() => validateEntry('transfer', { date: '2026-12-06', amount: 100, from: 'BSI', to: 'BSI' }, L)), ['to']);
assert.deepEqual(fieldsOf(() => validateEntry('transfer', { date: '2026-12-06', amount: -100, from: 'BSI', to: 'JAGO' }, L)), ['amount']);
assert.equal(fieldsOf(() => validateEntry('transfer', { date: '2026-12-06', amount: 100, from: 'BSI', to: 'JAGO' }, L)), null);

// Budget item rows carry the Emoji column first; a blank emoji is null, the section label row is skipped.
assert.deepEqual(items([['🍚', 'Makan', 'Needs'], ['', 'Hilang', 'Other'], ['', 'Income', ''], ['', '', '']]), [
  { name: 'Makan', category: 'Needs', emoji: '🍚' },
  { name: 'Hilang', category: 'Other', emoji: null },
]);

// transfer.create fee: none for 0 or missing, a Biaya Transfer expense from the From wallet otherwise.
const tr = { date: '2026-12-07', amount: 400000, from: 'BAS', to: 'Dompet', description: ' Duit untuk Banda ' };
assert.equal(feeEntry(tr), null);
assert.equal(feeEntry({ ...tr, fee: 0 }), null);
assert.deepEqual(feeEntry({ ...tr, fee: 2500 }), { date: '2026-12-07', amount: 2500, item: 'Biaya Transfer', wallet: 'BAS', description: 'Adm: Duit untuk Banda' });
assert.equal(feeEntry({ ...tr, description: '', fee: 6500 })!.description, 'Adm:');
assert.deepEqual(fieldsOf(() => feeEntry({ ...tr, fee: -2500 })), ['fee']);
assert.deepEqual(fieldsOf(() => feeEntry({ ...tr, fee: '2500' })), ['fee']);

// CONFLICT check compares what the app loaded with the row now.
const row = { date: '2026-12-06', amount: 12000, description: 'Martabak PP', item: 'Makan', wallet: 'Dompet' };
assert.equal(sameEntry('expense', row, { ...row }), true);
assert.equal(sameEntry('expense', row, { ...row, amount: 13000 }), false);

// Loans: Lent/Repaid positive with a wallet; Adjust either sign, never zero, no wallet; new borrowers allowed.
const W = ['Dompet', 'BSI'];
const lent = { date: '2026-12-07', borrower: ' Rafi ', type: 'Lent', amount: 150000, wallet: 'Dompet', description: 'Servis' };
assert.deepEqual([validateLoan(lent, W).borrower, validateLoan(lent, W).wallet], ['Rafi', 'Dompet']);
assert.deepEqual(fieldsOf(() => validateLoan({ ...lent, type: 'Repaid', amount: -1 }, W)), ['amount']);
assert.deepEqual(fieldsOf(() => validateLoan({ ...lent, wallet: 'Bank' }, W)), ['wallet']);
assert.deepEqual(fieldsOf(() => validateLoan({ ...lent, type: 'Adjust', amount: -292000 }, W)), ['wallet']);
assert.equal(fieldsOf(() => validateLoan({ ...lent, type: 'Adjust', amount: -292000, wallet: '' }, W)), null);
assert.equal(fieldsOf(() => validateLoan({ date: '2026-12-07', borrower: 'MM', type: 'Adjust', amount: 200000 }, [])), null); // settle's row
assert.deepEqual(fieldsOf(() => validateLoan({ date: 'x', borrower: '', type: 'Gift', amount: 0 }, W)), ['date', 'borrower', 'type', 'amount', 'wallet']);
const loanRow = { date: '2026-12-04', borrower: 'MM', description: 'MM Pinjem', type: 'Lent', amount: 200000, wallet: 'Dompet' };
assert.equal(sameLoan(loanRow, { ...loanRow }), true);
assert.equal(sameLoan({ ...loanRow, type: 'Adjust', wallet: '' }, { ...loanRow, type: 'Adjust', wallet: undefined }), true);
assert.equal(sameLoan(loanRow, { ...loanRow, amount: 1 }), false);

// Summary parsing, on the test copy's layout (A1:M60, values as getValues returns them).
const g: unknown[][] = Array.from({ length: 60 }, () => Array(13).fill(''));
const put = (r: number, c: string, v: unknown) => (g[r - 1][c.charCodeAt(0) - 65] = v);
put(2, 'J', 'Month: '); put(2, 'L', 'December'); put(3, 'J', 'Year: '); put(3, 'L', 2026);
put(8, 'G', 'Increase in total savings'); put(9, 'G', 672919); put(9, 'J', '#N/A');
put(10, 'C', 'START BALANCE '); put(10, 'D', 'EXPECTED'); put(10, 'E', ' END BALANCE'); put(10, 'G', 'Saved this month'); put(10, 'J', 'Gain in portfolio today');
put(11, 'C', 10074750); put(11, 'D', 17434750); put(11, 'E', 10747669);
put(14, 'B', 'Balance Distribution');
[['Dompet', 122000, 0.11], ['BSI', 239250, 0.22], ['RDN', 1000000, 0.1]].forEach(([n, b, s], i) => { put(15 + i, 'B', n); put(15 + i, 'C', b); put(15 + i, 'M', s); });
put(18, 'B', 'Direct'); put(18, 'C', 1109250); put(18, 'L', 3608750); put(18, 'M', 'Float');
put(19, 'B', 'Indirect'); put(19, 'C', 9638419); put(19, 'L', 10747669); put(19, 'M', 'Full');
put(20, 'B', 'Portfolio'); put(20, 'C', 11597419); put(20, 'L', 21345089); put(20, 'M', 'Asset');
put(21, 'B', 'Lent this month'); put(21, 'C', 396000); put(21, 'L', 0); put(21, 'M', 'Repaid');
put(23, 'B', 'Money Usage by Categories');
put(24, 'A', 0.24); put(24, 'B', 'Needs'); put(24, 'C', 2810000); put(24, 'L', 157000); put(24, 'M', 0.06);
put(25, 'B', 'Total'); put(25, 'C', 11500000); put(25, 'L', 4451081); put(25, 'M', 0.39); put(26, 'L', 7048919); put(26, 'M', 'Left');
put(27, 'B', 'Expenses'); put(27, 'H', 'Income');
put(28, 'D', 'Planned'); put(28, 'E', 'Actual'); put(28, 'F', 'Diff.'); put(28, 'J', 'Planned'); put(28, 'K', 'Actual'); put(28, 'L', 'Diff.');
put(29, 'D', 11500000); put(29, 'E', 4451081); put(29, 'F', 7048919); put(29, 'J', 18860000); put(29, 'K', 5430000); put(29, 'L', 13430000);
put(29, 'B', 'Budget'); put(29, 'C', 'Category'); put(29, 'H', 'Budget'); put(29, 'I', 'Category');
put(30, 'B', 'Makan'); put(30, 'C', 'Needs'); put(30, 'D', 500000); put(30, 'E', 88000); put(30, 'F', 412000);
put(30, 'H', 'Slip Kominsa'); put(30, 'I', 'Income'); put(30, 'J', 10430000); put(30, 'K', 5430000); put(30, 'L', 5000000);
put(31, 'B', 'Kos'); put(31, 'C', 'Needs'); put(31, 'D', 710000); put(31, 'E', 0); put(31, 'F', 710000);
const sum = parseSummary(g, '2026-12');
const g2 = g.map((r) => [...r]);
g2[9][6] = 'Spent this month'; g2[8][6] = -3968974; // November's sign-flipped label
assert.equal(parseSummary(g2, '2026-11').savedThisMonth, -3968974);
assert.deepEqual([sum.startBalance, sum.expected, sum.endBalance, sum.savedThisMonth, sum.portfolioGainToday], [10074750, 17434750, 10747669, 672919, null]);
assert.deepEqual(sum.wallets, [{ name: 'Dompet', balance: 122000, share: 0.11 }, { name: 'BSI', balance: 239250, share: 0.22 }, { name: 'RDN', balance: 1000000, share: 0.1 }]);
assert.deepEqual(sum.totals, { direct: 1109250, indirect: 9638419, portfolio: 11597419, lentThisMonth: 396000, repaidThisMonth: 0, float: 3608750, full: 10747669, asset: 21345089 });
assert.deepEqual(sum.categories, [{ name: 'Needs', planned: 2810000, actual: 157000, pctUsed: 0.06 }]);
assert.deepEqual(sum.expenseItems.map((i) => [i.name, i.planned, i.actual]), [['Makan', 500000, 88000], ['Kos', 710000, 0]]);
assert.deepEqual(sum.categoryTotal, { planned: 11500000, actual: 4451081, left: 7048919, pctUsed: 0.39 });
assert.deepEqual(sum.expenseTotal, { planned: 11500000, actual: 4451081, diff: 7048919 });
assert.deepEqual(sum.incomeTotal, { planned: 18860000, actual: 5430000, diff: 13430000 });
assert.deepEqual(sum.incomeItems, [{ name: 'Slip Kominsa', category: 'Income', planned: 10430000, actual: 5430000, diff: 5000000 }]);

// Built bundle: entry points are top-level functions, and a bad token touches nothing.
const ctx: Record<string, any> = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => (k === 'API_TOKEN' ? 'secret' : null) }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
  SpreadsheetApp: new Proxy({}, { get: () => { throw new Error('sheet touched'); } }),
  console,
};
vm.runInNewContext(readFileSync('dist/Code.js', 'utf8'), ctx);
for (const fn of ['doPost', 'onEdit', 'setupIds']) assert.equal(typeof ctx[fn], 'function', fn);
const post = (body: string) => ctx.doPost({ postData: { contents: body } });
assert.equal(post('{"action":"bootstrap"}').error.code, 'UNAUTHORIZED');
assert.equal(post('{"token":"wrong","action":"bootstrap"}').error.code, 'UNAUTHORIZED');
assert.equal(post('not json').error.code, 'VALIDATION');
assert.equal(post('{"token":"secret","action":"toString"}').error.code, 'VALIDATION');

console.log('api tests passed');
