import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { BTN_GREEN, BTN_WHITE } from './TelegramLink';
import { linkSummary, type SummarySettings } from '../services/telegramSummaryService';

/** Send Summary: connect the bot that posts (its token), or link the group (the link of any message in it; this bot's messages go to the Merchant Visit app). */
export const SummaryBotLink: React.FC<{ step: 'bot' | 'group'; bot: string; onDone: (s: SummarySettings) => void; onCancel?: () => void }> = ({ step, bot, onDone, onCancel }) => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isBot = step === 'bot';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !value.trim()) return;
    setBusy(true);
    setError('');
    try {
      const s = await linkSummary(isBot ? { token: value } : { link: value });
      setValue('');
      onDone(s);
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 text-xs text-slate-700 space-y-2.5">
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
        {onCancel && <button type="button" disabled={busy} onClick={onCancel} className={BTN_WHITE}>Cancel</button>}
      </div>
      {error ? <div role="alert" className="text-amber-800">{error}</div> : isBot && <div className="text-[11px] text-slate-500">Saved in the database only. It is never shown again.</div>}
    </form>
  );
};
