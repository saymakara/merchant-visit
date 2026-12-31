import assert from 'node:assert/strict';
import { shareOut, readMerchantRows as read } from '../../src/utils/projectFile';
const H = ['Number', 'Merchant Name', 'MID', 'Contact Number', 'Location', 'Address', 'Google Map', 'Remark', 'Device'];
const f = read([['Monthly list'], H,
  ['1', 'Shop A', '100000000000001', '12345678', 'Toul Kork', 'St 1', '11.55, 104.9', 'Check', 'POS'], ['2', 'Shop B', '1.00000000000002E+14', '', '', '', 'https://maps.app.goo.gl/x', '', ''],
  ['3', 'Shop C', '1.00E+14', '', '', '', '', '', ''], ['4', 'Shop D', '100000000000001', '', '', '', '', '', ''], ['5', 'Shop E', '', '', '', '', '', '', ''], ['6', 'F', '12345', '', '', '', '', '', ''],
  ['7', '', '', '', '', '', '', '', ''], ['8', 'G', '10000000A000001', '', '', '', '', '', ''], ['9', 'H', "'100000005", '', '', '', '', '', '']]);
assert.deepEqual(f.rows.map((r) => [r.row, r.mid]), [[3, '100000000000001'], [4, '100000000000002'], [11, '100000005']]);
assert.equal(f.rows[0].phone, '012345678'); assert.deepEqual(f.rows[0].extra, { Device: 'POS' }); assert.equal(f.rows[0].place, 'Toul Kork');
assert.deepEqual(f.bad.map((b) => b.row), [5, 6, 7, 8, 10]);
assert.match(f.bad[0].problem, /shortened/); assert.match(f.bad[1].problem, /row 3/); assert.match(f.bad[2].problem, /empty/); assert.match(f.bad[3].problem, /5 digits/); assert.match(f.bad[4].problem, /letters/);
assert.deepEqual([f.withPoint, f.shortLinks, f.withBranch, f.extras], [1, 1, 0, ['Device']]);
assert.throws(() => read([['A', 'B'], ['1', '2']]), /No "MID"/); assert.throws(() => read([['MID'], ['1']]), /Merchant Name/);
assert.deepEqual([...shareOut([{ id: '2', load: 0 }, { id: '1', load: 5 }, { id: '3', load: 1 }], 6)], [['1', 5], ['2', 4], ['3', 3]]);
console.log('project file: ok');
