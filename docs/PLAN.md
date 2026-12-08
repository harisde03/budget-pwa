# Money Tracker App: Build Plan

Dec 6, 2026 · @Haris Daffa

## Overview

Build a phone-first web app that does everything the finance workbook does, so a transaction takes seconds to record instead of scrolling to the bottom of a sheet. The workbook stays the single source of truth and keeps doing all the maths; the app only writes rows and reads computed results.

**Workbook:** [Google Sheet](https://docs.google.com/spreadsheets/d/1tv1xzguSMqihWrHyy4xCuuEWpIR9INaOdQod9pArrs0/) (ID `1tv1xzguSMqihWrHyy4xCuuEWpIR9INaOdQod9pArrs0`). The empty sheet and the Angular attempt from 1 Dec 2026 are dropped; this is a fresh start.

| Decision | Choice |
| --- | --- |
| Scope of the first release | Release 1 = milestones 1–5: record expenses, income and transfers, see balances and the month, work offline. Budget, Loans, Investments, History and Settings follow as separate releases; until then, setup changes are made directly in the sheet |
| Data store | The existing workbook. No database |
| Backend | Google Apps Script bound to the workbook, published as a web app (JSON API). Code kept in the repo and pushed with clasp |
| Frontend | Angular single-page app, installable as a PWA |
| Hosting | GitHub Pages (public repo is fine; no secrets in the code) |
| Language | English labels; keep strings in one place so Indonesian can be added later |
| Offline | Entries recorded offline are queued on the phone and synced when the app regains a connection or opens |
| Users | One person (the owner) |

**Out of scope:** multiple users, bank syncing, a separate database, a native app.

## Architecture

The sheet is the engine: the API never recomputes balances, budgets or P/L. It writes raw rows into the input tabs and reads the values the sheet's own formulas produce.

&#91;embedded content: architecture · app, API, workbook\]

The phone talks only to the Apps Script API; the API writes to the input tabs and reads results back from the computed tabs.

**Principles**

- **Write raw, read computed.** Inputs go to Transactions, Loans, Stock Trades, Fund Trades, Budget and \[MASTER\]. Results are read from Summary, History, Loans (summary columns) and Portfolio.
- **No money logic in the app.** If a figure is wrong, it is fixed in the sheet, and the app shows the fix automatically.
- **Dropdown values come from the sheet.** Wallets from \[MASTER\], expense and income items from Budget, borrowers from Loans, tickers and funds from the trade tabs.
- **One bootstrap call** returns everything the Home screen needs (wallets, items, current month summary), so the app opens with one round trip.

**Security**

- The script is **bound to the workbook**. The Apps Script web app runs as the owner and must be published with access "Anyone" so a page on GitHub Pages can call it.
- Every request carries a long random token. The server keeps it in Script Properties; the phone keeps it in local storage.
- The app's setup screen asks for the **API URL and the token**, and stores both on the phone. Neither is hard-coded, so the public repo contains neither. Requests without the right token get `UNAUTHORIZED` and touch nothing.
- Settings has a "change API URL and token" step, used when the token is rotated or the app moves from the test copy to the real workbook.
- **Shared origin risk:** GitHub Pages project sites all share the origin `<user>.github.io`, so any other Pages site the owner publishes there can read this app's local storage, token included. Either serve the app from a custom domain, or accept the risk and never publish untrusted code to the same account's Pages. Decide before release 1.

**Transport**

- Apps Script web apps answer `GET` and `POST` only. Use `POST` for everything with a JSON body `{ token, action, params }`, sent as `Content-Type: text/plain` to avoid a CORS preflight, which Apps Script cannot answer.
- Responses are JSON: `{ ok: true, data }` or `{ ok: false, error: { code, message } }`.
- Expect **3 to 6 seconds per write**: each write takes the lock, writes, sorts its block, flushes, sets the Summary month picker and reads the summary back. Reads are faster, about 1 to 3 seconds. The app saves optimistically: the entry appears at once, marked "syncing", and confirms or rolls back when the reply arrives.
- `summary.get` changes the Summary month picker (L2, L3). If the owner has the sheet open at the same time, the month shown there will change.

**Offline queue**

- New entries made without a connection go into a queue in IndexedDB, each with a client-generated UUID (`clientId`).
- The queue syncs in order when the app regains a connection or opens (the Background Sync API is not supported in Safari, so it is not used). The server remembers every `clientId` it has applied, so a retried request never creates a duplicate row. Queued entries show "pending" until the server returns their numeric ID.
- Edits and deletes require a connection (they check the row's current values, see Sheet rules). Views show the last cached data with an "as of" time when offline.

## Workbook map

These are all the ranges the API reads or writes. "W" = the app writes typed values there; "R" = the app only reads values the sheet computes. Columns marked *auto* hold formulas and must never be written. Ranges are as of 6 Dec 2026; the API should locate headers by their text at start-up rather than hard-code row numbers where it can.

| Tab | Area | Range | Columns | App |
| --- | --- | --- | --- | --- |
| \[MASTER\] | Wallets | B5:F (header row 4) | Wallet · Group (Direct / Indirect) · Color (hex) · Opening (Rp) · Broker account (TRUE/FALSE) | W |
| \[MASTER\] | As-of date | F2 | Date the opening balances refer to (28/02/25) | W |
| \[MASTER\] | Category targets | H5:M (header row 4) | Category · Percentage · Expectation *auto* · Custom Value · Cust. Percentage *auto* · Diff. *auto*. Rows: Needs, Wants, Savings, Emergency, Other, Sum | W (Percentage, Custom Value) |
| \[MASTER\] | Mutual funds | O5:Q (header row 4) | Fund · Bibit URL · Nav (stored as text, read with VALUE) | W |
| Transactions | Expenses | B5:G (header row 4) | ID · Date · Amount · Description · Category (an expense item) · Transaction (wallet) | W (ID: API or onEdit only) |
| Transactions | Income | I5:N | ID · Date · Amount · Description · Category (an income item) · Transaction (wallet) | W (ID: API or onEdit only) |
| Transactions | Transfers | P5:U | ID · Date · Amount · Description · From (wallet) · To (wallet) | W (ID: API or onEdit only) |
| Budget | Expense items | B7:AL60 (header row 6) | Emoji (header "😀") · Item · Category · one column per month, E = Mar 2025 … AL = Dec 2027 (planned Rp). The Emoji column was inserted before Item on 7 Dec 2026 (test copy); a blank emoji shows a plain dot | W (emoji: Settings release; R in Release 1) |
| Budget | Income items | B64:AL87 (header row 63) | Emoji · Item · Category · one column per month, same layout | W |
| Loans | Entries | B11:H (header row 9, summary row 10) | ID · Date · Borrower · Description · Type (Lent / Repaid / Adjust) · Amount · Wallet (blank for Adjust) | W (ID: API or onEdit only) |
| Loans | Per borrower | J11:M *auto* (spill) | Borrower · Lent · Repaid · Still owed; settled borrowers are hidden. Total still owed in K3 | R |
| Stock Trades | Trades | B8:K (header row 6, summary row 7) | ID · Date · Type (BUY/SELL) · Ticker · Lot · Price · Amount (Rp actually paid or received) · Fee *auto* · Cost (avg) *auto* · Realized P/L *auto* | W (B:H) |
| Fund Trades | Trades | B8:K (header row 6, summary row 7) | ID · Date · Type · Fund · Portfolio (Bibit goal) · Units (blank on SELL = sell all) · NAV *auto* · Amount · Cost (avg) *auto* · Realized *auto* | W (B:G, I) |
| Portfolio | Warrant prices | M14:N | Ticker · Price, for tickers GOOGLEFINANCE cannot price | W |
| Portfolio | Views | B5:K48 *auto* | Overview rows 6–10 · Stocks 14–29 · Funds 33–41 · Bibit portfolios 45–48 | R |
| Summary | Month picker | L2 (month name) · L3 (year) | Drives every figure on the tab | W (then R) |
| Summary | Views | B2:L60 *auto* | Balances, wallet distribution, category usage, expense and income items | R |
| History | Monthly rows | B11:X (header row 9, totals row 10) | Month · Start · Income · Planned · Spent · Needs…Other · Lent · Repaid · Owed to you · Invested · End · Saved · Save rate · Portfolio value · Net worth | R, except V |
| History | Portfolio value | V11:V | Written by the monthly trigger on the 1st (previous month's row); the app can override it | W |
| History | Portfolio value today | M3 *auto* | Source of the monthly portfolio value | R |

**ID columns.** Each input table starts with a visible **ID** column holding a whole number (1, 2, 3 …), counted separately per table: Expenses, Income and Transfers each have their own sequence. All existing rows were numbered on 6 Dec 2026 in date order (Expenses 1–2182, Income 1–96, Transfers 1–497, Loans 1–266, Stock Trades 1–39, Fund Trades 1–35). IDs are stored values, not formulas, so a row keeps its number when the table is sorted. New rows get the next number automatically, from the API or from the sheet's own edit trigger (Sheet rules).

Date cells hold real dates (serial numbers), shown as dd/mm/yy. Amounts are plain numbers in rupiah. Special expense and income item names the app must treat as normal items but surface clearly: **Selisih saldo** (balance correction) and the income item **Stocks** (dividends, wallet RDN).

## Screens

Eight screens behind a bottom tab bar: Home, Activity, a centre "+" that opens Add, Budget, More. Portfolio, History, Loans and Settings sit under More. Every list screen has a month and year picker that defaults to the current month.

**Release 1 design (7 Dec 2026, finished 8 Dec).** Every screen, with its forms and states, has an artboard on the "Release 1 — calm" page of the [design canvas](https://claude.ai/artifact/McSzCvEZqBW5AYMcZxJArS), one labelled row per screen (for example "Loans · Adjust"); Home, Add and Activity are also described in the [Release 1 build spec](https://claude.ai/artifact/AD2qjkvXyutAtd5vZ2icP6). The canvas decides the look, this plan decides the data. The visual system is in `DESIGN.md`.

| Screen | Shows (reads) | Actions (writes) |
| --- | --- | --- |
| **Home** | Month and year picker on the band; end balance, start balance and saved this month on the band; wallets grouped Direct and Indirect with group totals; "More figures" (expected, portfolio value, lent this month, Float, Full, Asset) folded by default; the last four entries; a sync card when anything is not synced; empty states for a new month and a fresh setup | Tap a wallet → Activity filtered to that wallet |
| **Add** | Tabs: Expense · Income · Transfer, and only these three: loans and trades are added from their own screens (decided 7 Dec 2026, see the Loan, Stock and Fund forms below). Expense and income open on a grid of items, grouped by category, each tile with its emoji and the sheet's planned and actual for the month; items with nothing planned this month sit in a last group, "Not budgeted". Transfer shows From and To cards with balances, a swap button, balances after the transfer, and the last three transfers to repeat. Wallet, date, description and amount sit in a fixed bottom panel | Save, and "save and add another". Works offline (queued). Also opens in edit mode from Activity, filled in with the entry |
| **Activity** (was Transactions) | Expenses, income and transfers for the chosen month in one list, newest first, grouped by day with daily in and out; wallet icon on each row; month total in and out; search on description and item; filters by type, wallet and category (a whole category or one item) | Tap a row → details → edit (opens Add in edit mode) or delete (confirm, then a 4-second Undo before the call is sent). Edit and delete need a connection |
| **Budget** | Spent this month against the plan (Summary's category Total and Left); category usage (Needs, Wants, Savings, Emergency, Other: planned, actual, % used); expense items and income items planned this month, each with planned, actual and a progress line; then every other item under "Not planned this month", with its actual when Summary has one (an expense with spending shows "over plan · nothing planned"); a "No plan yet" state for a month with no planned amount. All figures come from `summary.get` | Edit an item's planned amount for this month (0 clears it), or copy last month's plan to this month: at once from the empty state, after a confirm when the month already has a plan, because the copy replaces it. Needs a connection; not queued |
| **Portfolio** | Overview (value today, P/L on what was put in, a Stocks · Funds · RDN cash mix bar); stocks sorted by P/L with lot, average price, value and P/L, and under them, quietly, the 2-day change in price and P/L; funds grouped by Bibit portfolio with units, value and P/L; trade history. A price Google Finance has not loaded yet shows "Price unavailable" on its row, a Retry line above the list, and value today leaves that stock out and says so | Add a trade (a sheet on Portfolio, not an Add tab). Tap a trade in the history → its details (amount, fee and realized P/L from the sheet) → Edit or Delete (confirm, then a 4-second Undo). After a stock SELL is saved, its details open at once with the realized P/L the sheet worked out. Tap a warrant (manual price) → update its price |
| **History** | A year picker (from 2025, the workbook's first year). Three charts: In vs spent (income and spent bars per month, planned as a line across the spent bar, spent bars over plan in rust), Mix (a 100% bar per month split into Needs, Wants, Savings, Emergency and Other; tap a month to list its amounts and shares) and Net worth. The monthly table, newest first | Tap a month → its figures → override its portfolio value (normally written automatically on the 1st of the next month) |
| **Loans** | Per borrower: lent, repaid, still owed (settled hidden, with a "show settled" toggle); a borrower who paid back more than they borrowed shows a negative amount, "Overpaid · you owe Rp … back"; total still owed; an "All settled" state when nobody owes anything; a Loan entries list (all entries, newest first, grouped by month, with search and Borrower, Type and Wallet filters, like Activity); tapping a borrower opens that list filtered to them, with their lent, repaid and still owed on top | Add Lent / Repaid / Adjust (a sheet on Loans, not an Add tab). From a borrower's filtered list: Record repayment (Return Rp … when overpaid) and Settle, after a confirm (writes an Adjust row for the remaining amount, negative when overpaid). Tap an entry → details → Edit or Delete (confirm, then a 4-second Undo) |
| **Settings** | Wallets; expense items and income items with emoji and category; category targets with the expected amount; mutual funds with NAV and when it was last updated; warrant prices; opening balances as-of date; Appearance (Light / Dark / System, saved on the phone only); API URL and token; language (English only for now) | Wallets: edit name, group, colour and broker flag. Items: an add/edit sheet with emoji, name and category (a picker), noting that renaming updates every entry that uses it; reorder by dragging (Selisih saldo always stays last). Category targets: a percentage of planned income or a custom value, showing the expected amount and the difference from this month's plan (over target in rust). Funds: add/edit name, Bibit URL and NAV (typed). Warrant prices: add, edit and remove a ticker and its price. As-of date: a date picker. Removing a wallet or item still in use is refused, "Used by 214 entries", with Rename and Merge into… (rule 13) |

**Entry forms** (Expense, Income and Transfer live in Add; Loan opens from Loans and Stock and Fund from Portfolio, each as a bottom sheet over the screen it changes). Every form ends the way Add does: the date (Today, Yesterday or a picked date) and description, then the amount box with the maroon check button beside it, then one line that explains the amount or its effect. Wallet and borrower are fields that open a list, like Add's wallet field, not rows of chips. Budget's planned-amount sheet uses the same amount box. Settings sheets keep a full-width Save.

- **Expense / Income:** item (grid), wallet, date (Today, Yesterday or a picked date), description (optional), amount.
- **Transfer:** from wallet, to wallet (must differ; picking the other side's wallet swaps them), date, description, amount. Optional fee (No fee, 2.500, 6.500 or typed): saved as its own expense row, item **Biaya Transfer** (category Other), from the From wallet, same date, description "Adm: <transfer description>". This is for the known, automatic fee a transfer costs. Unexpected bank admin is not a transfer fee: the owner records it as an ordinary expense under **Hilang**.
- **Loan:** type (Lent · Repaid · Adjust), borrower, wallet ("Paid from" for Lent, "Received into" for Repaid, hidden for Adjust), date, description, amount. The borrower list can be searched; a name that matches nobody offers "Add “Rafi” as a new borrower", and the field then shows a New tag. Adjust explains itself in one line, "Adjust lowers what they owe, e.g. written off; a negative Adjust raises it.", and a "−" button beside the amount makes it negative. The line under the amount shows what the borrower will owe after saving.
- **Stock:** BUY/SELL, ticker, lot, price, date, amount (pre-filled as lot × price × 100, editable for fees). BUY says "Amount paid"; SELL says "Amount received", shows how many lots you hold at what average, and notes that the sheet works out the fee and realized P/L when you save.
- **Fund:** BUY/SELL, fund (a list of the funds in \[MASTER\], with NAV; new funds are added in Settings), Bibit portfolio (chips of the existing portfolios), units, date, amount. On SELL it shows the units held in that portfolio, and a "Sell all units" switch leaves units blank.

**Look and feel:** phone-first, one column, large tap targets, the calm system in `DESIGN.md`. Rupiah is shown as Rp 1.234.567 (Indonesian format) everywhere, in inputs and in lists. Wallets show their icon; wallet colours come from \[MASTER\]. Item emoji come from the Budget tab's Emoji column. Negative and positive P/L use red and green as the sheet does.

## API

One endpoint, the Apps Script web app URL. Every call is a `POST` with a JSON body; `action` picks the handler. Dates travel as `YYYY-MM-DD`, amounts as numbers of rupiah, months as `YYYY-MM`.

```json
{ "token": "…", "action": "expense.create", "clientId": "uuid-v4", "params": { … } }
```

```json
{ "ok": true, "data": { … } }
{ "ok": false, "error": { "code": "CONFLICT", "message": "Row changed since you loaded it" } }
```

Error codes: `UNAUTHORIZED`, `VALIDATION` (with a `fields` map), `NOT_FOUND`, `CONFLICT`, `BUSY` (lock timeout, retry), `INTERNAL`.

**Reads**

| Action | Params | Returns |
| --- | --- | --- |
| `bootstrap` | `month?` | `{ wallets, expenseItems, incomeItems, borrowers, tickers, funds, bibitPortfolios, months: [first, last], summary }`; each item carries `emoji` (or `null`) from the Budget Emoji column, the column left of Item |
| `summary.get` | `month` | `{ month, startBalance, expected, endBalance, savedThisMonth, portfolioGainToday, wallets: [{ name, balance, share }], totals: { direct, indirect, portfolio, lentThisMonth, repaidThisMonth, float, full, asset }, categories: [{ name, planned, actual, pctUsed }], categoryTotal: { planned, actual, left, pctUsed }, expenseItems: [{ name, category, planned, actual, diff }], incomeItems: […], expenseTotal: { planned, actual, diff }, incomeTotal: {…} }`. The item lists hold the items planned for the month plus any unplanned item with an actual (planned 0), as Summary shows them |
| `transactions.list` | `month`, `wallet?`, `item?` | `{ items: [{ ref, kind: "expense" \| "income" \| "transfer", date, amount, description, item?, wallet?, from?, to? }] }` |
| `history.get` | — | `{ rows: [{ month, start, income, planned, spent, needs, wants, savings, emergency, other, lent, repaid, owed, invested, investedTotal, end, saved, saveRate, portfolioValue, netWorth }], totals }` |
| `loans.get` | `includeSettled?` | `{ stillOwed, borrowers: [{ name, lent, repaid, owed }], entries: [{ ref, date, borrower, description, type, amount, wallet }] }`, entries newest first. `repaid` is the spill's column, Repaid plus Adjust. With `includeSettled`, borrowers hidden by the spill follow as `{ name, lent: null, repaid: null, owed: 0, settled: true }` |
| `portfolio.get` | — | `{ overview, stocks: [{ ticker, lot, avgPrice, cost, price, value, pl, pct, prev2dPrice, pl2d }], funds: [{ fund, units, avgNav, cost, nav, value, pl, pct }], bibitPortfolios: [{ name, cost, value, pl, pct }], warrantPrices }` |
| `trades.list` | `kind: "stock" \| "fund"` | `{ items: [{ ref, date, type, …columns, realized }] }` |
| `settings.get` | — | `{ asOf, wallets, categoryTargets, expenseItems, incomeItems, funds, warrantPrices }` |

**Writes**

| Action | Params |
| --- | --- |
| `expense.create` / `income.create` | `date, amount, item, wallet, description?` |
| `transfer.create` | `date, amount, from, to, description?, fee?` (a fee above 0 also writes an expense row: item Biaya Transfer, wallet `from`, same date, description "Adm: <description>", in the same lock; returns both refs) |
| `loan.create` | `date, borrower, type, amount, wallet?, description?` |
| `loan.settle` | `borrower, date, description?` (writes an Adjust row for the amount still owed, read from the spill under the lock; refused with `VALIDATION` when nothing is owed, so a repeat cannot write twice) |
| `stockTrade.create` | `date, type, ticker, lot, price, amount` |
| `fundTrade.create` | `date, type, fund, portfolio, units?, amount` |
| `<entity>.update` | `ref, before, after` (entity = expense, income, transfer, loan, stockTrade, fundTrade) |
| `<entity>.delete` | `ref, before` |
| `budget.setPlanned` | `item, kind: "expense" \| "income", month, amount` (amount ≥ 0; 0 clears the cell, the sheet's "not planned"; returns the summary) |
| `budget.copyMonth` | `from, to` (copies every item's planned amount, blanks included, so `to` ends up exactly like `from`; writes item rows only, never the blank rows between groups; returns `copied`, the number of items with an amount, and the summary of `to`) |
| `history.setPortfolioValue` | `month, amount` |
| `wallet.create` / `.update` / `.delete` | `name, group, color, opening, broker` (`update` takes `oldName`) |
| `item.create` / `.update` / `.delete` | `kind, name, category, emoji` (`update` takes `oldName`; `create` inserts the row just above Selisih saldo, rule 14) |
| `item.move` | `kind, name, before` (reorders Budget rows, rule 15; Selisih saldo cannot move) |
| `wallet.merge` / `item.merge` | `from, into` (`item.merge` also takes `kind`; rule 13; returns what moved) |
| `categoryTarget.update` | `category, percentage?, customValue?` |
| `fund.create` / `.update` / `.delete` | `name, bibitUrl, nav` |
| `warrantPrice.set` / `.delete` | `ticker, price?` |
| `settings.setAsOf` | `date` |

**`ref` and `before`:** `ref` is `{ tab, block, id }` with a numeric ID, for example `{ tab: "Transactions", block: "expense", id: 2183 }`. The API finds the row by searching for the number in that block's ID column, so sorting never breaks a reference. `before` is the row's values as the app last loaded them; the API compares it with the row now and refuses with `CONFLICT` if they differ.

**Rows without an ID.** Rows typed by hand normally get their number from the sheet's edit trigger. If one is still blank, `transactions.list`, `loans.get` and `trades.list` number it, under the lock, before returning, so every row the app shows can be edited or deleted.

**Creating rows.** Each create carries a `clientId` (UUID) made on the phone. The API looks it up first (Sheet rules, idempotency); if it was already applied, it returns that row and writes nothing. Otherwise it takes the next number for the table and returns it as the new row's `id`.

Every write returns `{ ref }` of the row it wrote, plus the fresh `summary` for that row's month, so the app can refresh Home without a second call.

## Sheet rules

The workbook was built for hand entry, so the API has to respect how it is laid out. Each rule below names what breaks if it is ignored.

**Writing rows**

1. **Lock every write.** Wrap each write in `LockService.getScriptLock()` with a 10-second wait; return `BUSY` if it times out. Two quick taps on Save must not land in the same row.
2. **Find rows by ID, never by row number.** Every input table starts with an ID column (Workbook map). An edit or delete searches that column for the number, then checks `before`.
3. **Next ID = a counter, not MAX + 1.** Keep one counter per table in Script Properties (`next:expense`, `next:income`, `next:transfer`, `next:loan`, `next:stock`, `next:fund`). Setting a counter: if it is missing, set it to the column's maximum + 1; if it exists, set it to the larger of its current value and the column's maximum + 1. A counter never goes down. Take the number and increment the counter under the script lock. A deleted number is never reused, so an old reference can never point at a different row.
4. **Transactions is three tables side by side.** Never use `appendRow`. Find the first empty row of the right block by scanning its Date column, write the block's six cells there (ID plus five values: B:G, I:N or P:U), then sort only those six columns, rows 5 to last, by date ascending, oldest at the top.
5. **Deleting a Transactions row** deletes only that block's six cells with cells shifting up (`deleteCells(SpreadsheetApp.Dimension.ROWS)`), never the whole sheet row, which would damage the other two blocks.
6. **Loans, Stock Trades and Fund Trades** are single tables: write to the first empty row from row 11 (Loans) or row 8 (trades), ID included, then sort the data rows by date with the ID column inside the sorted range. Deleting there may remove the whole sheet row, except on Loans: its per-borrower spill formula sits in J11, on the data rows, so a Loans delete removes only that row's B:H cells, shifting up (as rule 5). Never write the *auto* columns.
7. **Keep spare rows.** If a table is within 50 rows of the sheet's last row, add 200 rows (`insertRowsAfter`) before writing.
8. **Rows typed by hand get a number automatically.** The bound script has a simple `onEdit(e)` function (simple triggers need no installing). When an edit touches a table's data rows, it takes the same script lock as the API, then for every row in the edited range (`e.range`, which covers multi-row pastes, where `e.value` is empty) that has a date but an empty ID cell, it fills in the next number from the counter. If the lock is not free within a few seconds it does nothing; the backup below catches the row. As a backup, list actions number any row still without an ID, under the lock, before returning.
9. **Idempotency.** IDs are numbers, so the app's `clientId` (UUID) is remembered separately: after a create, store `cid:<clientId>` → `<table>:<id>` in Script Properties. Before a create, look it up; if found, return that row and write nothing. A daily trigger deletes entries older than 30 days.
10. **Validate before writing:** the item, wallet, borrower, fund or ticker must exist (or, for borrowers and tickers, be new on purpose); transfer `from` ≠ `to`; the date is a real date; amounts follow the sign rules below.
11. **Write numbers and dates as values**, never as strings, so the sheet's SUMIFS keep matching. Text cells such as fund NAV in \[MASTER\] Q stay text, because the sheet reads them with VALUE.

**Sign rules**

| Entry | Allowed amount | Meaning |
| --- | --- | --- |
| Expense | Not zero; negative allowed with a confirm prompt | A negative expense is money coming back against an item (the sheet has 4, e.g. Hilang corrections) |
| Income | Not zero; negative allowed with a confirm prompt | A negative income is income given back (the sheet has 2) |
| Selisih saldo, either side | Positive only | The side carries the direction: money missing = expense, money found = income. No negative Selisih saldo rows exist |
| Transfer | Positive only | Direction is From → To |
| Transfer fee | Positive only, optional | Written as a separate Biaya Transfer expense from the From wallet (unexpected bank admin stays a manual Hilang expense). Afterwards it is an ordinary expense: edited or deleted on its own |
| Loan Lent, Repaid | Positive only | Lent raises what is owed, Repaid lowers it |
| Loan Adjust | Not zero, either sign | Still owed = Lent − Repaid − Adjust. A positive Adjust lowers what is owed (written off or settled outside the app); a negative Adjust raises it. The sheet has both. No wallet |
| `loan.settle` | — | Writes one Adjust row equal to the borrower's current still-owed amount, with its sign (negative if they overpaid), dated today, no wallet. Still owed becomes 0 and the borrower is hidden |
| Stock and fund trades | Lot, units > 0 (units may be blank on a fund SELL); price ≥ 0; amount ≥ 0 | Amount 0 and price 0 = an expired warrant or right |

**Editing setup**

12. **Renaming a wallet, item, borrower or fund** must also rewrite every row that uses the old name (Transactions, Loans, Budget, trade tabs, \[MASTER\]), because the sheet matches by name. Use `TextFinder` with match-entire-cell inside the right columns only.
13. **Removing a wallet or item that is still used** is refused with `VALIDATION` and a `uses` count per table (for a wallet: expenses and income, transfers, loan entries). The app shows "Used by N entries" and offers Rename or Merge into…. A merge rewrites every row from one name to the other under the lock (as rule 12), adds the old wallet's opening balance to the target's (or, for an item, its planned amounts to the target's in every month), deletes transfers that would go from the target to itself, then removes the old wallet or item. The merge sheet lists all of this before the owner confirms; it cannot be undone from the app.
14. **Adding a budget item** inserts a sheet row inside its block (before the last item row of C7:C60 or C64:C87), copying the formats of the row above, then sets emoji, name, category and planned amounts. Appending below the block would leave it out of Summary and History.
15. **Item order** in Budget is the owner's chosen order (most recurring first, Selisih saldo last). Reordering in Settings moves rows with `moveRows`.

**Reading computed values**

16. **Summary follows its month picker.** `summary.get` writes the month name to L2 and the year to L3, calls `SpreadsheetApp.flush()`, then reads. It runs under the script lock so two reads for different months cannot interleave. It leaves the picker on the last month asked for, so the owner sees the month change if the sheet is open.
17. **Use `getValues()`, not `getDisplayValues()`**, and convert dates to `YYYY-MM-DD` in the script's time zone (set the Apps Script project to Asia/Jakarta, the same as the sheet).
18. **Live prices may be loading.** GOOGLEFINANCE cells can return `#N/A` or "Loading…". Retry the read up to three times, one second apart, then send `null` and let the app show "price unavailable".
19. **Spilled ranges** (Portfolio holdings, Loans per borrower, Bibit portfolios) have variable length: read until the first empty name cell.
20. **Cache reads for 60 seconds** in `CacheService`, keyed by action and params, and clear the cache on every write.

**Monthly portfolio value (time-driven trigger)**

- A trigger runs on the **1st of each month at 06:00 Asia/Jakarta**, before the market opens at 09:00.
- It checks that History has a row for the previous month, reads History M3 (Portfolio value today) with the same retries as rule 18, and writes it into that row's column V.
- If prices are still loading after the retries, it leaves V blank and emails the owner (`MailApp`) so they can record it by hand.
- Fund NAVs in \[MASTER\] are typed by hand, so the figure is only as current as the last NAV update.
- The app's "override a month's portfolio value" action (`history.setPortfolioValue`) stays, for corrections.

**Known quirks**

- Stock **Amount** is what was actually paid or received, fees included; the sheet derives Fee from it. A warrant or right that expires unused is recorded as a SELL at price 0, amount 0.
- Fund trades: units on a BUY come from Bibit; a SELL with blank units sells everything in that fund.
- **Selisih saldo** is a normal expense and income item used for balance corrections; the app should let the owner pick it but list it last.
- Dividends are income with item **Stocks** into wallet **RDN**. Money moved to or from RDN is a transfer, never an expense.

## Build order

Release 1 is milestones 1–5 and ends with the app running on the real workbook. Each later release is one area, built and tested on the copy, then pushed to the real workbook. Every milestone ends with its checks passing on a phone.

**Two script projects, one codebase.** A bound script cannot be moved to another file, so there are two Apps Script projects: one bound to a copy of the workbook (File → Make a copy) for testing, one bound to the real workbook. The code lives in the repo and `clasp` pushes the same code to both. Each project has its own web app URL and its own token in Script Properties.

**Release 1: record and view money**

1. **API skeleton** (on the copy).
   - Step 0: ID setup. The ID columns and numbers for existing rows are already in the workbook (done 6 Dec 2026). The script sets up the six counters as rule 3 says and numbers any row still blank. Safe to run twice, because a counter never goes down.
   - `doPost` router, token check, lock, error shape, `bootstrap`, and a header-locating helper for every range in the Workbook map.
   - Check: a call without the token gets `UNAUTHORIZED`; `bootstrap` returns 7 wallets and every Budget item; every Transactions, Loans and trade row has a number; typing a new expense by hand in the sheet fills in the next number by itself.
2. **App shell.** Angular project with routing, bottom tab bar, the "+" button, a setup screen for API URL and token, an API service, PWA manifest and service worker, deployed to GitHub Pages by a GitHub Action.
   - Check: installs to the home screen and opens offline to a cached shell.
3. **Record and view money.** Add (Expense, Income, Transfer), Home (`summary.get`), Transactions list with edit and delete.
   - Check: an expense added in the app appears in the right block in date order with the next number, Summary's end balance moves by the same amount, and deleting it restores both.
   - Check: time a write on a full-sized copy (about 2,200 expense rows). Target under 6 seconds.
3b. **Release 1 redesign.** Rebuild Home, Add and Activity to the "Release 1 — calm" canvas and `DESIGN.md`: item grid with emoji and Not budgeted group, transfer cards, Add in edit mode, Activity search and the three filters, delete with Undo, the new tab bar, and the empty states. API: return `emoji` from `bootstrap`, read from the Budget Emoji column (already filled in the test copy, 7 Dec 2026, along with the new item Biaya Transfer), and the optional `fee` on `transfer.create`.
   - Check: every screen matches its canvas artboard on a phone; Add's tiles match Summary's planned and actual for the month; the build spec's acceptance list passes except the offline items; a transfer with a fee writes one Transfers row and one Biaya Transfer expense.
4. **Offline queue.** IndexedDB queue that syncs when the app regains a connection or opens; idempotency through the clientId log (rule 9).
   - Check: three entries added in airplane mode sync once each when the connection returns; none is duplicated.
   - Check: the sync card on Home shows waiting, offline, syncing and failed as on the canvas; Edit and Delete are disabled offline.
   - Check: a delete still in flight when the app is reloaded or closed is not shown again afterwards (found in 3b: a reload mid-delete briefly showed the deleted row until the next list refresh).
5. **Switch to the real workbook.** Create a script project bound to the real workbook, `clasp push` the same code, run step 0 there, insert the Budget Emoji column before Item and copy its values from the test copy, add the expense item Biaya Transfer (💸, Other) after Hilang following rule 14, deploy it as a web app, set its token in Script Properties, and enter the new API URL and token in the app's settings.
   - Check: one test expense recorded and deleted through the app leaves Summary's figures unchanged.

**Later releases** (each on the copy first, then `clasp push` and redeploy the real project)

6. **Budget.** Budget screen, `budget.setPlanned`, `budget.copyMonth`. The screen reads `summary.get`, so there is no `budget.get` (decided 7 Dec 2026).
   - Check: changing a planned amount in the app matches the Budget cell and Summary's planned total.
7. **Loans.** Loans screen, the Loan entries list with its filters, the Lent / Repaid / Adjust form, edit and delete, settle.
   - Check: settling a borrower hides them and Loans K3 drops by their amount.
8. **Investments.** Stock and fund trade forms, Portfolio screen (with the 2-day change and the price-unavailable state), trade details with edit and delete, warrant prices.
   - Check: the app's holdings match Stockbit and Bibit as the sheet does today (cost, value and P/L to within Rp 1).
9. **History.** History screen with the year picker and the three charts, the monthly trigger, and the override action.
   - Check: running the trigger by hand writes last month's V; with prices forced to fail, V stays blank and an email arrives.
10. **Settings.** Wallets, items (emoji, category, drag to reorder), category targets, funds, warrant prices, as-of date, Appearance, with rename-everywhere, the in-use guard and merge.
    - Check: renaming a wallet keeps every balance on Summary unchanged.
    - Check: removing a wallet still in use is refused with its counts; merging it into another moves every row and leaves Summary's total balance unchanged.

**Done when** every action the owner takes in the sheet today can be done in the app, and the sheet's figures do not change as a result of using the app instead of the sheet. Until a release covers an area, its setup and entries are made directly in the sheet.

## Later

- **Indonesian.** Keep every label in one translation file from the start (Angular i18n or a small key–value service), so adding `id` is a translation job, not a refactor.
- **Voice and AI logging.** The same API can back an MCP server later, so a phone assistant can log "paid 30,000 for petrol from Dompet" as `expense.create`.
- **Automatic fund NAVs.** NAVs in \[MASTER\] are typed today; a daily Apps Script trigger could fetch them if a reliable source turns up. That would also make the monthly portfolio value current.
- **Changing an entry's type in one step.** Since 3b, Edit can turn an expense into income or a transfer, and so on. The app does it as two calls: `<new kind>.create`, then `<old kind>.delete`. If the delete is refused (`CONFLICT`, because the row changed in the sheet meanwhile), both rows stay and the app says so; the owner removes the duplicate by hand. The reverse order would risk losing the entry. The fix is one write action, `transaction.move` with `ref, before, kind, after` and a `clientId`: under one lock it checks `before`, writes the new row in the target block with that block's next number (rules 3, 4, 7), deletes the old cells (rule 5), records the clientId (rule 9) and returns the new `ref` and the summary. A `CONFLICT` then writes nothing.
- **Colour themes.** Today the accent is always maroon. The owner wants to pick other colours too. This is a per-device appearance choice, so it changes no sheet and needs no API.
  - **Where:** Settings, next to Light / Dark / System. Saved in `localStorage` (`budget.accent`, beside `budget.theme`) and applied before first paint the same way, so the app never flashes the old colour. The `theme-color` meta follows it.
  - **What changes:** only the accent family in `DESIGN.md`: `note`, `note-dark`, `press`, `press-hover`, `link`, `selected-soft`, each with its dark value. That covers the band, primary buttons, selected chips and tiles, links and the centre +.
  - **What stays the same in every theme:** paper, surfaces, ink and text greys; the status colours (positive green, negative rust, waiting amber), which must never be confused with the accent; the band's guilloché waves and rosette, always in cream ink (`note-print`) so the band and the app icon still read as the same banknote; wallet colours from \[MASTER\]; and the app icon and favicon, which are theme-neutral since 7 Dec 2026 (cream paper, ink rosette, muted gold ring), because an installed PWA's icon cannot follow an in-app setting.
  - **Proposed set** (names after the Rupiah notes, to keep the banknote idea): Merah (100.000, today's maroon, the default), Biru (50.000), Hijau (20.000), Ungu (10.000), Cokelat (5.000). Each is a deep, muted shade like today's maroon, not the bright note colour. Hijau must stay clearly apart from the positive green (lean blue-green and darker).
  - **How:** a `data-accent` attribute on `<html>` that swaps the accent variables in `styles.css`; one entry per theme in `DESIGN.md`; labels in the strings file.
  - **Check:** every theme, light and dark, passes contrast for text on the band and on primary buttons (4.5:1); the rosette and waves stay readable on each band colour; switching theme repaints the whole app without a reload; status colours and the icon do not change.
  - Mock the picker and the five bands on the design canvas before building. Fits with milestone 10 (Settings) or just after it.
- **Budget months past Dec 2027.** Budget has one column per month from E (Mar 2025) to AL (Dec 2027). New months must be inserted **inside E:AL** (for example before AL, then the months reordered), not after AL, or the existing formulas on Summary and History will not cover them. History needs one new row per added month. Build and test this as its own step before Dec 2027.
