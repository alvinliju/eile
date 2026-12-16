// Civil dates are YYYY-MM-DD strings. Only the device's idea of today uses local time.
export type Period = { start: string; end?: string };

export function today(now = new Date()): string {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

export function monthDays(month: string, offset = 0): string[] {
  const first = new Date(month.slice(0, 7) + '-01');
  first.setUTCMonth(first.getUTCMonth() + offset);
  const last = new Date(first);
  last.setUTCMonth(first.getUTCMonth() + 1, 0);
  return Array.from({ length: last.getUTCDate() }, (_, i) => {
    first.setUTCDate(i + 1);
    return first.toISOString().slice(0, 10);
  });
}

export const includes = (p: Period, day: string) => p.start <= day && day <= (p.end ?? p.start);

export function cycleDay(start: string, date: string) {
  return 1 + (Date.parse(date) - Date.parse(start)) / 86400000;
}

function validDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s))
    && new Date(s).toISOString().slice(0, 10) === s;
}

// A missing end means unknown duration. Never manufacture bleeding days.
export function periods(input: unknown, asOf = today()): Period[] {
  if (!Array.isArray(input)) throw Error('Expected an Orbit data file.');
  const rows = input.map(item => {
    const { start, end } = item ?? {};
    if (!validDate(start) || (end !== undefined && !validDate(end))) throw Error('Check the dates.');
    if (end && end < start) throw Error('The end must be on or after the start.');
    if ((end ?? start) > asOf) throw Error('Choose today or an earlier date.');
    return end ? { start, end } : { start };
  }).sort((a, b) => b.start.localeCompare(a.start));
  if (rows.some((p, i) => i > 0 && (p.end ?? p.start) >= rows[i - 1].start))
    throw Error('These dates overlap another period. Edit that entry instead.');
  return rows;
}
