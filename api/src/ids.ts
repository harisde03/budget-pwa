// Rules 2, 3 and 8: numeric IDs per table, counters in Script Properties, numbering hand-typed rows.
import { locate, withLock, TABLES, TableName } from './sheet';

/** Tables with an ID column (first column, Date right after it) → Script Properties counter suffix. */
export const COUNTERS = {
  expense: 'expense',
  income: 'income',
  transfer: 'transfer',
  loan: 'loan',
  stockTrade: 'stock',
  fundTrade: 'fund',
} satisfies Partial<Record<TableName, string>>;
export type IdTable = keyof typeof COUNTERS;

/** Pure rule 3: the counter is the larger of its stored value and the column max + 1. Never goes down. */
export function nextId(stored: string | null, ids: unknown[]): number {
  const max = ids.reduce<number>((m, v) => (typeof v === 'number' && v > m ? v : m), 0);
  return Math.max(Number(stored) || 0, max + 1);
}

/**
 * Sync the table's counter and number rows that have a date but no ID, limited to sheet rows [from, to].
 * Caller must hold the script lock. Returns how many rows were numbered.
 */
export function numberBlanks(table: IdTable, from = 1, to = Infinity): number {
  const loc = locate(table);
  const last = loc.sheet.getLastRow();
  if (last < loc.firstRow) return 0;
  const rows = loc.sheet.getRange(loc.firstRow, loc.col, last - loc.firstRow + 1, 2).getValues(); // [ID, Date]
  const props = PropertiesService.getScriptProperties();
  const key = `next:${COUNTERS[table]}`;
  let next = nextId(props.getProperty(key), rows.map((r) => r[0]));
  let numbered = 0;
  rows.forEach(([id, date], i) => {
    const row = loc.firstRow + i;
    if (row < from || row > to || id !== '' || date === '') return;
    // Spare rows can carry date formatting; without '0' an ID like 2183 shows as 22/12/05.
    loc.sheet.getRange(row, loc.col).setNumberFormat('0').setValue(next++);
    numbered++;
  });
  props.setProperty(key, String(next));
  return numbered;
}

/** Step 0, run once from the Apps Script editor. Safe to run again. */
export function setupIds() {
  const report = withLock(() =>
    (Object.keys(COUNTERS) as IdTable[]).map((t) => {
      const numbered = numberBlanks(t);
      return `${t}: numbered ${numbered}, next:${COUNTERS[t]} = ${PropertiesService.getScriptProperties().getProperty(`next:${COUNTERS[t]}`)}`;
    }),
  );
  // Rule 9: forget clientIds after 30 days. Installing needs the trigger scope, so it lives here, in a step Haris runs.
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'cleanClientIds')) {
    ScriptApp.newTrigger('cleanClientIds').timeBased().everyDays(1).atHour(3).create();
    report.push('daily cleanClientIds trigger installed');
  }
  console.log(report.join('\n'));
  return report;
}

const CID_MAX_AGE_MS = 30 * 86_400_000;

/** Pure rule 9: the cid: keys whose value (`block:id:savedAt[:feeId]`) is older than 30 days. */
export function expiredClientIds(props: Record<string, string>, now: number): string[] {
  return Object.keys(props).filter((k) => k.startsWith('cid:') && now - Number(props[k].split(':')[2]) > CID_MAX_AGE_MS);
}

/** Daily trigger. No lock: a 30-day-old clientId is never in flight. */
export function cleanClientIds() {
  const props = PropertiesService.getScriptProperties();
  const old = expiredClientIds(props.getProperties(), Date.now());
  old.forEach((k) => props.deleteProperty(k));
  console.log(`removed ${old.length} clientIds`);
}

/** Simple trigger (no install needed): numbers hand-typed rows in the edited range. */
export function onEdit(e: GoogleAppsScript.Events.SheetsOnEdit) {
  const r = e.range;
  const name = r.getSheet().getName();
  const tables = (Object.keys(COUNTERS) as IdTable[]).filter((t) => TABLES[t].sheet === name);
  if (!tables.length) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // the list actions' numbering is the backup
  try {
    for (const t of tables) {
      const loc = locate(t);
      if (r.getLastColumn() < loc.col || r.getColumn() > loc.col + loc.width - 1) continue;
      numberBlanks(t, r.getRow(), r.getLastRow());
    }
  } finally {
    lock.releaseLock();
  }
}
