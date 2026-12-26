/** A SIM number in its standard form ("096 555 0142"), or '' when it is not a valid number. Same rule as the database. */
export function normSim(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('855') && d.length >= 11) d = '0' + d.slice(3);
  if (!/^0\d{8,9}$/.test(d)) return '';
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** (26 Dec 2026, SQL 65) A SIM card code as it is saved: capitals, no spaces. Same rule as the database. */
export const normSimCode = (raw: string) => String(raw || '').replace(/\s+/g, '').toUpperCase();
export const isSimCode = (code: string) => /^[A-Z0-9][A-Z0-9._/-]{1,39}$/.test(code);

/** (26 Dec 2026, SQL 65) SIM lines: a number, or a number and its card code ("012 345 678, CODE", or two columns pasted from Excel).
 *  Several numbers on one line still work as before. */
export const parseSimLines = (text: string) => {
  const ok: string[] = [], bad: string[] = [], codes: Record<string, string> = {}, used = new Map<string, string>();
  text.split(/\n+/).forEach((line) => {
    let last = '';
    line.split(/([\t,;])/).reduce((sep, raw, i) => {
      if (i % 2) return raw;
      const v = raw.trim();
      if (!v) return sep;
      const s = /^[\d\s+().-]+$/.test(v) ? normSim(v) : '';
      if (last && !codes[last] && (sep === '\t' || !s)) {                 // the code of the number before it
        const c = normSimCode(v);
        if (!isSimCode(c)) bad.push(`${last}: code ${v}`);
        else if (used.has(c)) bad.push(`${last}: code ${c} is also on ${used.get(c)}`);
        else { codes[last] = c; used.set(c, last); }
      } else if (!s) { bad.push(v); last = ''; }
      else if (ok.includes(s)) last = '';
      else { ok.push(s); last = s; }
      return sep;
    }, '');
  });
  return { ok, bad, codes };
};
