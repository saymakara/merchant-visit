import React, { useEffect, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, HelpCircle, Link2, Loader2, Save, Send, Trash2, X } from 'lucide-react';
import type { AppSettings } from '../types';
import {
  DEFAULT_TELEGRAM_CHAT_ID,
  cleanBotToken,
  clearTelegramConnection,
  getTelegramMyChat,
  getTelegramWebhookConfig,
  saveTelegramMyChat,
  saveTelegramWebhookConfig,
  sendDeviceConfigTelegramAlert,
  telegramGroup,
  type TelegramChat,
} from '../utils/telegram';

export type TelegramSettings = Pick<AppSettings, 'telegramBotToken' | 'telegramChatId' | 'telegramWebhookUrl'>;

/** Keeps the settings in this browser for the alerts it sends. */
export const storeTelegramSettings = (t: TelegramSettings) =>
  saveTelegramWebhookConfig({ botToken: t.telegramBotToken, chatId: t.telegramChatId, configChatId: t.telegramChatId, webhookUrl: t.telegramWebhookUrl });

interface Props {
  /** always holds the values as typed now */
  draft: React.MutableRefObject<TelegramSettings | null>;
  /** the settings saved for every admin */
  saved: TelegramSettings;
  /** Saves the Telegram settings for every admin. */
  onSave: (patch: TelegramSettings) => void;
  onToast?: (text: string) => void;
}

const BTN_GREEN =
  'px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#eaf4f2] hover:bg-[#d5eae6] text-[#1d5c55] hover:text-[#144741] border border-[#c3e0da] hover:border-[#9fd0c7] cursor-pointer transition disabled:opacity-40 disabled:cursor-default whitespace-nowrap shadow-2xs inline-flex items-center justify-center gap-1.5';
const BTN_WHITE =
  'px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 cursor-pointer transition disabled:opacity-45 whitespace-nowrap inline-flex items-center justify-center gap-1.5';
const INPUT =
  'w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none bg-slate-50/80 border-slate-200 text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:bg-white focus:border-[#155484] transition';

const LINK_MINUTES = 30;   // the bot's message says the same (SQL 72)
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

