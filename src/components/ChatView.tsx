import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  FileText,
  Film,
  Loader2,
  Paperclip,
  Play,
  Plus,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { formatShortTime, getTimestampMs } from '../lib/crypto';
import {
  formatBytes,
  MAX_ATTACHMENTS_PER_MESSAGE,
  prepareAttachment,
  type PreparedAttachment,
} from '../lib/chatMedia';
import { loadChatAttachmentBlobUrl } from '../lib/storeService';
import type { ActiveOperator, ChatAttachment, ChatChannel, ChatMessage, Store } from '../types';
import { MediaPreviewModal, type PreviewItem } from './MediaPreviewModal';

interface ChatViewProps {
  store: Store;
  messages: ChatMessage[];
  operator: ActiveOperator;
  currentUid: string;
  onSendMessage: (
    channel: ChatChannel,
    text: string,
    preparedFiles: PreparedAttachment[],
    onProgress: (percent: number) => void
  ) => Promise<void>;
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
  const [staged, setStaged] = useState<PreparedAttachment[]>([]);
  const [processingFiles, setProcessingFiles] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [attachError, setAttachError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewState, setPreviewState] = useState<{
    items: PreviewItem[];
    index: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const stagedRef = useRef<PreparedAttachment[]>([]);
  stagedRef.current = staged;

  const visible = messages.filter((m) => m.channel === channel);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visible.length, channel]);

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => URL.revokeObjectURL(item.localUrl));
    };
  }, []);

  const addFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    setAttachError('');

    const remaining = MAX_ATTACHMENTS_PER_MESSAGE - staged.length;
    if (remaining <= 0) {
      setAttachError(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
      return;
    }

    const slice = incoming.slice(0, remaining);
    if (incoming.length > remaining) {
      setAttachError(`Only the first ${remaining} files were added (limit ${MAX_ATTACHMENTS_PER_MESSAGE} per message).`);
    }

    setProcessingFiles(true);
    const prepared: PreparedAttachment[] = [];
    const errors: string[] = [];

    for (const file of slice) {
      try {
        const item = await prepareAttachment(file);
        prepared.push(item);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not attach "${file.name}".`);
      }
    }

    if (prepared.length > 0) {
      setStaged((prev) => [...prev, ...prepared]);
    }
    if (errors.length > 0) {
      setAttachError(errors[0]);
    }
    setProcessingFiles(false);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void addFiles(e.target.files);
    }
    e.target.value = '';
  };

  const removeStaged = (id: string) => {
    setStaged((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.localUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const openStagedPreview = (idx: number) => {
    const items: PreviewItem[] = staged.map((s) => ({
      id: s.id,
      name: s.name,
      mimeType: s.mimeType,
      kind: s.kind,
      size: s.size,
      thumbDataUrl: s.thumbDataUrl,
      url: s.localUrl,
    }));
    setPreviewState({ items, index: idx });
  };

  const openMessagePreview = (msg: ChatMessage, attachments: ChatAttachment[], idx: number) => {
    const items: PreviewItem[] = attachments.map((att) => ({
      id: att.id,
      name: att.name,
      mimeType: att.mimeType,
      kind: att.kind,
      size: att.size,
      thumbDataUrl: att.thumbDataUrl,
      loadUrl: () => loadChatAttachmentBlobUrl(store.id, msg.id, att),
    }));
    setPreviewState({ items, index: idx });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if ((!clean && staged.length === 0) || sending || processingFiles) return;
    setSending(true);
    setUploadProgress(staged.length > 0 ? 5 : 0);
    setAttachError('');
    try {
      await onSendMessage(channel, clean, staged, (pct) => setUploadProgress(pct));
      staged.forEach((item) => URL.revokeObjectURL(item.localUrl));
      setStaged([]);
      setText('');
      setUploadProgress(0);
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'Failed to send message.');
      setUploadProgress(0);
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

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void addFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="relative flex flex-col h-[calc(100vh-11rem)] lg:h-[calc(100vh-7.5rem)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay */}
      {dragging && (
        <div className="absolute inset-0 z-30 bg-emerald-600/15 backdrop-blur-[2px] border-2 border-dashed border-emerald-500 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mb-2" />
          <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            Drop images, PDF receipts, or videos to attach
          </p>
        </div>
      )}

      {/* Channel Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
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

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
        {visible.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No messages in {CHANNELS.find((c) => c.id === channel)?.label} yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
              Send messages, PDF receipts, images, or videos synced in real time with Live Sync Key {store.syncKey}.
            </p>
          </div>
        ) : (
          visible.map((msg) => {
            const mine = msg.senderUid === currentUid && msg.senderName === operator.name;
            const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
            const isGrid = attachments.length > 1;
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
                  className={`max-w-[88%] sm:max-w-[70%] rounded-2xl overflow-hidden ${
                    mine
                      ? 'bg-emerald-600 text-white rounded-br-md'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-md'
                  }`}
                >
                  {attachments.length > 0 && (
                    <div
                      className={`p-2 ${isGrid ? 'grid grid-cols-2 gap-1.5' : 'flex flex-col gap-1.5'}`}
                    >
                      {attachments.map((att, idx) => {
                        if (att.kind === 'image') {
                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => openMessagePreview(msg, attachments, idx)}
                              className="group relative rounded-xl overflow-hidden bg-black/10 text-left focus:outline-none focus:ring-2 focus:ring-white/60"
                            >
                              {att.thumbDataUrl ? (
                                <img
                                  src={att.thumbDataUrl}
                                  alt={att.name}
                                  className={`w-full object-cover ${
                                    isGrid ? 'h-32 sm:h-36' : 'max-h-64 min-h-[120px] min-w-[180px]'
                                  } group-hover:opacity-90 transition-opacity`}
                                />
                              ) : (
                                <div className="h-32 w-48 flex items-center justify-center text-xs px-2 text-center">
                                  Tap to view image
                                </div>
                              )}
                              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1.5">
                                <p className="text-[10px] text-white truncate">{att.name}</p>
                              </div>
                            </button>
                          );
                        }

                        if (att.kind === 'video') {
                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => openMessagePreview(msg, attachments, idx)}
                              className="group relative rounded-xl overflow-hidden bg-slate-900 text-left focus:outline-none focus:ring-2 focus:ring-white/60"
                            >
                              {att.thumbDataUrl ? (
                                <img
                                  src={att.thumbDataUrl}
                                  alt={att.name}
                                  className={`w-full object-cover ${
                                    isGrid ? 'h-32 sm:h-36' : 'max-h-64 min-h-[130px] min-w-[200px]'
                                  } opacity-85 group-hover:opacity-100 transition-opacity`}
                                />
                              ) : (
                                <div className={`w-full ${isGrid ? 'h-32' : 'h-36 min-w-[200px]'} flex items-center justify-center bg-slate-900 text-slate-300`}>
                                  <Film className="w-8 h-8" />
                                </div>
                              )}
                              <span className="absolute inset-0 flex items-center justify-center">
                                <span className="w-11 h-11 rounded-full bg-black/65 text-white flex items-center justify-center border border-white/25 group-hover:scale-105 transition-transform">
                                  <Play className="w-5 h-5 fill-white ml-0.5" />
                                </span>
                              </span>
                              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5 flex items-center justify-between gap-2">
                                <p className="text-[10px] text-white truncate">{att.name}</p>
                                <span className="text-[9px] font-mono text-slate-200 shrink-0">
                                  {formatBytes(att.size)}
                                </span>
                              </div>
                            </button>
                          );
                        }

                        // PDF Document Card
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => openMessagePreview(msg, attachments, idx)}
                            className={`flex items-center gap-2.5 rounded-xl p-2.5 text-left transition-colors ${
                              mine
                                ? 'bg-white/15 hover:bg-white/25 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-900 dark:text-slate-100'
                            } ${isGrid ? 'col-span-2' : 'min-w-[220px]'}`}
                          >
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                mine ? 'bg-rose-500 text-white' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <FileText className="w-5 h-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold truncate">{att.name}</p>
                              <p className={`text-[10px] font-mono ${mine ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
                                PDF · {formatBytes(att.size)} · Tap to preview
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {msg.text && (
                    <div className={`px-3.5 text-sm leading-relaxed break-words ${attachments.length > 0 ? 'pb-2.5 pt-1' : 'py-2.5'}`}>
                      {msg.text}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Attachment Error Banner */}
      {attachError && (
        <div className="mx-3 mb-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{attachError}</span>
          <button
            type="button"
            onClick={() => setAttachError('')}
            aria-label="Dismiss error"
            className="shrink-0 p-0.5 hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload Progress */}
      {sending && staged.length > 0 && (
        <div className="mx-3 mb-2 space-y-1 shrink-0">
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
            <span>Uploading {staged.length} attachment{staged.length === 1 ? '' : 's'}…</span>
            <span className="font-mono tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-150"
              style={{ width: `${Math.max(5, uploadProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Pre-send Staging Preview Tray */}
      {staged.length > 0 && (
        <div className="px-3 pt-2.5 pb-1 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 shrink-0">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {staged.length} file{staged.length === 1 ? '' : 's'} selected · Tap any item to preview
            </span>
            {staged.length < MAX_ATTACHMENTS_PER_MESSAGE && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                Add more
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {staged.map((item, idx) => (
              <div
                key={item.id}
                className="relative w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shrink-0 group"
              >
                <button
                  type="button"
                  onClick={() => openStagedPreview(idx)}
                  className="w-full h-full flex flex-col items-center justify-center p-1 text-center"
                  title={`Preview ${item.name}`}
                >
                  {item.kind === 'image' && (
                    <img src={item.localUrl} alt={item.name} className="w-full h-full object-cover rounded-lg" />
                  )}
                  {item.kind === 'video' && (
                    <>
                      {item.thumbDataUrl ? (
                        <img src={item.thumbDataUrl} alt={item.name} className="w-full h-full object-cover rounded-lg opacity-85" />
                      ) : (
                        <Film className="w-6 h-6 text-sky-500" />
                      )}
                      <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <Play className="w-4 h-4 text-white fill-white drop-shadow" />
                      </span>
                    </>
                  )}
                  {item.kind === 'pdf' && (
                    <div className="flex flex-col items-center gap-1 px-1">
                      <FileText className="w-6 h-6 text-rose-500" />
                      <span className="text-[9px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-tight break-all">
                        {item.name}
                      </span>
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => removeStaged(item.id)}
                  disabled={sending}
                  aria-label={`Remove ${item.name}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-rose-600 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
                <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/65 text-[8px] font-mono text-white pointer-events-none">
                  {formatBytes(item.size)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,video/*"
          onChange={handleFileInput}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending || processingFiles}
          aria-label="Attach PDF receipts, images, or videos"
          title="Attach PDF receipts, images, or videos (multiple selection)"
          className="w-11 h-11 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors"
        >
          {processingFiles ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Paperclip className="w-4 h-4" />
          )}
        </button>
        <input
          type="text"
          maxLength={800}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            staged.length > 0
              ? 'Add a caption (optional)...'
              : `Message ${operator.role === 'cashier' ? 'team' : 'cashiers'} in ${channel}...`
          }
          className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 min-w-0"
        />
        <button
          type="submit"
          disabled={(!text.trim() && staged.length === 0) || sending || processingFiles}
          aria-label="Send message"
          className="h-11 px-4 rounded-xl bg-emerald-600 text-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-40 shrink-0"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      {/* Internal Multi-Media Preview Modal */}
      <MediaPreviewModal
        open={Boolean(previewState)}
        items={previewState?.items || []}
        initialIndex={previewState?.index || 0}
        onClose={() => setPreviewState(null)}
      />
    </div>
  );
};
