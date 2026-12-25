// (25 Dec 2026) Market area coordinates: reading pasted corners, matching names, overlaps.
import { cornersText, matchMarket, overlaps, parseCorners, type LatLng } from '../../src/utils/marketArea';

let bad = 0;
const ok = (c: boolean, t: string) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + t); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SQ: LatLng[] = [[11.56, 104.9], [11.56, 104.902], [11.562, 104.902], [11.562, 104.9]];

ok(eq(parseCorners('11.56, 104.9\n11.56, 104.902\n11.562, 104.902\n11.562, 104.9').ring, SQ), 'one corner per line');
ok(eq(parseCorners('(11.56, 104.9)\r\n[11.56,104.902],\n 11.562 104.902 \n\n11.562, 104.9;\n11.56, 104.9').ring, SQ), 'brackets, spaces, empty lines and the repeated first corner');
ok(eq(parseCorners('104.9,11.56,0 104.902,11.56,0 104.902,11.562,0 104.9,11.562,0 104.9,11.56,0').ring, SQ), 'KML coordinates, longitude first');
ok(eq(parseCorners(cornersText(SQ)).ring, SQ), 'saved corners read back the same');
ok(/Line 2/.test(parseCorners('11.56, 104.9\nMarket gate\n11.562, 104.9').error), 'a line that is not a coordinate is named, not skipped');
ok(!!parseCorners('11.56, 104.9\n11.56, 104.902').error && !parseCorners('').error, 'two corners refused; empty is allowed');
const M = [{ name: 'Orussey Market', name_kh: 'ផ្សារអូរឫស្សី', tag: 'IS_Orussey' }, { name: 'Central Market', name_kh: null, tag: 'IS_Central' }, { name: 'Boeung Keng Kang', name_kh: null, tag: 'IS_BKK' }, { name: 'Boeung Keng Kang Market', name_kh: null, tag: 'IS_BKK2' }];
ok(matchMarket('orussey  MARKET', M) === M[0] && matchMarket('Orussey', M) === M[0] && matchMarket('ផ្សារអូរឫស្សី', M) === M[0] && matchMarket('is_central', M) === M[1], 'match by name, Khmer name or Tag');
ok(matchMarket('Boeung Keng Kang', M) === M[2] && matchMarket('Orussey 2', M) === null && matchMarket('', M) === null, 'a near name is never guessed');
const move = (r: LatLng[], a: number, b: number): LatLng[] => r.map((p) => [p[0] + a, p[1] + b]);
ok(overlaps(SQ, move(SQ, 0.001, 0.001)) && overlaps(SQ, SQ.map((p) => [11.561 + (p[0] - 11.561) / 4, 104.901 + (p[1] - 104.901) / 4])) && overlaps(SQ, SQ), 'overlap: crossing, one inside the other, the same');
ok(!overlaps(SQ, move(SQ, 0.003, 0)) && !overlaps(SQ, move(SQ, 0, 0.0021)), 'apart: no overlap');
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