/** Settings: the Telegram bot and its alert group. The group is linked with one message, as in Merchant Visit. */
export const TelegramBotCard: React.FC<Props> = ({ draft, saved, onSave, onToast }) => {
  const initial = getTelegramWebhookConfig();
  const [token, setToken] = useState(initial.botToken);
  const [chatId, setChatId] = useState(initial.configChatId);
  const [chat, setChat] = useState<TelegramChat | null>(null);
  const [link, setLink] = useState<{ bot: string; code: string; sent: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'link' | 'test'>('');
  const [showToken, setShowToken] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const run = useRef(0);   // the link attempt running now (0 after the page is closed)

  const toast = (t: string) => onToast?.(t);
  draft.current = { telegramBotToken: cleanBotToken(token), telegramChatId: chatId, telegramWebhookUrl: '' };   // no custom webhook: an old one is cleared
  const latestSave = useRef(onSave);   // a link can take minutes: never save with the page as it was at the start
  latestSave.current = onSave;
  const save = (next: Partial<TelegramSettings> = {}) => {
    const v = { ...draft.current!, ...next };
    storeTelegramSettings(v);
    latestSave.current(v);
  };

  // the settings arrive from the server, or another admin saves them
  useEffect(() => {
    if (typeof saved.telegramBotToken === 'string') setToken(saved.telegramBotToken);
    if (typeof saved.telegramChatId === 'string') setChatId(saved.telegramChatId);
  }, [saved.telegramBotToken, saved.telegramChatId]);

  // the name of the group linked now
  const savedToken = saved.telegramBotToken ?? initial.botToken;
  const savedChat = saved.telegramChatId ?? initial.configChatId;
  useEffect(() => {
    let alive = true;
    if (savedToken && savedChat) {
      void telegramGroup({ token: savedToken, chatId: savedChat }).then((r) => {
        if (alive && r.ok && r.chat) setChat(r.chat);
      });
    }
    return () => {
      alive = false;
    };
  }, [savedToken, savedChat]);

  useEffect(() => () => {
    run.current = 0;
  }, []);

  const stopLink = () => {
    run.current = 0;
    setLink(null);
    setBusy('');
  };

  const startLink = async (otherChat = false) => {
    const id = Date.now();
    run.current = id;
    setError('');
    setBusy('link');
    const code = newCode();
    const until = id + LINK_MINUTES * 60_000;
    let misses = 0;
    // the admin's own chat with the bot; before any group is linked it can be the chat that gets the alerts now
    let me = otherChat ? '' : getTelegramMyChat() || (/^\d+$/.test(chatId) ? chatId : '');
    let sent = false;
    while (run.current === id && Date.now() < until) {
      const r = await telegramGroup({ token, code });
      if (run.current !== id) return;
      if (r.ok && r.chat) {
        setChatId(r.chat.id);
        setChat(r.chat);
        setByHand(false);
        save({ telegramChatId: r.chat.id });
        stopLink();
        toast(`Linked to "${r.chat.title}".`);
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
        stopLink();
        setError(`@${r.botUsername} is already used by another system, for example the Merchant Visit app. Create a separate bot with @BotFather and paste its token here.`);
        return;
      } else if (++misses >= 3 || r.fatal) {
        stopLink();
        setError(r.error || 'Could not reach Telegram. Please try again.');
        return;
      }
      await new Promise((done) => setTimeout(done, 3000));
    }
    if (run.current === id) {
      stopLink();
      setError('The link message expired. Click Generate Link for a new one.');
    }
  };

  const copy = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast('Copied. Paste it in your Telegram group.'),
      () => toast('Could not copy. Please select the message and copy it.')
    );

  const isDefault = !chatId || chatId === DEFAULT_TELEGRAM_CHAT_ID;
  const isPrivate = !!chatId && !chatId.startsWith('-');
  const message = link ? `/linkgroup@${link.bot} ${link.code}` : '';

  return (
    <div className="surface-card p-5 rounded-2xl shadow-xs border border-slate-200/80 space-y-4">
      <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
        <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 border border-sky-100 flex items-center justify-center shrink-0">
          <Send className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-zinc-900">Telegram Bot</h3>
          <p className="text-[11px] text-slate-500">Bot and the group that receives alerts</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="tg-token" className="text-[12px] font-semibold text-slate-700">Bot Token</label>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#155484] hover:text-[#002F4A] hover:underline cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{showGuide ? 'Hide guide' : 'Token guide'}</span>
          </button>
        </div>
        {showGuide && (
          <ol className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 list-decimal list-inside space-y-1 text-[11.5px] leading-relaxed text-slate-700">
            <li>Open @BotFather in Telegram and send /mybots.</li>
            <li>Select your bot and tap API Token.</li>
            <li>Copy the token and paste it below.</li>
          </ol>
        )}
        <div className="relative">
          <input
            id="tg-token"
            type={showToken ? 'text' : 'password'}
            autoComplete="off"
            value={token}
            onChange={(e) => {
              stopLink();
              setToken(e.target.value);
            }}
            placeholder="Paste @BotFather token"
            className={`${INPUT} pr-9`}
          />
          <button
            type="button"
            onClick={() => setShowToken((v) => !v)}
            title={showToken ? 'Hide Bot Token' : 'Show Bot Token'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[12px] font-semibold text-slate-700">Alert Group</div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border bg-slate-50/80 border-slate-200">
          <div className="min-w-0 flex-1 basis-48">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {chat?.title || (isDefault ? 'Default staff group' : isPrivate ? 'Private chat' : 'Group linked')}
            </div>
            <div className={`text-[11px] ${isPrivate ? 'text-amber-700' : 'text-slate-500'}`}>
              {isPrivate ? 'This is one person, not a group. Link a group so the team gets the alerts.' : isDefault ? 'No group linked yet' : 'Alerts are posted here'}
            </div>
          </div>
          <button type="button" disabled={!token.trim() || busy !== ''} onClick={() => void startLink()} className={BTN_GREEN}>
            {busy === 'link' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>Generate Link</span>
          </button>
        </div>

        {link && (
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 text-xs text-slate-700 space-y-2.5">
            <div>
              {link.sent
                ? `Sent to your chat with @${link.bot}. Copy it there and paste it in the group you want to link.`
                : `Open @${link.bot} and press Start. The bot then sends you this message to paste in the group.`}
            </div>
            <code className="block px-3 py-2 rounded-lg bg-white border border-sky-200 font-mono text-slate-900 break-all select-all">{message}</code>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://t.me/${link.bot}${link.sent ? '' : `?start=${link.code}`}`}
                target="_blank"
                rel="noopener noreferrer"
                className={BTN_WHITE}
              >
                <Send className="w-3.5 h-3.5 text-slate-500" />
                <span>Open Bot</span>
              </a>
              <button type="button" onClick={() => copy(message)} className={BTN_WHITE}>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy</span>
              </button>
              {link.sent && (
                <button type="button" onClick={() => void startLink(true)} className="px-2 py-2 text-xs font-medium text-[#155484] hover:underline cursor-pointer">
                  Use another chat
                </button>
              )}
              <button type="button" onClick={stopLink} className="px-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer">
                Cancel
              </button>
            </div>
            <div role="status" className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Waiting for the group. The bot must be in it. Keep this page open.</span>
            </div>
          </div>
        )}
        {error && <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">{error}</div>}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-400">Used when a branch has no Telegram group of its own.</p>
          <button type="button" onClick={() => setByHand((v) => !v)} className="text-[11px] font-medium text-[#155484] hover:underline cursor-pointer">
            {byHand ? 'Hide ID' : 'Enter ID by hand'}
          </button>
        </div>
        {byHand && (
          <div className="relative">
            <input
              type="text"
              aria-label="Group Chat ID"
              value={chatId}
              onChange={(e) => {
                setChatId(e.target.value.trim());
                setChat(null);
              }}
              placeholder="-100..."
              className={`${INPUT} pr-9`}
            />
            {chatId && (
              <button
                type="button"
                title="Clear group ID"
                onClick={() => {
                  setChatId('');
                  setChat(null);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              save();
              toast('Telegram bot settings saved.');
            }}
            className={BTN_GREEN}
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            disabled={busy !== '' || !token.trim()}
            onClick={async () => {
              storeTelegramSettings(draft.current!);
              setBusy('test');
              const res = await sendDeviceConfigTelegramAlert({
                serial: 'SN-TEST-0001',
                type: 'POS Terminal',
                model: 'Wizar POS Q2 Pro',
                mid: '200000000012345',
                tid: 'TID-10001',
                merchantName: 'Test Merchant (Default Group)',
                branchId: '100',
                branchName: 'Head Office',
                staff: 'Assigned POS Officer',
                actor: 'System Admin',
              });
              setBusy('');
              if (res.ok && res.resolvedChatId && res.resolvedChatId !== chatId) setChatId(res.resolvedChatId);
              toast(res.ok ? 'Test alert sent. Check your Telegram.' : `Telegram alert failed: ${res.error || 'check the Bot Token and the group.'}`);
            }}
            className={BTN_WHITE}
          >
            <Send className="w-3.5 h-3.5 text-slate-500" />
            <span>{busy === 'test' ? 'Sending…' : 'Send Test'}</span>
          </button>
        </div>
        {(token || chatId) && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-3 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer transition inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Disconnect</span>
          </button>
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div role="dialog" aria-label="Disconnect Telegram" className="modal-glide w-full max-w-md rounded-2xl border p-6 shadow-2xl bg-white border-slate-200 text-slate-900 space-y-4">
            <h3 className="text-base font-black text-zinc-900">Disconnect Telegram?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This removes the Bot Token and the alert group. Alerts stop until a bot is connected again; they are still kept in the audit history.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className={BTN_WHITE}>Cancel</button>
              <button
                type="button"
                onClick={() => {
                  stopLink();
                  setToken('');
                  setChatId('');
                  setChat(null);
                  setError('');
                  clearTelegramConnection();
                  onSave({ telegramBotToken: '', telegramChatId: '', telegramWebhookUrl: '' });
                  setConfirmDelete(false);
                  toast('Telegram disconnected.');
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
