import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import { formatBytes, triggerDownload } from '../lib/chatMedia';
import type { ChatAttachmentKind } from '../types';

export interface PreviewItem {
  id: string;
  name: string;
  mimeType: string;
  kind: ChatAttachmentKind;
  size: number;
  thumbDataUrl?: string;
  /** Ready-to-display local blob URL (staged uploads or cached attachments). */
  url?: string;
  /** Lazy loader for remote Firestore-chunked attachments. */
  loadUrl?: () => Promise<string>;
}

interface MediaPreviewModalProps {
  open: boolean;
  items: PreviewItem[];
  initialIndex: number;
  onClose: () => void;
}

export const MediaPreviewModal: React.FC<MediaPreviewModalProps> = ({
  open,
  items,
  initialIndex,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)));
      setErrorMsg('');
    }
  }, [open, initialIndex, items.length]);

  const current = items[index];
  const currentUrl = current ? current.url || resolvedUrls[current.id] || '' : '';

  useEffect(() => {
    if (!open || !current) return;
    if (current.url || resolvedUrls[current.id] || !current.loadUrl) {
      setErrorMsg('');
      return;
    }

    let cancelled = false;
    setLoadingId(current.id);
    setErrorMsg('');
    current
      .loadUrl()
      .then((url) => {
        if (cancelled) return;
        setResolvedUrls((prev) => ({ ...prev, [current.id]: url }));
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load attachment.');
      })
      .finally(() => {
        if (!cancelled) setLoadingId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [open, current, resolvedUrls, retryTick]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && items.length > 1) {
        setIndex((i) => (i - 1 + items.length) % items.length);
      }
      if (e.key === 'ArrowRight' && items.length > 1) {
        setIndex((i) => (i + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items.length, onClose]);

  if (!open || !current) return null;

  const isLoading = loadingId === current.id && !currentUrl;

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/95 backdrop-blur-sm flex flex-col text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${current.name}`}
    >
      {/* Top Toolbar */}
      <div className="h-14 px-3 sm:px-5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {current.kind === 'pdf' && <FileText className="w-4 h-4 text-rose-400 shrink-0" />}
          {current.kind === 'image' && <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />}
          {current.kind === 'video' && <Film className="w-4 h-4 text-sky-400 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{current.name}</p>
            <p className="text-[11px] text-slate-400 font-mono">
              {current.kind.toUpperCase()} · {formatBytes(current.size)}
              {items.length > 1 ? ` · ${index + 1} / ${items.length}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {currentUrl && (
            <>
              {current.kind === 'pdf' && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Open</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => triggerDownload(currentUrl, current.name)}
                className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Viewer Surface */}
      <div className="flex-1 relative flex items-center justify-center p-3 sm:p-6 min-h-0 overflow-hidden">
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
            aria-label="Previous attachment"
            className="absolute left-2 sm:left-4 z-10 w-10 h-10 rounded-full bg-slate-900/80 border border-white/15 hover:bg-slate-800 flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {isLoading ? (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            {current.thumbDataUrl && (
              <img
                src={current.thumbDataUrl}
                alt={current.name}
                className="max-h-[45vh] max-w-[80vw] rounded-xl opacity-50 object-contain"
              />
            )}
            <div className="inline-flex items-center gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading full {current.kind === 'pdf' ? 'document' : current.kind}…
            </div>
          </div>
        ) : errorMsg ? (
          <div className="max-w-sm text-center p-6 rounded-2xl bg-slate-900 border border-white/10">
            <p className="text-sm font-medium text-rose-400 mb-2">Unable to load preview</p>
            <p className="text-xs text-slate-300 mb-4">{errorMsg}</p>
            {current.loadUrl && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setRetryTick((t) => t + 1);
                }}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white transition-colors"
              >
                Retry Loading
              </button>
            )}
          </div>
        ) : currentUrl ? (
          current.kind === 'image' ? (
            <img
              src={currentUrl}
              alt={current.name}
              className="max-h-full max-w-full rounded-xl object-contain select-none"
            />
          ) : current.kind === 'video' ? (
            <video
              key={current.id}
              src={currentUrl}
              controls
              playsInline
              autoPlay
              className="max-h-full max-w-full rounded-xl bg-black"
            />
          ) : (
            <div className="w-full max-w-4xl h-full flex flex-col gap-2 min-h-0">
              <object
                key={current.id}
                data={currentUrl}
                type="application/pdf"
                className="w-full flex-1 min-h-0 rounded-xl bg-white border border-white/15"
              >
                <iframe
                  src={currentUrl}
                  title={current.name}
                  className="w-full h-full min-h-[55vh] rounded-xl bg-white"
                />
              </object>
              <p className="text-center text-[11px] text-slate-400 shrink-0">
                If your mobile browser doesn&apos;t scroll the embedded PDF preview, tap{' '}
                <button
                  type="button"
                  onClick={() => triggerDownload(currentUrl, current.name)}
                  className="underline text-emerald-400 hover:text-emerald-300"
                >
                  Download
                </button>{' '}
                or Open above.
              </p>
            </div>
          )
        ) : null}

        {items.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % items.length)}
            aria-label="Next attachment"
            className="absolute right-2 sm:right-4 z-10 w-10 h-10 rounded-full bg-slate-900/80 border border-white/15 hover:bg-slate-800 flex items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Multi-Attachment Filmstrip */}
      {items.length > 1 && (
        <div className="px-4 py-3 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto shrink-0">
          {items.map((item, idx) => {
            const active = idx === index;
            const thumb = item.thumbDataUrl || (item.kind === 'image' ? item.url || resolvedUrls[item.id] : undefined);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setIndex(idx)}
                className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all flex items-center justify-center bg-slate-900 ${
                  active ? 'border-emerald-500 scale-105' : 'border-white/15 opacity-70 hover:opacity-100'
                }`}
                title={item.name}
              >
                {thumb ? (
                  <img src={thumb} alt={item.name} className="w-full h-full object-cover" />
                ) : item.kind === 'pdf' ? (
                  <FileText className="w-5 h-5 text-rose-400" />
                ) : (
                  <Film className="w-5 h-5 text-sky-400" />
                )}
                {item.kind === 'video' && (
                  <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 rounded bg-black/75 text-white">
                    VID
                  </span>
                )}
                {item.kind === 'pdf' && (
                  <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 rounded bg-rose-600 text-white">
                    PDF
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
