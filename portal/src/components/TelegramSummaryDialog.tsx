import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Copy, Download, Link2, Loader2, Save, Search, Send, X } from 'lucide-react';
import { ToggleSwitch } from './ToggleSwitch';
import { BTN_GREEN, BTN_WHITE, TelegramLinkPanel, useTelegramLink } from './TelegramLink';
import { getTelegramWebhookConfig } from '../utils/telegram';
import {
  loadSummaryPage, previewSummary, saveSummarySettings, sendSummary, sendSummaryFile, summaryFile,
  type SummaryKind, type SummaryPage, type SummaryPost, type SummaryPreview, type SummaryQuery, type SummaryScope, type SummarySettings,
} from '../services/telegramSummaryService';

/** (28 Dec 2026) Performance Report > Send Summary (Super Admin): post the results to a Telegram group by hand, or set the automatic Zone-Lead summary. */

const day = (iso: string, add: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
};
type Period = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
const PERIODS: [Period, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 Days'], ['month', 'This Month'], ['custom', 'Custom']];
const SCOPES: [SummaryScope, string][] = [['all', 'All Staff'], ['teams', 'Zone-Lead'], ['branches', 'Branch'], ['staff', 'Staff']];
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
  const [find, setFind] = useState('');
  const [view, setView] = useState<{ q: string; data?: SummaryPreview; error?: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'test' | 'save' | 'file'>('');
  const [excel, setExcel] = useState(false);
  const [retry, setRetry] = useState<{ q: SummaryQuery; key: string } | null>(null);   // the message is posted, its Excel file is not
  const sendKey = useRef('');
  // automatic
  const [draft, setDraft] = useState<SummarySettings | null>(null);

  const canExcel = page?.settings.excel !== undefined;   // the database has SQL 84
  const settle = (settings: SummarySettings) => setPage((p) => (p ? { ...p, settings } : p));
  useEffect(() => {
    let alive = true;
    loadSummaryPage().then(
      (p) => {
        if (!alive) return;
        setPage(p);
        setDraft(p.settings);
        setFrom(p.today);
        setTo(p.today);
      },
      (e) => alive && setError(message(e))
    );
    return () => {
      alive = false;
    };
  }, []);

  const linker = useTelegramLink({
    purpose: 'summary',
    onError: setError,
    onLinked: (chat) =>
      void saveSummarySettings({ chat_id: chat.id, chat_title: chat.title }).then(
        (s) => {
          settle(s);
          onToast(`Linked to "${chat.title}".`);
        },
        (e) => setError(message(e))
      ),
  });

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
    return { kind, from: a, to: b, scope, ids: scope === 'all' ? [] : picked[scope], names };
  }, [page, period, from, to, scope, picked, names]);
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

  const options = useMemo(() => {
    const m = new Map<string, { id: string; name: string; sub: string; n: number }>();
    for (const s of page?.staff || []) {
      const id = scope === 'teams' ? s.lead : scope === 'branches' ? s.branch : s.id;
      if (!id) continue;
      const o = m.get(id);
      if (o) o.n++;
      else m.set(id, { id, name: scope === 'teams' ? s.lead_name || id : scope === 'branches' ? s.branch : s.name, sub: scope === 'staff' ? s.branch : '', n: 1 });
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  }, [page, scope]);
  const shown = useMemo(() => {
    const f = find.trim().toLowerCase();
    return f ? options.filter((o) => `${o.name} ${o.sub} ${o.id}`.toLowerCase().includes(f)) : options;
  }, [options, find]);
  const chosen = new Set(picked[scope]);
  const pick = (ids: string[]) => setPicked((p) => ({ ...p, [scope]: ids }));
  const toggle = (id: string) => pick(chosen.has(id) ? picked[scope].filter((x) => x !== id) : [...picked[scope], id]);
  const allShown = shown.length > 0 && shown.every((o) => chosen.has(o.id));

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
      const s = await saveSummarySettings({ active: next.active, time: next.time, days: next.days, report_day: next.report_day, names: next.names, ...(canExcel ? { excel: next.excel } : {}) });
      settle(s);
      setDraft(s);
      onToast(patch.active === undefined ? 'Settings saved.' : s.active ? 'Automatic summary is on.' : 'Automatic summary is off.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const settings = page?.settings;
  const linked = !!settings?.linked;
  const changed = !!draft && !!settings && (['time', 'report_day', 'names', 'excel'].some((k) => (draft as any)[k] !== (settings as any)[k]) || draft.days.join() !== settings.days.join());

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
                    <div className="text-xs font-semibold text-slate-900 truncate">{linked ? settings!.group || 'Group linked' : 'No group linked yet'}</div>
                    <div className="text-[11px] text-slate-500">{linked ? 'Summaries are posted here' : page.bot ? 'Link the group that receives the summary' : 'Set up the Telegram Bot in Settings first'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                  {linked && (
                    <button type="button" disabled={!!busy || linker.linking} onClick={() => void post(true)} className={BTN_WHITE}>
                      <span>{busy === 'test' ? 'Sending…' : 'Send Test'}</span>
                    </button>
                  )}
                  <button type="button" disabled={!page.bot || !!busy || linker.linking} className={linked ? BTN_WHITE : BTN_GREEN}
                    onClick={() => { setError(''); void linker.start(getTelegramWebhookConfig().botToken); }}>
                    {linker.linking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                    <span>{linked ? 'Change Group' : 'Generate Link'}</span>
                  </button>
                  </div>
                </div>
                {linker.link && <TelegramLinkPanel link={linker.link} onToast={onToast} onCancel={linker.stop} onOtherChat={() => void linker.start(getTelegramWebhookConfig().botToken, true)} />}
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
                        {SCOPES.map(([id, t]) => <button key={id} type="button" aria-pressed={scope === id} onClick={() => { setScope(id); setFind(''); }} className={chip(scope === id)}>{t}</button>)}
                      </div>
                      {scope === 'all' ? (
                        <p className="text-[11.5px] text-slate-500">All {page.staff.length} staff, listed by Zone-Lead.</p>
                      ) : (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="flex items-center gap-2 px-2.5 py-2 border-b border-slate-100 bg-slate-50/60">
                            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <input aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" className="flex-1 min-w-0 bg-transparent text-xs font-normal outline-none placeholder:text-slate-400" />
                            <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">{picked[scope].length} selected</span>
                            <button type="button" className="text-[11px] font-medium text-[#155484] hover:underline cursor-pointer whitespace-nowrap"
                              onClick={() => { const s = new Set(shown.map((o) => o.id)); pick(allShown ? picked[scope].filter((x) => !s.has(x)) : [...new Set([...picked[scope], ...s])]); }}>
                              {allShown ? 'Clear' : 'Select All'}
                            </button>
                          </div>
                          <div className="max-h-56 overflow-y-auto py-1">
                            {shown.map((o) => (
                              <label key={o.id} className="flex items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer">
                                <input type="checkbox" checked={chosen.has(o.id)} onChange={() => toggle(o.id)} className="w-3.5 h-3.5 accent-[#1d5c55]" />
                                <span className="flex-1 min-w-0 truncate text-slate-800">{o.name}</span>
                                <span className="text-[11px] text-slate-500 truncate max-w-[45%]">{o.sub || `${o.n} staff`}</span>
                              </label>
                            ))}
                            {!shown.length && <div className="px-3 py-3 text-xs text-slate-500">Nothing found</div>}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className={LABEL}>Show staff names</div>
                        <div className="text-[11.5px] text-slate-500">Off: totals only</div>
                      </div>
                      <ToggleSwitch checked={names} onChange={setNames} label="Show staff names" />
                    </div>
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
                          <div className={LABEL}>Zone-Lead summary</div>
                          <div className="text-[11.5px] text-slate-500">{settings!.active ? 'On: one post on each selected day' : 'Off: nothing is posted automatically'}</div>
                        </div>
                        <ToggleSwitch checked={settings!.active} disabled={!!busy || (!linked && !settings!.active)} onChange={(active) => void save({ active })} label="Automatic Zone-Lead summary" />
                      </div>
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
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className={LABEL}>Show staff names</div>
                          <div className="text-[11.5px] text-slate-500">Off: totals of each Zone-Lead only</div>
                        </div>
                        <ToggleSwitch checked={draft.names} onChange={(v) => setDraft({ ...draft, names: v })} label="Show staff names" />
                      </div>
                      {canExcel && (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className={LABEL}>Attach Excel</div>
                            <div className="text-[11.5px] text-slate-500">{draft.names ? 'Summary, staff KPI and activities' : 'Summary only, without staff names'}</div>
                          </div>
                          <ToggleSwitch checked={!!draft.excel} onChange={(v) => setDraft({ ...draft, excel: v })} label="Attach Excel" />
                        </div>
                      )}
                    </div>
                    <div className="space-y-2 min-w-0">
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
                )
              )}
            </>
          )}
        </div>

        {page && (
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-100 bg-white">
            {tab === 'auto' ? (
              <button type="button" disabled={!changed || !!busy || !draft?.days.length} onClick={() => void save({})} className={BTN_GREEN}>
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
