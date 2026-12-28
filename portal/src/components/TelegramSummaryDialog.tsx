import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Copy, Download, Loader2, Save, Send, X } from 'lucide-react';
import { ToggleSwitch } from './ToggleSwitch';
import { BTN_GREEN, BTN_WHITE } from './TelegramLink';
import { SummaryBotLink } from './SummaryBotLink';
import { SummaryMentions, SummaryPicker } from './SummaryPicker';
import {
  loadSummaryPage, previewSummary, saveSummarySettings, sendSummary, sendSummaryFile, summaryFile,
  type SummaryKind, type SummaryPage, type SummaryPost, type SummaryPreview, type SummaryQuery, type SummaryScope, type SummarySettings,
} from '../services/telegramSummaryService';

/** (28 Dec 2026) Performance Report > Send Summary (Super Admin): post the results to a Telegram group by hand, or set the automatic summary. */

const day = (iso: string, add: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
};
type Period = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
const PERIODS: [Period, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 Days'], ['month', 'This Month'], ['custom', 'Custom']];
const SCOPES: [SummaryScope, string][] = [['all', 'All Staff'], ['teams', 'Zone-Lead'], ['branches', 'Branch'], ['staff', 'Staff']];
const AUTO: [NonNullable<SummarySettings['scope']>, string][] = [['all', 'All Zone-Leads'], ['teams', 'Zone-Lead'], ['branches', 'Branch']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIMES = Array.from({ length: 34 }, (_, i) => `${String(6 + (i >> 1)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const time12 = (t: string) => `${Number(t.slice(0, 2)) % 12 || 12}:${t.slice(3)} ${Number(t.slice(0, 2)) < 12 ? 'AM' : 'PM'}`;
const chip = (on: boolean) =>
  `px-3 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors whitespace-nowrap ${on ? 'bg-[#eaf4f2] text-[#1d5c55] border-[#c3e0da] font-semibold' : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/80 font-medium'}`;
const LABEL = 'text-[12px] font-semibold text-slate-700';
const FIELD = 'h-[34px] px-2.5 rounded-xl text-xs border bg-slate-50/80 border-slate-200 text-slate-900 outline-none focus:bg-white focus:border-[#155484] transition';
const STATE: Record<SummaryPost['state'], [string, string]> = {
  SENT: ['Sent', 'text-[#1d5c55]'], PENDING: ['Trying again', 'text-slate-600'], SENDING: ['Sending', 'text-slate-600'],
  FAILED: ['Not sent', 'text-amber-700'], UNSURE: ['Check the group', 'text-amber-700'],
};
const FILE: Record<string, string> = { SENT: 'With Excel', WAIT: 'Excel not sent yet', SENDING: 'Sending the Excel', FAILED: 'Excel not sent', UNSURE: 'Check the group for the Excel' };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The bot's text: only <b> is used; everything else is shown as plain text. */
const TelegramText: React.FC<{ text: string }> = ({ text }) => {
  const plain = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return (
    <>
      {text.split(/(<b>[\s\S]*?<\/b>)/).map((t, i) => (t.startsWith('<b>') ? <b key={i} className="font-semibold">{plain(t.slice(3, -4))}</b> : <React.Fragment key={i}>{plain(t)}</React.Fragment>))}
    </>
  );
};

export const TelegramSummaryDialog: React.FC<{ onClose: () => void; onToast: (text: string) => void }> = ({ onClose, onToast }) => {
  const [page, setPage] = useState<SummaryPage | null>(null);
  const [tab, setTab] = useState<'send' | 'auto'>('send');
  const [error, setError] = useState('');
  // send now
  const [period, setPeriod] = useState<Period>('today');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [scope, setScope] = useState<SummaryScope>('all');
  const [picked, setPicked] = useState<Record<SummaryScope, string[]>>({ all: [], teams: [], branches: [], staff: [] });
  const [names, setNames] = useState(true);
  const [cc, setCc] = useState<string[]>([]);   // Telegram names mentioned in this post
  const [view, setView] = useState<{ q: string; data?: SummaryPreview; error?: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'test' | 'save' | 'file'>('');
  const [excel, setExcel] = useState(false);
  const [retry, setRetry] = useState<{ q: SummaryQuery; key: string } | null>(null);   // the message is posted, its Excel file is not
  const [step, setStep] = useState<'bot' | 'group' | null>(null);   // changing the bot or the group
  const sendKey = useRef('');
  // automatic
  const [draft, setDraft] = useState<SummarySettings | null>(null);

  const canExcel = page?.settings.excel !== undefined;   // the database has SQL 84
  const canPick = page?.settings.scope !== undefined;   // the database has SQL 88
  const settle = (settings: SummarySettings) => setPage((p) => (p ? { ...p, settings } : p));
  useEffect(() => {
    let alive = true;
    loadSummaryPage().then(
      (p) => {
        if (!alive) return;
        setPage(p);
        // a Zone-Lead or branch that no longer has staff is left out of the selection
        const { scope: s, ids } = p.settings;
        setDraft(s && s !== 'all' ? { ...p.settings, ids: ids!.filter((id) => p.staff.some((x) => (s === 'teams' ? x.lead : x.branch) === id)) } : p.settings);
        setCc(p.settings.mentions || []);
        setFrom(p.today);
        setTo(p.today);
      },
      (e) => alive && setError(message(e))
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const query: SummaryQuery | null = useMemo(() => {
    if (!page) return null;
    const t = page.today;
    const [kind, a, b]: [SummaryKind, string, string] =
      period === 'today' ? ['day', t, t] : period === 'yesterday' ? ['day', day(t, -1), day(t, -1)] : period === 'week' ? ['week', day(t, -6), t]
        : period === 'month' ? ['month', `${t.slice(0, 8)}01`, t] : [from === to ? 'day' : 'custom', from, to];
    if (!a || !b || a > b || (scope !== 'all' && !picked[scope].length)) return null;
    return { kind, from: a, to: b, scope, ids: scope === 'all' ? [] : picked[scope], names, ...(cc.length ? { mentions: cc } : {}) };
  }, [page, period, from, to, scope, picked, names, cc]);
  const qText = query ? JSON.stringify(query) : '';

  useEffect(() => {
    setConfirm(false);
    sendKey.current = '';
    if (!query) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      previewSummary(query).then(
        (data) => alive && setView({ q: qText, data }),
        (e) => alive && setView({ q: qText, error: message(e) })
      );
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qText]);
  const ready = !!query && view?.q === qText;
  const data = ready ? view?.data : undefined;

  /** The Excel file of a message that is already posted. */
  const postFile = async (q: SummaryQuery, key: string) => {
    setRetry(null);
    try {
      const r = await sendSummaryFile(q, key);
      setPage((p) => (p ? { ...p, history: r.history } : p));
      if (r.state === 'SENT') return onToast(`Message and Excel sent to "${page?.settings.group || 'the group'}".`);
      setError(`The message was sent. ${r.error || 'The Excel file was not sent.'}`);
      if (r.state === 'FAILED') setRetry({ q, key });
    } catch (e) {
      setError(`The message was sent, but not the Excel file. ${message(e)}`);
      setRetry({ q, key });
    }
  };
  const again = async () => {
    if (busy || !retry) return;
    setBusy('send');
    setError('');
    await postFile(retry.q, retry.key);
    setBusy('');
  };
  const download = async () => {
    if (busy || !query) return;
    setBusy('file');
    setError('');
    try {
      const { name, blob } = await summaryFile(query);
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const post = async (test: boolean) => {
    if (busy || (!test && !query)) return;
    const file = !test && canExcel && excel;
    setRetry(null);
    setBusy(test ? 'test' : 'send');
    setError('');
    if (test || !sendKey.current) sendKey.current = crypto.randomUUID();
    try {
      const r = await sendSummary(test ? { test: true } : file ? { ...query!, excel: true } : query!, sendKey.current);
      setPage((p) => (p ? { ...p, history: r.history } : p));
      if (r.state === 'SENT' && file) await postFile(query!, sendKey.current);
      else if (r.state === 'SENT') onToast(test ? 'Test message sent. Check your Telegram group.' : `Sent to "${page?.settings.group || 'the group'}".`);
      else setError(`${r.sent ? `${r.sent} of ${r.parts} messages were sent. ` : ''}${r.error || 'The message was not sent.'}`);
      sendKey.current = '';
      setConfirm(false);
    } catch (e) {
      setError(message(e));   // the same click code is kept: trying again cannot post twice
    } finally {
      setBusy('');
    }
  };

  const save = async (patch: Partial<SummarySettings>) => {
    if (!draft || busy) return;
    const next = { ...draft, ...patch };
    setBusy('save');
    setError('');
    try {
      const s = await saveSummarySettings(patch.active === false ? { active: false } : { active: next.active, time: next.time, days: next.days, report_day: next.report_day, names: next.names, ...(canExcel ? { excel: next.excel } : {}), ...(canPick ? { scope: next.scope, ids: next.scope === 'all' ? [] : next.ids, mentions: next.mentions } : {}) });
      settle(s);
      setDraft(patch.active === false ? { ...draft, active: false } : s);
      if (patch.active !== false) setCc(s.mentions || []);
      onToast(patch.active === undefined ? 'Settings saved.' : s.active ? 'Automatic summary is on.' : 'Automatic summary is off.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const settings = page?.settings;
  const linked = !!settings?.linked;
  const changed = !!draft && !!settings && (['time', 'report_day', 'names', 'excel'].some((k) => (draft as any)[k] !== (settings as any)[k]) || draft.days.join() !== settings.days.join()
    || (canPick && (draft.scope !== settings.scope || [...draft.ids!].sort().join('|') !== [...settings.ids!].sort().join('|') || draft.mentions!.join() !== settings.mentions!.join())));
  const noOne = canPick && !!draft && draft.scope !== 'all' && !draft.ids!.length;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-xs" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Send Summary" className="modal-glide w-full max-w-5xl max-h-[94vh] sm:max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0b1f33]">Send Summary</h2>
            <p className="text-[11.5px] text-slate-500">KPI results to your Telegram group</p>
          </div>
          <div role="tablist" className="order-last sm:order-none w-full sm:w-auto grid grid-cols-2 sm:flex p-0.5 rounded-full bg-slate-100 border border-slate-200/80">
            {([['send', 'Send Now'], ['auto', 'Automatic']] as const).map(([id, t]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`px-4 py-1.5 rounded-full text-xs cursor-pointer transition-colors ${tab === id ? 'bg-white shadow-2xs text-[#0b1f33] font-semibold' : 'text-slate-600 hover:text-slate-900 font-medium'}`}>
                {t}
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} disabled={!!busy} aria-label="Close" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {!page ? (
            <div className="py-24 flex justify-center text-xs text-slate-500">
              {error ? <span role="alert">{error}</span> : <Loader2 className="w-5 h-5 animate-spin" aria-label="Loading" />}
            </div>
          ) : (
            <>
              <div className="px-4 sm:px-5 pt-4 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border bg-slate-50/80 border-slate-200">
                  <div className="min-w-0 flex-1 basis-44">
                    <div className="text-xs font-semibold text-slate-900 truncate">{linked ? settings!.group || 'Group linked' : settings!.bot ? 'No group linked yet' : 'No bot connected yet'}</div>
                    <div className="text-[11px] text-slate-500 truncate">{settings!.bot ? `Posted by @${settings!.bot}` : 'Connect the bot that posts the summary'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {linked && <button type="button" disabled={!!busy} onClick={() => void post(true)} className={BTN_WHITE}>{busy === 'test' ? 'Sending…' : 'Send Test'}</button>}
                    {linked && <button type="button" disabled={!!busy} onClick={() => setStep('group')} className={BTN_WHITE}>Change Group</button>}
                    {settings!.bot && <button type="button" disabled={!!busy} onClick={() => setStep('bot')} className={BTN_WHITE}>Change Bot</button>}
                  </div>
                </div>
                {(step || !linked) && (
                  <SummaryBotLink key={step || (settings!.bot ? 'group' : 'bot')} step={step || (settings!.bot ? 'group' : 'bot')} bot={settings!.bot || ''} onToast={onToast} onCancel={step ? () => setStep(null) : undefined}
                    onDone={(s) => {
                      settle(s);
                      setDraft((d) => (d ? { ...d, active: s.active } : d));
                      setStep(null);
                      setError('');
                      onToast(step === 'bot' || !settings!.bot ? `@${s.bot} is connected.` : `Linked to "${s.group}".`);
                    }} />
                )}
                {error && <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  {error}
                  {retry && <button type="button" disabled={!!busy} onClick={() => void again()} className="ml-2 font-semibold underline cursor-pointer">Send Excel Again</button>}
                </div>}
              </div>

              {tab === 'send' ? (
                <div className="grid md:grid-cols-2 gap-5 p-4 sm:p-5">
                  <div className="space-y-4 min-w-0">
                    <div className="space-y-2">
                      <div className={LABEL}>Period</div>
                      <div className="flex flex-wrap gap-1.5">
                        {PERIODS.map(([id, t]) => <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)} className={chip(period === id)}>{t}</button>)}
                      </div>
                      {period === 'custom' && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <input type="date" aria-label="From" value={from} max={page.today} onChange={(e) => setFrom(e.target.value)} className={`${FIELD} flex-1 min-w-0`} />
                          <span>to</span>
                          <input type="date" aria-label="To" value={to} min={from} max={page.today} onChange={(e) => setTo(e.target.value)} className={`${FIELD} flex-1 min-w-0`} />
                        </div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className={LABEL}>Who</div>
                      <div className="flex flex-wrap gap-1.5">
                        {SCOPES.map(([id, t]) => <button key={id} type="button" aria-pressed={scope === id} onClick={() => setScope(id)} className={chip(scope === id)}>{t}</button>)}
                      </div>
                      {scope === 'all' ? (
                        <p className="text-[11.5px] text-slate-500">All {page.staff.length} staff, listed by Zone-Lead.</p>
                      ) : (
                        <SummaryPicker key={scope} staff={page.staff} scope={scope} value={picked[scope]} onChange={(ids) => setPicked((p) => ({ ...p, [scope]: ids }))} />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className={LABEL}>Show staff names</div>
                        <div className="text-[11.5px] text-slate-500">Off: totals only</div>
                      </div>
                      <ToggleSwitch checked={names} onChange={setNames} label="Show staff names" />
                    </div>
                    {canPick && <SummaryMentions value={cc} onChange={setCc} />}
                    {canExcel && (
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className={LABEL}>Attach Excel</div>
                          <div className="text-[11.5px] text-slate-500">{names ? 'Summary, staff KPI and activities' : 'Summary only, without staff names'}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          {excel && (
                            <button type="button" disabled={!data || !!busy} onClick={() => void download()} className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#155484] hover:underline cursor-pointer disabled:opacity-50 whitespace-nowrap">
                              {busy === 'file' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />} View File
                            </button>
                          )}
                          <ToggleSwitch checked={excel} onChange={setExcel} label="Attach Excel" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={LABEL}>Preview</span>
                      {data && <span className="text-[11px] text-slate-500 tabular-nums">{data.texts.length > 1 ? `${data.texts.length} messages` : '1 message'}</span>}
                    </div>
                    <div className="rounded-xl bg-[#eef3f7] border border-slate-200 p-2.5 h-[340px] md:h-[400px] overflow-y-auto space-y-2" aria-live="polite" aria-busy={!!query && !ready}>
                      {!query ? (
                        <div className="h-full flex items-center justify-center text-xs text-slate-500">{scope !== 'all' && !picked[scope].length ? 'Select who to include' : 'Choose the dates'}</div>
                      ) : !ready ? (
                        <div className="h-full flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
                      ) : view?.error ? (
                        <div className="h-full flex items-center justify-center text-xs text-slate-600 text-center px-4">{view.error}</div>
                      ) : (
                        data?.texts.map((t, i) => (
                          <div key={i} className="rounded-xl rounded-tl-sm bg-white border border-slate-200/70 px-3 py-2.5 text-[12.5px] leading-[1.5] text-slate-800 whitespace-pre-wrap break-words"><TelegramText text={t} /></div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                draft && (
                  <div className="p-4 sm:p-5 grid md:grid-cols-2 gap-5">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className={LABEL}>Automatic summary</div>
                          <div className="text-[11.5px] text-slate-500">{settings!.active ? 'On: one post on each selected day' : 'Off: nothing is posted automatically'}</div>
                        </div>
                        <ToggleSwitch checked={settings!.active} disabled={!!busy || ((!linked || noOne) && !settings!.active)} onChange={(active) => void save({ active })} label="Automatic summary" />
                      </div>
                      {canPick && (
                        <div className="space-y-2">
                          <div className={LABEL}>Who</div>
                          <div className="flex flex-wrap gap-1.5">
                            {AUTO.map(([id, t]) => <button key={id} type="button" aria-pressed={draft.scope === id} onClick={() => draft.scope !== id && setDraft({ ...draft, scope: id, ids: settings!.scope === id ? settings!.ids : [] })} className={chip(draft.scope === id)}>{t}</button>)}
                          </div>
                          {draft.scope !== 'all' && <SummaryPicker key={draft.scope} staff={page.staff} scope={draft.scope!} value={draft.ids!} onChange={(ids) => setDraft({ ...draft, ids })} />}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1.5 block">
                          <span className={LABEL}>Time</span>
                          <span className="relative block">
                          <select value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} className={`${FIELD} appearance-none w-full pr-8 cursor-pointer`}>
                            {(TIMES.includes(draft.time) ? TIMES : [draft.time, ...TIMES]).map((t) => <option key={t} value={t}>{time12(t)}</option>)}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          </span>
                        </label>
                        <label className="space-y-1.5 block">
                          <span className={LABEL}>Results of</span>
                          <span className="relative block">
                          <select value={draft.report_day} onChange={(e) => setDraft({ ...draft, report_day: e.target.value as SummarySettings['report_day'] })} className={`${FIELD} appearance-none w-full pr-8 cursor-pointer`}>
                            <option value="today">The same day</option>
                            <option value="previous">The working day before</option>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          </span>
                        </label>
                      </div>
                      <div className="space-y-2">
                        <div className={LABEL}>Days</div>
                        <div className="grid grid-cols-7 gap-1.5">
                          {DAYS.map((t, i) => {
                            const on = draft.days.includes(i + 1);
                            return <button key={t} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== i + 1) : [...draft.days, i + 1].sort() })} className={`${chip(on)} !px-0 text-center`}>{t}</button>;
                          })}
                        </div>
                        <p className="text-[11.5px] text-slate-500">No post on public holidays.</p>
                      </div>
                    </div>
                    <div className="space-y-4 min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className={LABEL}>Show staff names</div>
                          <div className="text-[11.5px] text-slate-500">Off: totals only</div>
                        </div>
                        <ToggleSwitch checked={draft.names} onChange={(v) => setDraft({ ...draft, names: v })} label="Show staff names" />
                      </div>
                      {canPick && <SummaryMentions value={draft.mentions!} onChange={(mentions) => setDraft({ ...draft, mentions })} />}
                      {canExcel && (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className={LABEL}>Attach Excel</div>
                            <div className="text-[11.5px] text-slate-500">{draft.names ? 'Summary, staff KPI and activities' : 'Summary only, without staff names'}</div>
                          </div>
                          <ToggleSwitch checked={!!draft.excel} onChange={(v) => setDraft({ ...draft, excel: v })} label="Attach Excel" />
                        </div>
                      )}
                      <div className="space-y-2">
                      <div className={LABEL}>Recent posts</div>
                      {page.history.length ? (
                        <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                          {page.history.map((h) => (
                            <li key={h.key} className="px-3 py-2 text-xs">
                              <div className="flex items-center justify-between gap-3">
                                <span className="min-w-0 truncate text-slate-800">{h.title}</span>
                                <span className={`shrink-0 font-medium ${STATE[h.state][1]}`}>{STATE[h.state][0]}</span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {new Date(h.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' })} · {h.auto ? 'Automatic' : h.by || 'By hand'}
                                {h.error && h.state !== 'SENT' ? ` · ${h.error}` : ''}
                                {h.file && h.state === 'SENT' ? ` · ${FILE[h.file]}` : ''}
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="rounded-xl border border-slate-200 px-3 py-6 text-center text-xs text-slate-500">No posts yet</div>
                      )}
                      </div>
                    </div>
                  </div>
                )
              )}
            </>
          )}
        </div>

        {page && (
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-100 bg-white">
            {tab === 'auto' ? (
              <button type="button" disabled={!changed || !!busy || !draft?.days.length || noOne} onClick={() => void save({})} className={BTN_GREEN}>
                {busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save</span>
              </button>
            ) : confirm ? (
              <>
                <span className="mr-auto text-xs text-slate-700">Post {data && data.texts.length > 1 ? `${data.texts.length} messages` : 'this message'}{canExcel && excel ? ' and the Excel file' : ''} to "{settings!.group || 'the group'}"?</span>
                <button type="button" disabled={!!busy} onClick={() => setConfirm(false)} className={BTN_WHITE}>Cancel</button>
                <button type="button" disabled={!!busy || !data} onClick={() => void post(false)} className={BTN_GREEN}>
                  {busy === 'send' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{busy === 'send' ? 'Sending…' : 'Yes, Send'}</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" disabled={!data} className={BTN_WHITE}
                  onClick={() => void navigator.clipboard?.writeText(data!.texts.join('\n\n').replace(/<\/?b>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')).then(() => onToast('Copied.'), () => onToast('Could not copy.'))}>
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Copy</span>
                </button>
                <button type="button" disabled={!data || !linked || !!busy} title={linked ? undefined : 'Link a Telegram group first'} onClick={() => setConfirm(true)} className={BTN_GREEN}>
                  <Send className="w-3.5 h-3.5" />
                  <span>Send to Group</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
