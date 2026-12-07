// Rupiah as the sheet shows it: whole rupiah, Indonesian grouping, "Rp 1.234.567". Never recomputed, only formatted.
const GROUPED = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** 1234567.4 → "Rp 1.234.567"; negatives take a true minus: "−Rp 5.000". null → "—". */
export function rp(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const r = Math.round(n);
  return `${r < 0 ? '−' : ''}Rp ${GROUPED.format(Math.abs(r))}`;
}

/** Digits only, grouped for an input field: "1234567" → "1.234.567". */
export function grouped(n: number): string {
  return GROUPED.format(Math.abs(Math.round(n)));
}

/** What the person typed → whole rupiah ("1.234.567", "Rp 1234567") or null when there are no digits. */
export function parseRp(text: string): number | null {
  const digits = text.replace(/\D/g, '');
  return digits ? Number(digits) : null;
}

export function pct(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : `${Math.round(n * 100)}%`;
}

/** Local calendar date as YYYY-MM-DD (the phone is on WIB, like the sheet). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const thisMonth = () => today().slice(0, 7);

/** "2026-12" → "December 2026". */
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

/** "2026-12", ±1 → "2027-01". */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const asDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** "2026-12-06" → "Sun, 6 Dec". */
export function dayTitle(date: string): string {
  const t = asDate(date);
  return `${t.toLocaleDateString('en-GB', { weekday: 'short' })}, ${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

/** "2026-12-06" → "Sun, 6 Dec 2026". */
export function fullDate(date: string): string {
  return `${dayTitle(date)} ${date.slice(0, 4)}`;
}

/** YYYY-MM-DD shifted by whole days. */
export function addDays(date: string, by: number): string {
  const t = asDate(date);
  t.setDate(t.getDate() + by);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/** "Today", "Yesterday" or "Sun, 6 Dec". */
export function relDay(date: string, labels: { today: string; yesterday: string }): string {
  if (date === today()) return labels.today;
  if (date === addDays(today(), -1)) return labels.yesterday;
  return dayTitle(date);
}

/** A list amount without "Rp", signed by direction: "−20.000", "+5.430.000", or bare for a transfer. */
export function signed(n: number, sign: '+' | '−' | ''): string {
  return `${sign}${grouped(n)}`;
}

/** Time of day for "as of" stamps: "13:42". */
export function clock(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
}
