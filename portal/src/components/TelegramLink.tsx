import React, { useEffect, useRef, useState } from 'react';
import { Copy, Loader2, Send } from 'lucide-react';
import { getTelegramMyChat, saveTelegramMyChat, telegramGroup, type TelegramChat } from '../utils/telegram';

/** Linking a Telegram group with one message ("Generate Link"): used by the alert group and by the performance summary group. */

export const BTN_GREEN =
  'px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#eaf4f2] hover:bg-[#d5eae6] text-[#1d5c55] hover:text-[#144741] border border-[#c3e0da] hover:border-[#9fd0c7] cursor-pointer transition disabled:opacity-40 disabled:cursor-default whitespace-nowrap shadow-2xs inline-flex items-center justify-center gap-1.5';
export const BTN_WHITE =
  'px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 cursor-pointer transition disabled:opacity-45 whitespace-nowrap inline-flex items-center justify-center gap-1.5';

const LINK_MINUTES = 30;   // the bot's message says the same (SQL 72)
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

export interface TelegramLinkState { bot: string; code: string; sent: boolean }

export function useTelegramLink(o: { onLinked: (chat: TelegramChat) => void; onError: (text: string) => void; knownChat?: string; purpose?: 'summary' }) {
  const [link, setLink] = useState<TelegramLinkState | null>(null);
  const [linking, setLinking] = useState(false);
  const run = useRef(0);   // the link attempt running now (0 after the page is closed)
  const latest = useRef(o);   // a link can take minutes: never answer with the page as it was at the start
  latest.current = o;

  useEffect(() => () => {
    run.current = 0;
  }, []);

  const stop = () => {
    run.current = 0;
    setLink(null);
    setLinking(false);
  };

  const start = async (token: string, otherChat = false) => {
    const id = Date.now();
    run.current = id;
    setLinking(true);
    const code = newCode();
    const until = id + LINK_MINUTES * 60_000;
    const purpose = latest.current.purpose;
    let misses = 0;
    let me = otherChat ? '' : getTelegramMyChat() || latest.current.knownChat || '';   // the admin's own chat with the bot
    let sent = false;
    while (run.current === id && Date.now() < until) {
      const r = await telegramGroup({ token, code, purpose });
      if (run.current !== id) return;
      if (r.ok && r.chat) {
        stop();
        latest.current.onLinked(r.chat);
        return;
      }
      if (r.ok) {
        misses = 0;
        if (r.me) me = r.me.id;
        if (me && !sent) {
          sent = !!(await telegramGroup({ token, code, sendTo: me })).sent;
          if (run.current !== id) return;
          if (sent) saveTelegramMyChat(me);
          else me = '';   // the bot may not write there: ask for Start
        }
        setLink({ bot: r.botUsername, code, sent });
      } else if (r.busy) {
        stop();
        latest.current.onError(`@${r.botUsername} is already used by another system, for example the Merchant Visit app. Create a separate bot with @BotFather and paste its token here.`);
        return;
      } else if (++misses >= 3 || r.fatal) {
        stop();
        latest.current.onError(r.error || 'Could not reach Telegram. Please try again.');
        return;
      }
      await new Promise((done) => setTimeout(done, 3000));
    }
    if (run.current === id) {
      stop();
      latest.current.onError('The link message expired. Click Generate Link for a new one.');
    }
  };

  return { link, linking, start, stop };
}

export const TelegramLinkPanel: React.FC<{ link: TelegramLinkState; onOtherChat: () => void; onCancel: () => void; onToast: (text: string) => void }> = ({ link, onOtherChat, onCancel, onToast }) => {
  const message = `/linkgroup@${link.bot} ${link.code}`;
  const copy = () =>
    void navigator.clipboard?.writeText(message).then(
      () => onToast('Copied. Paste it in your Telegram group.'),
      () => onToast('Could not copy. Please select the message and copy it.')
    );
  return (
    <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 text-xs text-slate-700 space-y-2.5">
      <div>
        {link.sent
          ? `Sent to your chat with @${link.bot}. Copy it there and paste it in the group you want to link.`
          : `Open @${link.bot} and press Start. The bot then sends you this message to paste in the group.`}
      </div>
      <code className="block px-3 py-2 rounded-lg bg-white border border-sky-200 font-mono text-slate-900 break-all select-all">{message}</code>
      <div className="flex flex-wrap items-center gap-2">
        <a href={`https://t.me/${link.bot}${link.sent ? '' : `?start=${link.code}`}`} target="_blank" rel="noopener noreferrer" className={BTN_WHITE}>
          <Send className="w-3.5 h-3.5 text-slate-500" />
          <span>Open Bot</span>
        </a>
        <button type="button" onClick={copy} className={BTN_WHITE}>
          <Copy className="w-3.5 h-3.5 text-slate-500" />
          <span>Copy</span>
        </button>
        {link.sent && (
          <button type="button" onClick={onOtherChat} className="px-2 py-2 text-xs font-medium text-[#155484] hover:underline cursor-pointer">
            Use another chat
          </button>
        )}
        <button type="button" onClick={onCancel} className="px-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer">
          Cancel
        </button>
      </div>
      <div role="status" className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>Waiting for the group. The bot must be in it. Keep this page open.</span>
      </div>
    </div>
  );
};
