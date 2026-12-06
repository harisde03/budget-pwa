import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { findRun, TABLES } from '../src/sheet';
import { nextId } from '../src/ids';
import { toMonth } from '../src/bootstrap';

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

assert.equal(toMonth('Mar 2025'), '2025-03');
assert.equal(toMonth('dec 2027'), '2027-12');
assert.equal(toMonth('Category'), null);
assert.equal(toMonth(''), null);

// Built bundle: entry points are top-level functions, and a bad token touches nothing.
const ctx: Record<string, any> = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => (k === 'API_TOKEN' ? 'secret' : null) }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
  SpreadsheetApp: new Proxy({}, { get: () => { throw new Error('sheet touched'); } }),
  console,
};
vm.runInNewContext(readFileSync('dist/Code.js', 'utf8'), ctx);
for (const g of ['doPost', 'onEdit', 'setupIds']) assert.equal(typeof ctx[g], 'function', g);
const post = (body: string) => ctx.doPost({ postData: { contents: body } });
assert.equal(post('{"action":"bootstrap"}').error.code, 'UNAUTHORIZED');
assert.equal(post('{"token":"wrong","action":"bootstrap"}').error.code, 'UNAUTHORIZED');
assert.equal(post('not json').error.code, 'VALIDATION');
assert.equal(post('{"token":"secret","action":"toString"}').error.code, 'VALIDATION');

console.log('api tests passed');
