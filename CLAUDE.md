# budget-pwa

A phone-first PWA for recording money into Haris's Google Sheets finance workbook. The workbook remains the single source of truth and does all the maths. The app only writes raw rows and reads values the sheet computes.

**The spec is `docs/PLAN.md`. Read it before any change.** It defines the Workbook map, the API (reads and writes), the Sheet rules (numbered 1–20), the sign rules and the build order (milestones 1–10). If code and plan disagree, the plan wins. Ask before deviating from it.

## Layout

```
api/   Google Apps Script (TypeScript, bundled with esbuild, pushed with clasp)
app/   Angular PWA (created in milestone 2, not before)
docs/  PLAN.md
.github/workflows/  GitHub Pages deploy for app/ (milestone 2)
```

## Workbooks

| Target | Spreadsheet ID | Use |
| --- | --- | --- |
| **Test copy** | `15vIF43Az99FeiRjWll_Gpkl7LNT6m_x-aV0owc12bnE` | All development, milestones 1–4 and every later release first |
| Real workbook | `1tv1xzguSMqihWrHyy4xCuuEWpIR9INaOdQod9pArrs0` | **Do not touch** until milestone 5, and only when Haris says so |

Each workbook has its own bound Apps Script project. Their script IDs are in `api/.clasp.test.json` and `api/.clasp.prod.json`. The prod file doesn't exist until milestone 5.

## Apps Script build

- Runtime V8, time zone `Asia/Jakarta` (set in `api/appsscript.json`).
- Apps Script has no modules. Bundle `api/src` into a single `api/dist/Code.js` with esbuild. `doPost`, `onEdit`, `setupIds` (step 0) and any trigger handlers **must end up as top-level global functions**. A plain IIFE bundle hides them, so use `esbuild-gas-plugin` or assign them to `globalThis` and check the output.
- clasp 3 does not compile TypeScript. Push `api/dist` (`rootDir` in the clasp config), not `api/src`.
- Web app deployment: execute as the owner (`USER_DEPLOYING`), access `ANYONE_ANONYMOUS`. The token lives in Script Properties (`API_TOKEN`) and is never committed.
- npm scripts in `api/`: `build`, `push:test` (build + `clasp push` using the test config), later `push:prod`.

## What needs Haris

These steps run under his Google account, so ask him and wait:
- `clasp login`, the first web app deployment, and authorising scopes.
- Setting `API_TOKEN` in Script Properties.
- Running `setupIds` (step 0) from the Apps Script editor.
- Anything touching the real workbook.

Once he gives you the test web app URL and token (keep them in an untracked `api/.env.local`), you can exercise the API yourself with `curl -L -H 'Content-Type: text/plain' -d '{"token":…,"action":…}' <url>`. The `-L` matters because Apps Script answers with a redirect.

## Working rules

- One milestone at a time. At the end of each, list its "Check" items from the plan and how you verified each, then stop for Haris to confirm.
- Never write formula (*auto*) columns. Never use `appendRow` on Transactions. Never delete whole sheet rows on Transactions. Sheet rules 4–5 explain why.
- Find rows by ID (rule 2). Counters never go down (rule 3). Lock every write (rule 1).
- Keep UI strings in one place from the start (see "Later → Indonesian" in the plan). Show rupiah as `Rp 1.234.567`.
- Never commit secrets: tokens, `.env*`, `.clasprc.json`. Script IDs and spreadsheet IDs are fine to commit.
- Commit per milestone with a clear message.