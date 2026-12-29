import React, { useEffect, useRef, useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import { BTN_GREEN, BTN_WHITE } from './TelegramLink';
import { linkSummary, summaryLinkCode, type SummarySettings } from '../services/telegramSummaryService';

const CHECK_MS = 4000, WAIT_MS = 15 * 60_000;
const LINK = 'px-2 py-2 text-xs font-medium text-[#155484] hover:underline cursor-pointer disabled:opacity-40';

interface Props { step: 'bot' | 'group'; bot: string; onDone: (s: SummarySettings) => void; onToast: (text: string) => void; onCancel?: () => void }

/** Send Summary: connect the bot that posts (its token), or link the group: with one message pasted in it (the Merchant Visit app receives it and tells the portal), or with the link of any message in it. */
export const SummaryBotLink: React.FC<Props> = ({ step, bot, onDone, onToast, onCancel }) => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');      // the message to paste in the group
  const [byLink, setByLink] = useState(false);     // the message link instead
  const done = useRef(onDone);
  done.current = onDone;
  const isBot = step === 'bot';

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await work(); } catch (x) { setError(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim()) void run(async () => {
      const s = await linkSummary(isBot ? { token: value } : { link: value });
      setValue('');
      onDone(s);
    });
  };
  const generate = () => void run(async () => {
    const { code } = await summaryLinkCode(true);
    setMessage(`/linkgroup@${bot} ${code}`);
  });
  const copy = () => navigator.clipboard.writeText(message).then(
    () => onToast('Copied. Paste it in your Telegram group.'),
    () => onToast('Could not copy. Please select the message and copy it.')
  );

  useEffect(() => {
    if (!message) return;
    const until = Date.now() + WAIT_MS;
    let timer = 0, stopped = false;
    const check = async () => {
      if (Date.now() > until) { setMessage(''); setError('No group was linked. Please generate a new link.'); return; }
      const r = document.hidden ? null : await summaryLinkCode(false).catch(() => null);   // no answer: asked again
      if (stopped) return;
      if (r && !r.waiting) {
        setMessage('');
        if (r.settings.linked) done.current(r.settings); else setError('This link is no longer valid. Please generate a new one.');
        return;
      }
      timer = window.setTimeout(check, CHECK_MS);
    };
    timer = window.setTimeout(check, CHECK_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [message]);

  const box = 'p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 text-xs text-slate-700 space-y-2.5';
  const problem = error && <div role="alert" className="text-amber-800">{error}</div>;
  if (!isBot && !byLink) return (
    <div className={box}>
      <p>{message ? `Copy this message and paste it in the group you want to link. @${bot} must be in the group.` : `Generate a link message, then paste it in your Telegram group. @${bot} must be in the group.`}</p>
      {message && <code className="block px-3 py-2 rounded-lg bg-white border border-sky-200 font-mono text-slate-900 break-all select-all">{message}</code>}
      <div className="flex flex-wrap items-center gap-2">
        {message ? (
          <button type="button" onClick={copy} className={BTN_GREEN}><Copy className="w-3.5 h-3.5" /><span>Copy</span></button>
        ) : (
          <button type="button" disabled={busy} onClick={generate} className={BTN_GREEN}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}<span>Generate Link</span></button>
        )}
        {(message || onCancel) && <button type="button" disabled={busy} onClick={() => (message ? setMessage('') : onCancel?.())} className={BTN_WHITE}>Cancel</button>}
        <button type="button" disabled={busy} onClick={() => { setMessage(''); setError(''); setByLink(true); }} className={LINK}>Use a message link instead</button>
      </div>
      {problem}
      {message && (
        <div role="status" className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Waiting for the group. Keep this window open.</span>
        </div>
      )}
    </div>
  );
  return (
    <form onSubmit={submit} className={box}>
      {isBot ? (
        <p>Paste the Bot Token of your Merchant Visit bot. In the app's Apps Script, open Project Settings, then Script Properties, and copy <b className="font-semibold">BOT_TOKEN</b>.</p>
      ) : (
        <ol className="list-decimal pl-4 space-y-1">
          <li>Make sure @{bot} is in the group.</li>
          <li>In the group, right-click any message (on a phone, tap it) and choose <b className="font-semibold">Copy Message Link</b>.</li>
          <li>Paste the link here.</li>
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input key={step} type={isBot ? 'password' : 'text'} aria-label={isBot ? 'Bot Token' : 'Message link'} placeholder={isBot ? 'Bot Token' : 'https://t.me/c/…'} value={value} onChange={(e) => setValue(e.target.value)}
          autoComplete={isBot ? 'new-password' : 'off'} spellCheck={false} className="h-[36px] flex-1 min-w-0 basis-56 px-3 rounded-lg bg-white border border-sky-200 text-slate-900 outline-none focus:border-[#155484] transition placeholder:text-slate-400" />
        <button type="submit" disabled={busy || !value.trim()} className={BTN_GREEN}>
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{isBot ? 'Connect Bot' : 'Link Group'}</span>
        </button>
        {isBot ? onCancel && <button type="button" disabled={busy} onClick={onCancel} className={BTN_WHITE}>Cancel</button>
          : <button type="button" disabled={busy} onClick={() => { setValue(''); setError(''); setByLink(false); }} className={BTN_WHITE}>Back</button>}
      </div>
      {problem || (isBot && <div className="text-[11px] text-slate-500">Saved in the database only. It is never shown again.</div>)}
    </form>
  );
};
