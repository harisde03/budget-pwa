# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Angular single-page app, installable as a PWA, hosted on GitHub Pages. Backend is Google Apps Script bound to the workbook. Decided in `docs/PLAN.md`; the app is created in milestone 2.

## Users

One person, the owner (Haris). Records money as it happens: quick entries right after paying, on the go and one-handed, and catch-up sessions later from receipts or bank notifications. Both happen about equally.

## Product Purpose

A phone-first front end for the owner's Google Sheets finance workbook. A transaction should take seconds to record instead of scrolling to the bottom of a sheet. The workbook stays the single source of truth and does all the maths; the app writes raw rows and reads what the sheet computes.

Success: every action the owner takes in the sheet today can be done in the app, and the sheet's figures do not change because the app was used instead of the sheet.

## Positioning

Not a budgeting product. It is a fast input and viewing surface for one existing, personally built workbook, whose structure, item names and formulas it follows exactly.

## Operating Context

- Phone, often outdoors or in a shop, sometimes offline. Offline entries queue and sync later, shown as "pending" or "syncing".
- Writes take 3 to 6 seconds, so saves are optimistic: the entry appears at once, then confirms or rolls back.
- The owner may have the sheet open at the same time.
- Screens: Home, Add (Expense, Income, Transfer, Loan, Stock, Fund), Transactions, Budget, Portfolio, History, Loans, Settings. Bottom tab bar plus a "+" button on every screen.
- Release 1 covers Add (Expense, Income, Transfer), Home, Transactions and offline. Other areas follow as separate releases.

## Capabilities and Constraints

- The spec is `docs/PLAN.md`; it wins over anything here.
- No money logic in the app. Every figure comes from the sheet.
- Dropdown values come from the sheet: wallets, expense and income items, borrowers, tickers, funds.
- Rupiah always shown as `Rp 1.234.567`, in inputs and lists.
- Wallet colours come from the sheet's [MASTER] tab. Negative and positive P/L use red and green, as the sheet does.
- Special items: **Selisih saldo** (balance correction, listed last) and the income item **Stocks** (dividends into wallet RDN).
- Edits and deletes need a connection; views show cached data with an "as of" time when offline.
- Labels in English, kept in one strings file so Indonesian can be added later.
- Product name: undecided.

## Evidence on Hand

The workbook itself (about 2,200 expenses, 500 transfers, 7 wallets). No logo, brand assets or visual references exist yet.

## Product Principles

1. Speed of entry first: amount field first, numeric keypad, recent items and wallets offered first.
2. The sheet is the truth: show its numbers, never recompute or round them differently.
3. Always honest about sync state: pending, syncing, failed and "as of" are visible, never hidden.
4. One person, no ceremony: no accounts, onboarding or social features beyond the API URL and token setup.

## Accessibility & Inclusion

WCAG 2.2 AA baseline. Large tap targets, one column, phone-first.
