/**
 * (5 Dec 2026) Settings -> KPI Points & Rules -> Add KPI Task -> "Back Office task": add MANY Back Office tasks at once.
 * One row per task (category, sub-category, item, description, points, unit); "Add row", upload an Excel / CSV file (27 Dec 2026) or paste a list (one task per line, optional
 * points after a comma / semicolon / tab) and ONE Save creates them all. Each task gets its code from its name
 * (MV_HO_<NAME>) exactly as before; a name already in the matrix or twice in the list is shown and not saved. A row that
 * fails to save stays in the list with its reason, so it can be saved again; the ones saved leave the list.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Download, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { saveKpiRuleOnServer, type KpiCategory, type KpiPointRule } from '../services/kpiService';
import { hoTaskCode } from '../services/hoSupportService';
import { standardSubCategory } from '../utils/kpiGroups';
import { BO_CATEGORIES, BO_COLUMNS, boCategoryLabel, boTaskLines, type BoTaskLine } from '../utils/boTaskImport';
import { parseCsv } from '../utils/csv';
import { downloadXlsx } from '../utils/xlsx';
import { readXlsxRows } from '../utils/xlsxRead';

const STANDARD_GROUP = standardSubCategory({ code: 'MV_HO_', subCategory: '' });   // left empty: this one
const MAX_ROWS = 100;
const CELL = 'w-full px-2.5 py-1.5 text-xs rounded-lg border bg-white outline-none focus:border-[#1e5b88]';

interface Row { id: number; name: string; cat: KpiCategory | ''; catText?: string; group: string; desc: string; pts: string; unit: string; err?: string }

interface BackOfficeTaskBatchProps {
  /** the codes already in the matrix (a name giving one of them is refused) */
  existingCodes: Set<string>;
  defaultCategory: KpiCategory;
  onSaved: (r: KpiPointRule) => void;
  onClose: () => void;
  toast: (m: string) => void;
}

/** "Name, 2.5" / "Name;2.5" / "Name<TAB>2.5" / "Name" -> name and points ('' = keep the row's points). */
function parseBoLine(line: string): { name: string; pts: string } {
  const m = /^(.*?)(?:[\t;,]\s*(\d+(?:\.\d+)?)\s*(?:pts?)?)?\s*$/i.exec(String(line || '').trim());
  return { name: (m ? m[1] : line).trim(), pts: m && m[2] ? m[2] : '' };
}

/** The Excel file to fill in: headings only on the first sheet, so an example can never be saved by mistake. */
const downloadTemplate = () => downloadXlsx('Back_Office_Tasks_Template.xlsx', [
  { name: 'Tasks', widths: [18, 24, 40, 44, 12, 14], freeze: 1, rows: [{ s: 2, c: [...BO_COLUMNS] }] },
  { name: 'Example', widths: [18, 24, 40, 44, 12, 14], freeze: 1, rows: [
    { s: 2, c: [...BO_COLUMNS] },
    { s: 12, c: ['Back Office', 'Reports', 'Prepare weekly report', 'Report sent to the supervisor', { n: 3 }, 'per task'] },
    { s: 12, c: ['Merchant Visit', 'Weekly Checks', 'Review visit photos', 'Checked in the portal', { n: 2.5 }, 'per task'] },
    { s: 12, c: [] },
    { s: 12, c: [`Categories: ${BO_CATEGORIES.map(boCategoryLabel).join(', ')}`] },
  ] },
]);

