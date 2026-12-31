import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decode, toLatLng, toUnits } from '../../src/utils/streetMap';
import { addPoint, areaAt, crosses, dropPoint, inArea, movePoints, outline, sizeOf, sound, type Area, type Pt } from '../../src/utils/zoneShapes';
import { Roster, tasksOn } from '../../src/utils/resourcePlan';
import type { RmPage } from '../../src/services/resourceService';

// two territories side by side (they share the side x = 1000), and a hole with a mall in the first
const A: Area = { id: 'A', branch_id: '1', name: '', rings: [[[0, 0], [1000, 0], [1000, 1000], [0, 1000]], [[400, 400], [400, 600], [600, 600], [600, 400]]] };
const B: Area = { id: 'B', branch_id: '2', name: '', rings: [[[1000, 0], [2000, 0], [2000, 1000], [1000, 1000]]] };
const M: Area = { id: 'M', branch_id: '1', name: 'Mall', rings: [[[400, 400], [600, 400], [600, 600], [400, 600]]] };
const all = [A, B, M], total = (l: Area[]) => l.reduce((n, a) => n + sizeOf(a), 0);
assert.equal(areaAt(all, 100, 100)?.id, 'A'); assert.equal(areaAt(all, 500, 500)?.id, 'M'); assert.equal(inArea(A, 500, 500), false); assert.equal(areaAt(all, 1500, 500)?.id, 'B'); assert.equal(areaAt(all, 5000, 1), undefined);
const m1 = movePoints(all, [[1000, 1000]], 200, 50);
assert.deepEqual(m1[0].rings[0][2], [1200, 1050]); assert.deepEqual(m1[1].rings[0][3], [1200, 1050]); assert.equal(m1[2], M); assert.ok(sound(all, m1), 'a shared corner moves both borders');
const inner = movePoints(all, [[1000, 0], [1000, 1000]], 300, 0); assert.ok(sound(all, inner)); assert.equal(total(inner), total(all), 'the neighbour gives exactly what the other gets');
assert.equal(sound(all, movePoints(all, [[1000, 1000]], -700, -600)), false, 'a border may not cross the mall'); assert.equal(sound(all, movePoints(all, [[0, 0]], 1500, 200)), false, 'nor another border');
assert.ok(sound(all, movePoints(all, M.rings[0], 50, 50)), 'the mall moves with its hole'); assert.equal(total(movePoints(all, M.rings[0], 50, 50)), total(all));
const p = addPoint(all, [1000, 0], [1000, 1000], [1000, 500]); assert.equal(p[0].rings[0].length, 5); assert.equal(p[1].rings[0].length, 5); assert.ok(sound(all, movePoints(p, [[1000, 500]], 100, 0)));
const back = dropPoint(p, [1000, 500])!; assert.deepEqual(back[0].rings[0], A.rings[0]); assert.equal(dropPoint([{ ...B, rings: [B.rings[0].slice(0, 3)] }], [1000, 0]), null);
assert.ok(crosses([0, 0], [10, 10], [0, 10], [10, 0])); assert.equal(crosses([0, 0], [10, 0], [10, 0], [20, 5]), false); assert.ok(crosses([0, 0], [10, 0], [10, 0], [5, 0]));
assert.equal((outline([A, M]).match(/M/g) || []).length, 1, 'no inner line where the mall is'); assert.equal((outline([A, B]).match(/L/g) || []).length, 10, "six sides around both, four around the mall");

// the street files
const file = (f: string) => gunzipSync(readFileSync(new URL(`../../public/map/${f}`, import.meta.url)));
const n = JSON.parse(file('pp-names.bin').toString()), main = decode(new Uint8Array(file('pp-main.bin')), n.names), small = decode(new Uint8Array(file('pp-small.bin')), n.names);
assert.ok(main.length > 4000 && small.length > 60000 && n.places.length > 300);
assert.ok([...main, ...small].every((f) => f.x0 >= 0 && f.y0 >= 0 && f.x1 <= 36001 && f.y1 <= 33501 && f.pts.length >= 4));
assert.ok(main.some((f) => /Norodom/i.test(f.name)) && main.some((f) => f.name === 'Tonle Sap'));
const u = toUnits(11.5564, 104.9282), g = toLatLng(u[0], u[1]); assert.ok(Math.abs(g.lat - 11.5564) < 1e-5 && Math.abs(g.lng - 104.9282) < 1e-5);

// temporary moves
const staff = ['a', 'b', 'c'].map((id) => ({ id, name: id, branch_id: id === 'c' ? '2' : '1', supervisor: null, no_user: false }));
const page = { today: '2026-12-30', from: '2026-12-01', to: '2027-01-31', can_edit: true, limits: { busy: 30, free: 20, min_staff: 2 }, target: null, branches: [{ id: '1', name: 'One', lat: 1, lng: 1 }, { id: '2', name: 'Two', lat: 1, lng: 1 }], staff, leave: [], lines: [], changes: [], people: [],
  moves: [{ id: 1, staff_id: 'a', staff_name: 'a', to_branch: '2', start: '2026-12-30', end: '2026-12-31', note: '' }] } as unknown as RmPage;
const r = new Roster(page), on = (b: string, d: string) => r.cover(b, d);
assert.deepEqual([on('1', '2026-12-29').here, on('2', '2026-12-29').here], [2, 1]); assert.deepEqual([on('1', '2026-12-30').here, on('1', '2026-12-30').short, on('2', '2026-12-30').here], [1, true, 2]);
assert.equal(r.branchOn(staff[0], '2026-12-31'), '2'); assert.equal(r.branchOn(staff[0], '2027-01-01'), '1'); assert.equal(r.teamOn('2', '2026-12-30').length, 2);
assert.equal(new Roster({ ...page, moves: undefined }).cover('1', '2026-12-30').here, 2, 'before SQL 93 nothing changes');
// who is on each task: each person once, own branch or helping
const busy = new Roster({ ...page, staff: [...staff, { id: 'd', name: 'd', branch_id: '1', supervisor: null, no_user: false }, { id: 'e', name: 'e', branch_id: '1', supervisor: null, no_user: false }],
  leave: [{ id: 1, staff_id: 'b', kind: 'SICK', part: 'AM', start: '2026-12-30', end: '2026-12-30', time: null }, { id: 2, staff_id: 'c', kind: 'LATE', part: 'FULL', start: '2026-12-30', end: '2026-12-30', time: '09:30:00' }],
  lines: [{ kind: 'market', id: 7, name: 'Old Market', start: '2026-12-30', end: '2026-12-30', hours: '08:00', place: '', staff_ids: ['d', 'b'] }] } as unknown as RmPage);
const say = (ids: string[], d = '2026-12-30') => tasksOn(busy, ids, d).map((g) => `${g.label}|${g.name}|${g.people.map((x) => x.s.id + (x.note && `(${x.note})`)).join()}`);
assert.deepEqual(say(['1']), ['Market|Old Market|d', 'At the branch||e', 'Helping another branch||a', 'Sick Leave||b(Morning)']);
assert.deepEqual(say(['2']), ['At the branch||a(Helps from One),c(Late 09:30)']);
assert.deepEqual(say(['1', '2']), ['Market|Old Market|d', 'At the branch||a(Helps from One),c(Late 09:30),e', 'Sick Leave||b(Morning)']);
assert.deepEqual(say(['2'], '2027-01-02'), ['No task on this day||c']); assert.deepEqual(say(['9']), []);
const _p: Pt = [0, 0]; void _p; console.log('resource_map: ok');
