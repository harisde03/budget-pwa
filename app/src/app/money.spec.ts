import { addDays, dayTitle, fullDate, grouped, monthTitle, parseRp, pct, rp, shiftMonth } from './money';

describe('money', () => {
  it('shows rupiah the way the sheet does', () => {
    expect(rp(1234567)).toBe('Rp 1.234.567');
    expect(rp(1461080.54)).toBe('Rp 1.461.081');
    expect(rp(-5000)).toBe('−Rp 5.000');
    expect(rp(0)).toBe('Rp 0');
    expect(rp(null)).toBe('—');
    expect(grouped(2000000)).toBe('2.000.000');
  });

  it('reads what was typed', () => {
    expect(parseRp('1.234.567')).toBe(1234567);
    expect(parseRp('Rp 12000')).toBe(12000);
    expect(parseRp('')).toBeNull();
  });

  it('formats months, days and percentages', () => {
    expect(monthTitle('2026-12')).toBe('December 2026');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(dayTitle('2026-12-06')).toBe('Sun, 6 Dec');
    expect(fullDate('2026-12-06')).toBe('Sun, 6 Dec 2026');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(pct(0.385)).toBe('39%');
  });
});
