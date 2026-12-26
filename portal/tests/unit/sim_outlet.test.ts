// (26 Dec 2026) SIM card code lines in Add SIMs, and the Outlet MID prefixes from System Settings.
import { parseSimLines } from '../../src/utils/simCode';
import { dateReader } from '../../src/utils/importDate';
import { outletMidCell, outletMidError, outletPrefixList, setMidPrefixes } from '../../src/utils/display';

let bad = 0;
const ok = (c: boolean, t: string) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + t); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

ok(eq(parseSimLines('012 345 678, ab-1\n096 555 0142'), { ok: ['012 345 678', '096 555 0142'], bad: [], codes: { '012 345 678': 'AB-1' } }), 'number and code; the code is optional');
ok(eq(parseSimLines('012345678\t8985500012345678901\r\n0965550142\t0123456789'), { ok: ['012 345 678', '096 555 0142'], bad: [], codes: { '012 345 678': '8985500012345678901', '096 555 0142': '0123456789' } }), 'two columns pasted from Excel, codes of digits only');
ok(eq(parseSimLines('012345678, 012345679; 012345670').ok, ['012 345 678', '012 345 679', '012 345 670']), 'several numbers on one line, as before');
ok(eq(parseSimLines('012345678, A1\n012345679, a 1').bad, ['012 345 679: code A1 is also on 012 345 678']), 'the same code twice is reported');
ok(eq(parseSimLines('hello\n012345678, *').bad, ['hello', '012 345 678: code *']), 'wrong number and wrong code are reported');
ok(eq(outletPrefixList(''), ['1']) && eq(outletPrefixList(' 1, 6,,6 '), ['1', '6']), 'prefix list: empty = 1, repeats removed');
setMidPrefixes(null);
ok(outletMidError('', 'Sound Box') === '' && outletMidError('100000000000001', 'POS Terminal') === '', 'empty or starting with 1 is fine');
ok(/start with 1$/.test(outletMidError('600000000000001', 'Sound Box')) && /15 digits/.test(outletMidError('1000', 'Sound Box')), 'wrong first digit and wrong length are refused');
setMidPrefixes({ soundBoxOutletMidPrefix: '1, 6' });
ok(outletMidError('600000000000001', 'Sound Box') === '' && /start with 1$/.test(outletMidError('600000000000001', 'POS Terminal')), 'an option added for Sound Box counts for Sound Box only');
ok(['', ' ', '-', '—', 'N/A', 'na', 'None'].every((x) => outletMidCell(x) === '') && outletMidCell('1000 0000 0000 001') === '100000000000001' && outletMidCell('abc') === 'abc', 'import: blank, dash or N/A = no Outlet MID');
const rd = (col: string[]) => { const f = dateReader(col); return col.map(f); };
ok(eq(rd(['2026-12-18', '2026/1/5', '18 Dec 2026', '5-Dec-26', '2026-02-30', '', 'soon']), ['2026-12-18', '2026-01-05', '2026-12-18', '2026-12-05', '', '', '']), 'install date: clear formats read, impossible ones refused');
ok(eq(rd(['12/18/2026', '12/5/2026']), ['2026-12-18', '2026-12-05']) && eq(rd(['18/12/2026', '5/12/2026']), ['2026-12-18', '2026-12-05']), 'install date: Excel order taken from the column');
ok(eq(rd(['12/5/2026', '5/12/2026']), ['', '']) && eq(rd(['12/18/2026', '18/12/2026', '1/2/2026'])[2], ''), 'install date: unclear order is refused, not guessed');
if (bad) { console.error(`${bad} failed`); process.exit(1); }
