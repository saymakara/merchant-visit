// (27 Dec 2026) Back Office tasks from a file or a pasted table: columns, categories and points.
import { boTaskLines } from '../../src/utils/boTaskImport';

let bad = 0;
const ok = (c: boolean, t: string) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + t); };
const full = boTaskLines([['Category', 'Sub-Category', 'Items', 'Description / Rule', 'KPI Points', 'Unit'], ['KHQR', 'Reports', 'Daily report', 'Sent', '2.50', 'per day'], ['back office', '', 'Filing', '', '1 pts', ''], ['Unknown', '', 'Third', '', 'two', '']]);
ok(full.length === 3 && full[0].cat === 'KHQR' && full[0].group === 'Reports' && full[0].pts === '2.5' && full[0].unit === 'per day' && full[0].desc === 'Sent', 'template columns are read');
ok(full[1].cat === 'Other' && full[1].pts === '1', '"Back Office" and "1 pts" are understood');
ok(full[2].cat === '' && full[2].catText === 'Unknown' && full[2].pts === 'two', 'unknown category and wrong points are kept for correction, not guessed');
const swapped = boTaskLines([['My list'], ['KPI Point', 'Task Name'], ['3', 'Stock count'], ['4', '']]);
ok(swapped.length === 1 && swapped[0].name === 'Stock count' && swapped[0].pts === '3' && swapped[0].cat === undefined, 'headings in another order, title line and lines without a task');
const two = boTaskLines([['Stock count', '2'], ['Filing', '']]);
ok(two.length === 2 && two[0].pts === '2' && two[1].pts === '', 'two columns without headings: task and points');
ok(boTaskLines([['', 'Stock count', '2'], ['', 'Filing', '1']])[1].pts === '1' && boTaskLines([]).length === 0 && boTaskLines([['', '']]).length === 0, 'empty first column and an empty file');
if (bad) process.exit(1);