export const BackOfficeTaskBatch: React.FC<BackOfficeTaskBatchProps> = ({ existingCodes, defaultCategory, onSaved, onClose, toast }) => {
  const seq = useRef(1);
  const blank = (from?: Row): Row => ({ id: seq.current++, name: '', cat: from?.cat || defaultCategory, group: from?.group || '', desc: '', pts: from?.pts || '5', unit: from?.unit || 'per task' });
  const [rows, setRows] = useState<Row[]>(() => [blank()]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(0);
  const [fileNote, setFileNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [drag, setDrag] = useState(false);

  const set = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch, err: undefined } : r)));
  const addRow = () => setRows((rs) => (rs.length >= MAX_ROWS ? rs : [...rs, blank(rs[rs.length - 1])]));
  const removeRow = (id: number) => setRows((rs) => (rs.length <= 1 ? [blank(rs[0])] : rs.filter((r) => r.id !== id)));

  /** The lines of a file or a pasted table in the place of row `at` (null = after the rows already filled in). */
  const putLines = (lines: BoTaskLine[], at: number | null) => {
    const keep = at === null ? rows.filter((r) => r.name.trim()) : rows.slice(0, at);
    const after = at === null ? [] : rows.slice(at + 1);
    const base = at === null ? rows[rows.length - 1] : rows[at];
    const room = MAX_ROWS - keep.length - after.length;
    const made = lines.slice(0, room).map((l) => ({
      ...blank(base), name: l.name, pts: l.pts, cat: l.cat ?? base.cat, catText: l.catText, group: l.group ?? base.group, desc: l.desc || '', unit: l.unit || base.unit,
    }));
    setRows([...keep, ...made, ...after]);
    return { added: made.length, left: lines.length - made.length };
  };

  const onFile = async (file?: File | null) => {
    if (!file || saving) return;
    try {
      if (file.size > 5_000_000) throw new Error('the file is larger than 5 MB');
      if (/\.xls$/i.test(file.name)) throw new Error('save it as .xlsx first');
      const grid = /\.xlsx$/i.test(file.name) ? await readXlsxRows(file) : parseCsv(await file.text());
      if (grid.some((r) => r.some((c) => c.includes('\uFFFD')))) throw new Error('some letters cannot be read; save it as .xlsx');
      const lines = boTaskLines(grid);
      if (!lines.length) throw new Error('no task found; use the template');
      const { added, left } = putLines(lines, null);
      setFileNote({ text: `${added} task${added === 1 ? '' : 's'} read from ${file.name}. Check the list, then Save.${left ? ` ${left} not added: ${MAX_ROWS} rows at a time.` : ''}`, bad: left > 0 });
    } catch (e) {
      setFileNote({ text: `${file.name} was not read: ${e instanceof Error ? e.message : String(e)}.`, bad: true });
    }
  };

  // a list pasted into a name box: one row per line, or several columns copied from Excel
  const onPasteName = (id: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const table = lines.some((l) => l.includes('\t'));
    if (lines.length < 2 && !table) return;
    const at = rows.findIndex((r) => r.id === id), base = rows[at];
    const made: BoTaskLine[] = table ? boTaskLines(parseCsv(text, '\t')) : lines.map((l) => { const p = parseBoLine(l); return { name: p.name, pts: p.pts || base.pts }; });
    if (!made.length) return;
    e.preventDefault();
    const { left } = putLines(made, at);
    setFileNote(left ? { text: `${left} not added: ${MAX_ROWS} rows at a time.`, bad: true } : null);
  };

  // what each row would be, and why it cannot be saved
  const checked = useMemo(() => {
    const first = new Map<string, number>();                       // the first row of each name is kept; later copies are flagged
    rows.forEach((r, i) => { const c = hoTaskCode(r.name); if (c && !first.has(c)) first.set(c, i); });
    return rows.map((r, i) => {
      const code = hoTaskCode(r.name);
      const pts = Number(r.pts);
      let problem = '';
      if (!r.name.trim()) problem = '';
      else if (!code) problem = 'Use letters or digits in the name.';
      else if (existingCodes.has(code)) problem = 'Already in the matrix.';
      else if (first.get(code) !== i) problem = 'Already in this list above.';
      else if (!r.cat) problem = r.catText ? `Choose a category: "${r.catText}" is not in the list.` : 'Choose a category.';
      else if (r.pts.trim() === '' || !Number.isFinite(pts) || pts < 0) problem = 'Points: 0 or more.';
      return { row: r, code, problem: r.err || problem, empty: !r.name.trim() };
    });
  }, [rows, existingCodes]);
  const ready = checked.filter((c) => !c.empty && !c.problem);
  const blocked = checked.filter((c) => !c.empty && c.problem);

  const saveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready.length || saving) return;
    setSaving(true);
    setDone(0);
    setFileNote(null);
    // (9 Dec 2026) One at a time: 36 saves sent together on 9 Dec took every database connection at once (each save
    // also marks the KPI figures for recalculation) and slowed the portal and the Merchant Visit app for hours.
    const results: PromiseSettledResult<Awaited<ReturnType<typeof saveKpiRuleOnServer>>>[] = [];
    for (const c of ready) {
      const group = c.row.group.trim();
      try {
        results.push({ status: 'fulfilled', value: await saveKpiRuleOnServer({
          code: c.code, category: c.row.cat as KpiCategory, itemGroup: group === STANDARD_GROUP ? '' : group,
          subCategory: c.row.name.trim(), description: c.row.desc.trim(),
          points: Math.max(0, Number(c.row.pts) || 0), unit: c.row.unit.trim() || 'per task', active: true, sortOrder: 200,
        }) });
      } catch (reason) {
        results.push({ status: 'rejected', reason });
      }
      setDone(results.length);
    }
    const savedIds = new Set<number>(), errs = new Map<number, string>();
    results.forEach((res, i) => {
      const id = ready[i].row.id;
      if (res.status === 'fulfilled') { savedIds.add(id); onSaved(res.value); }
      else errs.set(id, `Not saved: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
    });
    setRows((rs) => {
      const left = rs.filter((r) => !savedIds.has(r.id)).map((r) => (errs.has(r.id) ? { ...r, err: errs.get(r.id) } : r));
      return left.length ? left : [blank(rs[rs.length - 1])];
    });
    setSaving(false);
    if (savedIds.size) toast(`Added ${savedIds.size} Back Office task${savedIds.size === 1 ? '' : 's'}. Portal users see ${savedIds.size === 1 ? 'it' : 'them'} in My Daily KPI.`);
    if (errs.size) toast(`${errs.size} task${errs.size === 1 ? '' : 's'} not saved – see the list.`);
    if (savedIds.size && !errs.size && !blocked.length) onClose();
  };

  return (
    <form onSubmit={saveAll} className="mt-1" data-kpi-bo-batch>
      <div className={`mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg ${drag ? 'outline-2 outline-dashed outline-offset-4 outline-[#1e5b88]' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void onFile(e.dataTransfer.files?.[0]); }}>
        <p className="text-[11.5px] text-slate-500">
          Upload an Excel or CSV file with the tasks and KPI points, or paste a list into an Items box (e.g. <span className="font-mono">Stock count, 2</span>).
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={downloadTemplate} className="btn btn-secondary text-xs py-1.5 px-3 cursor-pointer" data-kpi-bo-template>
            <Download className="w-3.5 h-3.5" /> Template
          </button>
          <label className={`btn btn-secondary text-xs py-1.5 px-3 cursor-pointer focus-within:ring-2 focus-within:ring-[#1e5b88]/40 ${saving ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload className="w-3.5 h-3.5" /> Upload File
            <input type="file" accept=".xlsx,.csv,.txt" className="sr-only" disabled={saving} aria-label="Upload Back Office tasks"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f); }} />
          </label>
        </div>
      </div>
      {fileNote && <p role="status" className={`text-[11.5px] mb-2 ${fileNote.bad ? 'text-amber-700' : 'text-slate-600'}`} data-kpi-bo-file-note>{fileNote.text}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-xs border-collapse">
          <thead>
            <tr className="text-[11px] text-slate-600">
              <th className="py-1 pr-2 w-8">#</th>
              <th className="py-1 pr-2 w-[140px]">Category</th>
              <th className="py-1 pr-2 w-[190px]">Sub-Category</th>
              <th className="py-1 pr-2">Items</th>
              <th className="py-1 pr-2">Description / Rule</th>
              <th className="py-1 pr-2 w-[90px]">KPI Points</th>
              <th className="py-1 pr-2 w-[100px]">Unit</th>
              <th className="py-1 w-8" />
            </tr>
          </thead>
          <tbody>
            {checked.map((c, i) => (
              <React.Fragment key={c.row.id}>
                <tr data-kpi-bo-row={i}>
                  <td className="py-1 pr-2 text-slate-400 tabular-nums">{i + 1}</td>
                  <td className="py-1 pr-2">
                    <select value={c.row.cat} onChange={(e) => set(c.row.id, { cat: e.target.value as KpiCategory, catText: undefined })} aria-label={`Category ${i + 1}`} className={`${CELL} border-slate-200`}>
                      {!c.row.cat && <option value="">Choose…</option>}
                      {BO_CATEGORIES.map((k) => <option key={k} value={k}>{boCategoryLabel(k)}</option>)}
                    </select>
                  </td>
                  <td className="py-1 pr-2">
                    <input list="kpi-sub-categories" value={c.row.group} onChange={(e) => set(c.row.id, { group: e.target.value })} maxLength={60}
                      placeholder={STANDARD_GROUP} aria-label={`Sub-Category ${i + 1}`} className={`${CELL} border-slate-200`} />
                  </td>
                  <td className="py-1 pr-2">
                    <input value={c.row.name} onChange={(e) => set(c.row.id, { name: e.target.value })} onPaste={(e) => onPasteName(c.row.id, e)}
                      placeholder="e.g. Review sticker acceptance" aria-label={`Item ${i + 1}`} maxLength={120}
                      className={`${CELL} ${c.problem ? 'border-rose-300' : 'border-slate-200'}`} />
                  </td>
                  <td className="py-1 pr-2">
                    <input value={c.row.desc} onChange={(e) => set(c.row.id, { desc: e.target.value })} placeholder="How this task is verified" aria-label={`Description ${i + 1}`} className={`${CELL} border-slate-200`} />
                  </td>
                  <td className="py-1 pr-2">
                    <input type="number" step="0.01" min="0" value={c.row.pts} onChange={(e) => set(c.row.id, { pts: e.target.value })} aria-label={`Points ${i + 1}`} className={`${CELL} border-slate-200 text-right tabular-nums`} />
                  </td>
                  <td className="py-1 pr-2">
                    <input value={c.row.unit} onChange={(e) => set(c.row.id, { unit: e.target.value })} aria-label={`Unit ${i + 1}`} className={`${CELL} border-slate-200`} />
                  </td>
                  <td className="py-1 text-right">
                    <button type="button" onClick={() => removeRow(c.row.id)} aria-label={`Remove row ${i + 1}`} disabled={saving}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
                {(c.problem || c.code) && !c.empty && (
                  <tr><td colSpan={3} />
                    <td colSpan={5} className={`pb-1 text-[11px] ${c.problem ? 'text-rose-600' : 'text-slate-400'}`} data-kpi-bo-row-note={i}>
                      {c.problem || <span className="font-mono">{c.code}</span>}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={addRow} disabled={saving || rows.length >= MAX_ROWS} className="btn btn-secondary text-xs py-1.5 px-3" data-kpi-bo-add-row>
          <Plus className="w-3.5 h-3.5" /> Add row
        </button>
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] text-slate-600" data-kpi-bo-count>
            {ready.length} task{ready.length === 1 ? '' : 's'} ready{blocked.length ? ` · ${blocked.length} to fix` : ''}
          </span>
          <button type="submit" disabled={!ready.length || saving} className="btn btn-primary text-xs py-1.5 px-3 justify-center" data-kpi-bo-save>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} {saving && ready.length > 1 ? `Saving ${Math.min(done + 1, ready.length)} of ${ready.length}` : `Save${ready.length > 1 ? ` all ${ready.length}` : ''}`}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary text-xs py-1.5 px-2.5">Cancel</button>
        </div>
      </div>
    </form>
  );
};
