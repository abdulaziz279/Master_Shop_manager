import { generateId, sanitizeString } from './crypto';
import type { ChatAttachmentKind } from '../types';

export const MAX_ATTACHMENTS_PER_MESSAGE = 10;
export const CHUNK_CHAR_SIZE = 300_000; // ~225 KB binary per Firestore chunk doc (well under 1 MiB)
export const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_IMAGE_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB raw before compression

export interface PreparedAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: ChatAttachmentKind;
  size: number;
  blob: Blob;
  localUrl: string;
  thumbDataUrl?: string;
}

export function classifyFile(file: File): ChatAttachmentKind | null {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)) {
    return 'image';
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(name)) {
    return 'video';
  }
  return null;
}

export function inferMimeType(file: File, kind: ChatAttachmentKind): string {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (kind === 'pdf') return 'application/pdf';
  if (kind === 'image') {
    if (name.endsWith('.png')) return 'image/png';
    if (name.endsWith('.webp')) return 'image/webp';
    if (name.endsWith('.gif')) return 'image/gif';
    return 'image/jpeg';
  }
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  return 'video/mp4';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Could not encode image.'));
      },
      mime,
      quality
    );
  });
}

function createThumbFromImage(img: HTMLImageElement, maxSide = 260): string {
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, w, h);
  let dataUrl = canvas.toDataURL('image/jpeg', 0.65);
  if (dataUrl.length > 48_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.45);
  }
  return dataUrl.length <= 48_000 ? dataUrl : '';
}

async function createVideoThumbnail(videoUrl: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let settled = false;
    const finish = (val?: string) => {
      if (settled) return;
      settled = true;
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(undefined), 3500);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      try {
        video.currentTime = Math.min(0.25, Math.max(0, (video.duration || 0) * 0.1));
      } catch {
        clearTimeout(timer);
        finish(undefined);
      }
    };
    video.onseeked = () => {
      clearTimeout(timer);
      try {
        const vw = video.videoWidth || 320;
        const vh = video.videoHeight || 180;
        const scale = Math.min(1, 260 / Math.max(vw, vh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(undefined);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        finish(dataUrl.length <= 48_000 ? dataUrl : undefined);
      } catch {
        finish(undefined);
      }
    };
    video.onerror = () => {
      clearTimeout(timer);
      finish(undefined);
    };
    video.src = videoUrl;
  });
}

export async function prepareAttachment(file: File): Promise<PreparedAttachment> {
  const kind = classifyFile(file);
  if (!kind) {
    throw new Error(`Unsupported file "${file.name}". Please select images, PDFs, or videos.`);
  }

  const safeName = sanitizeString(file.name || `${kind}.${kind === 'pdf' ? 'pdf' : kind === 'image' ? 'jpg' : 'mp4'}`, 120);
  const id = generateId('att');

  if (kind === 'pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`PDF "${safeName}" is ${formatBytes(file.size)}. Maximum PDF size is 4 MB.`);
    }
    const blob = file.slice(0, file.size, 'application/pdf');
    return {
      id,
      name: safeName,
      mimeType: 'application/pdf',
      kind,
      size: blob.size,
      blob,
      localUrl: URL.createObjectURL(blob),
    };
  }

  if (kind === 'video') {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error(`Video "${safeName}" is ${formatBytes(file.size)}. Maximum video size is 8 MB.`);
    }
    const mimeType = inferMimeType(file, 'video');
    const blob = file.slice(0, file.size, mimeType);
    const localUrl = URL.createObjectURL(blob);
    const thumbDataUrl = await createVideoThumbnail(localUrl);
    return {
      id,
      name: safeName,
      mimeType,
      kind,
      size: blob.size,
      blob,
      localUrl,
      thumbDataUrl,
    };
  }

  // Image: compress oversized camera shots cleanly for fast real-time sync
  if (file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error(`Image "${safeName}" is ${formatBytes(file.size)}. Maximum image size is 15 MB.`);
  }

  const rawMime = inferMimeType(file, 'image');
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(rawUrl);
    const thumbDataUrl = createThumbFromImage(img, 260) || undefined;

    // Keep animated GIFs and small PNGs untouched
    const keepOriginal =
      (rawMime === 'image/gif' && file.size <= 3 * 1024 * 1024) ||
      (rawMime === 'image/png' && file.size <= 400 * 1024 && img.width <= 1400 && img.height <= 1400);

    if (keepOriginal) {
      return {
        id,
        name: safeName,
        mimeType: rawMime,
        kind,
        size: file.size,
        blob: file,
        localUrl: rawUrl,
        thumbDataUrl,
      };
    }

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, w, h);

    const compressed = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    URL.revokeObjectURL(rawUrl);
    return {
      id,
      name: safeName,
      mimeType: 'image/jpeg',
      kind,
      size: compressed.size,
      blob: compressed,
      localUrl: URL.createObjectURL(compressed),
      thumbDataUrl,
    };
  } catch {
    URL.revokeObjectURL(rawUrl);
    if (file.size <= 3 * 1024 * 1024) {
      return {
        id,
        name: safeName,
        mimeType: rawMime,
        kind,
        size: file.size,
        blob: file,
        localUrl: URL.createObjectURL(file),
      };
    }
    throw new Error(`Could not process image "${safeName}".`);
  }
}

export async function blobToBase64Chunks(blob: Blob): Promise<string[]> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const blockSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += blockSize) {
    const slice = bytes.subarray(i, i + blockSize);
    binary += String.fromCharCode(...slice);
  }
  const base64 = btoa(binary);
  if (!base64) return [];
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(base64.slice(i, i + CHUNK_CHAR_SIZE));
  }
  return chunks;
}

export function base64ChunksToBlob(chunks: string[], mimeType: string): Blob {
  const combined = chunks.join('');
  const binary = atob(combined);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
