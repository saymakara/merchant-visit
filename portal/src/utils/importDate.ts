/** (26 Dec 2026) Reads the dates of one import column as YYYY-MM-DD ('' = not clear).
 *  Excel rewrites 2026-12-18 as 12/18/2026 or 18/12/2026, depending on the computer: the day-month order is taken from the
 *  dates of the same column that can be read one way only. When the column does not show it, the date is refused, never guessed. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ymd = (y: number, m: number, d: number): string => {
  const full = y < 100 ? 2000 + y : y;
  const t = new Date(Date.UTC(full, m - 1, d));
  return full >= 2000 && full < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
};
const slash = (v: string) => /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(v);

export const dateReader = (column: string[]): ((v: string) => string) => {
  const parts = column.map((v) => slash(v.trim())).filter(Boolean) as RegExpExecArray[];
  const dayFirst = parts.some((p) => +p[1] > 12);
  const monthFirst = parts.some((p) => +p[2] > 12);
  return (raw) => {
    const v = raw.trim();
    let m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T ]\d{1,2}:\d{2}.*)?$/.exec(v);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{4}|\d{2})$/.exec(v);
    if (m) return ymd(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
    m = slash(v);
    if (!m || (dayFirst === monthFirst && m[1] !== m[2])) return '';
    return monthFirst ? ymd(+m[3], +m[1], +m[2]) : ymd(+m[3], +m[2], +m[1]);
  };
};
