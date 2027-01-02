/** (2 Jan 2027) The own form of a project: choose the fields, name them, put them in order, and see the form as staff do. */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, EyeOff, MapPin, PenLine, Plus, ScanLine, Trash2 } from 'lucide-react';
import { fetchProjects, saveForm, type FormField, type Project } from '../../services/projectService';
import { KINDS, READY, copyForm, hasItems, kindOf, newField, ownForm, photosLeft, readyForm } from '../../utils/projectForm';
import { BusyLabel, btnLight, btnPrimary } from '../MaterialsUi';
import { field, label } from '../resource/rmUi';
import { ConfirmDialog, Note } from './ProjectDialogs';

const MAX = 40, icon = 'w-8 h-8 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent';
const Switch: React.FC<{ on: boolean; set: (v: boolean) => void; name: string; disabled?: boolean }> = ({ on, set, name, disabled }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={name} disabled={disabled} onClick={() => set(!on)} className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer disabled:cursor-default whitespace-nowrap">
    <span className={`w-9 h-5 rounded-full p-0.5 transition-colors ${on ? 'bg-[#155484]' : 'bg-slate-300'}`}><i className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${on ? 'translate-x-4' : ''}`} /></span><span className="w-14 text-left">{on ? 'Required' : 'Optional'}</span>
  </button>
);

export const FormBuilder: React.FC<{ project: Project; edit: boolean; onSaved: (text: string) => void; onDirty: (v: boolean) => void }> = ({ project, edit, onSaved, onDirty }) => {
  const saved = useMemo(() => project.form || [], [project.form]), [form, setForm] = useState<FormField[]>(saved), [busy, setBusy] = useState(false), [error, setError] = useState(''), [others, setOthers] = useState<Project[]>([]), [swap, setSwap] = useState<{ name: string; form: FormField[] } | null>(null);
  const kept = useMemo(() => new Set((project.answers || 0) > 0 ? saved.map((f) => f.id) : []), [project.answers, saved]), dirty = JSON.stringify(form) !== JSON.stringify(saved), left = photosLeft(form);
  useEffect(() => { setForm(saved); }, [saved]);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { if (edit) fetchProjects().then((r) => setOthers(r.projects.filter((p) => p.id !== project.id && ownForm(p) && p.form?.length))).catch(() => {}); }, [edit, project.id]);
  const change = (id: string, x: Partial<FormField>) => setForm((l) => l.map((f) => (f.id === id ? { ...f, ...x } : f)));
  const move = (i: number, d: number) => setForm((l) => { const n = [...l], [f] = n.splice(i, 1); n.splice(i + d, 0, f); return n; });
  const startFrom = (v: string) => {
    const [a, b, c] = v.split('|'), f = a === 'item' ? readyForm(b, c) : a === 'project' ? copyForm(others.find((p) => String(p.id) === b)?.form || []) : [];
    const name = a === 'item' ? c : a === 'project' ? others.find((p) => String(p.id) === b)?.name || '' : 'an empty form';
    if (form.length) setSwap({ name, form: f }); else setForm(f);
  };
  const save = async () => {
    const bad = form.find((f) => !f.label.trim()), few = form.find((f) => hasItems(f.t) && (f.items || []).filter((x) => x.trim()).length < (f.t === 'check' ? 1 : 2));
    if (bad) { setError(`Please write the name of field ${form.indexOf(bad) + 1}.`); return; }
    if (few) { setError(`“${few.label}” needs ${few.t === 'check' ? 'at least one item' : 'at least two answers'}.`); return; }
    setBusy(true); setError('');
    try { await saveForm(project.id, form.map((f) => ({ ...f, label: f.label.trim(), ...(f.items ? { items: f.items.map((x) => x.trim()).filter(Boolean) } : {}) }))); onSaved('Form saved'); } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };
  const phone = <PhoneView form={form.filter((f) => !f.hide)} project={project} />;
  if (!edit) return <div className="p-5 flex justify-center">{form.length ? phone : <p className="py-8 text-sm text-slate-500">The form is not designed yet.</p>}</div>;
  return (
    <div className="p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {!kept.size && (
          <label className={`${label} w-full sm:w-80`}>Start from
            <select className={field} value="" onChange={(e) => startFrom(e.target.value)}>
              <option value="">Choose a ready form…</option>
              {READY.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((x) => <option key={x} value={`item|${g.group}|${x}`}>{x}</option>)}</optgroup>)}
              {others.length > 0 && <optgroup label="Earlier projects">{others.map((p) => <option key={p.id} value={`project|${p.id}`}>{p.name}</option>)}</optgroup>}
              {form.length > 0 && <option value="empty">Empty form</option>}
            </select>
          </label>
        )}
        {kept.size > 0 && <p className="text-sm text-slate-600">Staff have submitted this form. You can rename, add or hide fields.</p>}
        <span className="ml-auto flex items-center gap-2">{dirty && <span className="text-xs text-[#8a5c0c]" role="status">Not saved yet</span>}{dirty && <button type="button" className={btnLight} disabled={busy} onClick={() => { setForm(saved); setError(''); }}>Undo changes</button>}<button type="button" className={btnPrimary} disabled={busy || !dirty || !form.length} onClick={() => void save()}><BusyLabel busy={busy}>Save form</BusyLabel></button></span>
      </div>
      {error && <Note>{error}</Note>}
      <div className="grid gap-4 xl:grid-cols-[230px_minmax(0,1fr)_320px] lg:grid-cols-[210px_minmax(0,1fr)] items-start">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-3" aria-label="Add field">
          {KINDS.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <p className="px-1 pb-1 text-xs font-semibold text-slate-600">{g.title}</p>
              {g.list.map((k) => {
                const used = (!!k.once && form.some((f) => f.t === k.t)) || (k.t === 'photo' && left < 1) || form.length >= MAX;
                return <button key={k.t} type="button" title={k.hint} disabled={used} onClick={() => setForm((l) => [...l, newField(k.t)])} className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm text-left text-slate-700 hover:bg-white hover:shadow-2xs cursor-pointer transition disabled:text-slate-400 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:shadow-none">{k.label}{!used && <Plus className="w-3.5 h-3.5 text-[#1d5c55] shrink-0" aria-hidden />}</button>;
              })}
            </div>
          ))}
        </div>
        <ol className="flex flex-col gap-2 min-w-0" aria-label="Your form">
          {form.map((f, i) => {
            const k = kindOf(f.t), had = kept.has(f.id), who = f.label || k.label;
            return (
              <li key={f.id} className={`rounded-2xl border bg-white px-3 py-2.5 ${f.hide ? 'border-dashed border-slate-300 opacity-70' : 'border-slate-200'}`}>
                <div className="flex items-center gap-2.5">
                  <span className="font-figure w-6 text-center text-sm text-slate-500 shrink-0">{i + 1}</span>
                  <span className="flex-1 min-w-0"><input className="w-full bg-transparent text-sm font-medium text-slate-800 rounded-md px-1.5 py-1 -ml-1.5 outline-none border border-transparent hover:border-slate-200 focus:border-[#2f7fb5] focus:bg-white" aria-label={`Name of field ${i + 1}`} maxLength={150} value={f.label} onChange={(e) => change(f.id, { label: e.target.value })} />
                    <span className="block text-xs text-slate-500">{k.label === f.label ? k.hint : `${k.label}. ${k.hint}`}</span></span>
                  {f.hide ? <button type="button" className={btnLight} onClick={() => change(f.id, { hide: undefined })}>Show again</button> : k.auto ? <span className="text-xs text-slate-500 whitespace-nowrap">Filled in</span> : <Switch on={f.req} set={(req) => change(f.id, { req })} name={`${who} is required`} />}
                  <span className="flex shrink-0">
                    <button type="button" className={icon} disabled={!i} aria-label={`Move ${who} up`} onClick={() => move(i, -1)}><ArrowUp className="w-4 h-4" /></button><button type="button" className={icon} disabled={i === form.length - 1} aria-label={`Move ${who} down`} onClick={() => move(i, 1)}><ArrowDown className="w-4 h-4" /></button>
                    {had ? !f.hide && <button type="button" className={icon} aria-label={`Hide ${who}`} title="Hide. The answers stay" onClick={() => change(f.id, { hide: true })}><EyeOff className="w-4 h-4" /></button> : <button type="button" className={icon} aria-label={`Take out ${who}`} onClick={() => setForm((l) => l.filter((x) => x.id !== f.id))}><Trash2 className="w-4 h-4" /></button>}
                  </span>
                </div>
                {!f.hide && f.t === 'photo' && (
                  <label className="mt-2 ml-9 flex items-center gap-2 text-xs text-slate-600">Photos<select className={`${field} !w-20 !py-1.5`} value={f.max || 1} onChange={(e) => change(f.id, { max: Number(e.target.value) })}>{[1, 2, 3].filter((x) => x <= left + (f.max || 1)).map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
                )}
                {!f.hide && hasItems(f.t) && <Items f={f} set={(items) => change(f.id, { items })} />}
              </li>
            );
          })}
          {!form.length && <li className="rounded-2xl border-2 border-dashed border-slate-300 px-4 py-12 text-center text-sm text-slate-500">Choose a ready form above, or add fields from the list.</li>}
        </ol>
        <div className="xl:sticky xl:top-4 flex justify-center max-xl:col-span-full">{phone}</div>
      </div>
      {swap && <ConfirmDialog title="Replace the form" action="Replace" text={`The ${form.length} fields here are replaced by ${swap.name}. Nothing is saved until you choose “Save form”.`} onClose={() => setSwap(null)} run={async () => { setForm(swap.form); setSwap(null); }} />}
    </div>
  );
};

const Items: React.FC<{ f: FormField; set: (v: string[]) => void }> = ({ f, set }) => {
  const list = f.items || [], word = f.t === 'check' ? 'item' : 'answer';
  return (
    <div className="mt-2 ml-9 flex flex-col gap-1.5">
      {list.map((x, i) => (
        <span key={i} className="flex items-center gap-1.5"><input className={`${field} !py-1.5`} aria-label={`${f.label}, ${word} ${i + 1}`} value={x} maxLength={120} onFocus={(e) => e.target.select()} onChange={(e) => set(list.map((y, j) => (j === i ? e.target.value : y)))} />
          <button type="button" className={icon} disabled={list.length <= (f.t === 'check' ? 1 : 2)} aria-label={`Take out ${x || word}`} onClick={() => set(list.filter((_, j) => j !== i))}><Trash2 className="w-3.5 h-3.5" /></button></span>
      ))}
      {list.length < 30 && <button type="button" className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d5c55] hover:underline cursor-pointer py-1" onClick={() => set([...list, `${word === 'item' ? 'Item' : 'Answer'} ${list.length + 1}`])}><Plus className="w-3.5 h-3.5" aria-hidden />Add {word}</button>}
    </div>
  );
};

/** The form as in the Merchant Visit app (the same look as its other forms). */
const box = 'min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-400', full = 'min-h-10 rounded-xl border border-[#7cc7b2] bg-[#effaf6] px-3 py-2 text-[13px] text-slate-800', tool = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#cfe0ea] bg-[#f4f9fc] text-[#0f5078] text-xs font-semibold px-3 py-1.5';
const Choice: React.FC<{ list: string[] }> = ({ list }) => <span className="grid grid-flow-col auto-cols-fr rounded-xl bg-slate-100 p-1 text-xs text-slate-600 text-center">{list.map((x) => <span key={x} className="py-1.5 px-1 truncate">{x}</span>)}</span>;
const PhoneView: React.FC<{ form: FormField[]; project: Project }> = ({ form, project }) => (
  <div className="w-[300px] rounded-[34px] bg-slate-800 p-2 shadow-lg" role="img" aria-label="The form on the phone">
    <div className="rounded-[27px] bg-[#f6f8fa] overflow-hidden" inert>
      <div className="bg-[#0b3d5c] text-white px-4 pt-4 pb-3"><p className="text-sm font-semibold truncate">{project.name}</p><p className="text-xs text-white/75">Sample Mart</p></div>
      <div className="h-[560px] overflow-y-auto p-3">
        <div className="rounded-2xl bg-white border border-slate-100 p-3 flex flex-col gap-3.5">
          {form.map((f) => (
            <div key={f.id} className="flex flex-col gap-1.5">
              <span className="flex items-end justify-between gap-2"><span className="text-[13px] font-semibold text-slate-800 break-words min-w-0">{f.label}{f.req && !kindOf(f.t).auto && <span className="text-red-700"> *</span>}</span>{f.t === 'sn' && <span className={tool}><ScanLine className="w-3.5 h-3.5" aria-hidden />Scan</span>}</span>
              {f.t === 'name' ? <span className={full}>Sample Mart</span> : f.t === 'mid' ? <span className={full}>600000000000104</span> : f.t === 'branch' ? <span className={full}>Sample Branch</span> : f.t === 'phone' ? <span className={full}>012 000 104</span> : f.t === 'place' ? <span className={full}>Khan Tuol Kouk</span> : f.t === 'address' ? <span className={full}>No. 12, Street 271</span>
                : f.t === 'when' ? <span className={full}>When you submit</span> : f.t === 'sn' ? <span className={box}>Tap Scan, or type it</span>
                  : f.t === 'gps' ? <span className={`${tool} py-2.5`}><MapPin className="w-4 h-4" aria-hidden />Use my location</span> : f.t === 'sign' ? <span className={`${box} h-20 flex items-center justify-center gap-2 !border-dashed`}><PenLine className="w-4 h-4" aria-hidden />Sign here</span>
                    : f.t === 'photo' ? <span className="rounded-xl border border-dashed border-slate-300 bg-[#f9fbfd] text-[#0f5078] text-[13px] font-semibold py-3 flex items-center justify-center gap-2"><Camera className="w-4 h-4" aria-hidden />Add photo <span className="font-normal text-slate-500">(0/{f.max || 1})</span></span>
                      : f.t === 'check' ? (f.items || []).map((x, i) => <span key={i} className="flex flex-col gap-1"><span className="text-xs text-slate-700">{x}</span><Choice list={['OK', 'Not OK', 'N/A']} /></span>)
                        : f.t === 'yesno' ? <Choice list={['Yes', 'No']} /> : f.t === 'rate' ? <Choice list={['1', '2', '3', '4', '5']} /> : f.t === 'one' && (f.items || []).length <= 3 && (f.items || []).every((x) => x.length <= 12) ? <Choice list={f.items || []} />
                          : f.t === 'one' ? <span className={box}>Select…</span> : f.t === 'many' ? <span className="flex flex-wrap gap-1.5">{(f.items || []).map((x, i) => <span key={i} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700">{x}</span>)}</span>
                            : f.t === 'text' ? <span className={`${box} min-h-14`}>{f.req ? '' : 'Optional'}</span> : <span className={box}>{f.t === 'num' ? '0' : f.t === 'date' ? 'Select a date' : ''}</span>}
            </div>
          ))}
          {!form.length && <p className="py-16 text-center text-[13px] text-slate-400">Your fields show here</p>}
        </div>
        <div className="mt-3 rounded-2xl bg-[#0b3d5c] text-white text-sm font-semibold text-center py-3">Submit</div>
      </div>
    </div>
  </div>
);
