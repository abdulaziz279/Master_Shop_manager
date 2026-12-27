import React, { useEffect, useRef, useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { formatShortTime, getTimestampMs } from '../lib/crypto';
import type { ActiveOperator, ChatChannel, ChatMessage, Store } from '../types';

interface ChatViewProps {
  store: Store;
  messages: ChatMessage[];
  operator: ActiveOperator;
  currentUid: string;
  onSendMessage: (channel: ChatChannel, text: string) => Promise<void>;
}

const CHANNELS: Array<{ id: ChatChannel; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'stock', label: 'Stock Alerts' },
  { id: 'shift', label: 'Shift Handover' },
];

export const ChatView: React.FC<ChatViewProps> = ({
  store,
  messages,
  operator,
  currentUid,
  onSendMessage,
}) => {
  const [channel, setChannel] = useState<ChatChannel>('general');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const visible = messages.filter((m) => m.channel === channel);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visible.length, channel]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await onSendMessage(channel, clean);
      setText('');
    } finally {
      setSending(false);
    }
  };

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(store.syncKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-11rem)] lg:h-[calc(100vh-7.5rem)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          {CHANNELS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannel(ch.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                channel === ch.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void handleCopyKey()}
          className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300 hover:text-emerald-600 self-start sm:self-auto"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied ? 'Sync Key Copied' : `Live Sync: ${store.syncKey}`}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {visible.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No messages in {CHANNELS.find((c) => c.id === channel)?.label} yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
              Messages sync in real time to every cashier device connected with Live Sync Key {store.syncKey}.
            </p>
          </div>
        ) : (
          visible.map((msg) => {
            const mine = msg.senderUid === currentUid && msg.senderName === operator.name;
            return (
              <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1 px-1">
                  <span className="font-medium">{msg.senderName}</span>
                  <span>·</span>
                  <span className="capitalize">{msg.senderRole}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatShortTime(getTimestampMs(msg.createdAt, msg.createdAtMs))}
                  </span>
                </div>
                <div
                  className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                    mine
                      ? 'bg-emerald-600 text-white rounded-br-md'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-md'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => void handleSend(e)}
        className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
      >
        <input
          type="text"
          maxLength={800}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Message ${operator.role === 'cashier' ? 'team' : 'cashiers'} in ${channel}...`}
          className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          aria-label="Send message"
          className="h-11 px-4 rounded-xl bg-emerald-600 text-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-40 shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
