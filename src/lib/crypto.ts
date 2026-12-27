const ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getRandomBytes(length: number): Uint8Array {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return arr;
}

/**
 * Generates a salted SHA-256 hash encoded as `salt:hexDigest`.
 * Never stores plaintext passwords or PINs.
 */
export async function hashSecret(secret: string): Promise<string> {
  const saltBytes = getRandomBytes(16);
  const salt = bytesToHex(saltBytes);
  const data = new TextEncoder().encode(`${salt}:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return `${salt}:${bytesToHex(new Uint8Array(digest))}`;
}

/**
 * Constant-time-friendly verification against a `salt:hexDigest` hash.
 */
export async function verifySecret(secret: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const data = new TextEncoder().encode(`${salt}:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const actualHex = bytesToHex(new Uint8Array(digest));
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export function generateId(prefix = 'id'): string {
  const rand = bytesToHex(getRandomBytes(6));
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function randomGroup(len: number): string {
  const bytes = getRandomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHANUM[bytes[i] % ALPHANUM.length];
  }
  return out;
}

export function generateSyncKey(): string {
  return `SYNC-${randomGroup(4)}-${randomGroup(4)}`;
}

export function generateRecoveryKey(): string {
  return `REC-${randomGroup(4)}-${randomGroup(4)}-${randomGroup(4)}`;
}

export function generateReceiptNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `R${yy}${mm}${dd}-${randomGroup(4)}`;
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DEFAULT_CURRENCY = 'GH₵';

export interface CurrencyOption {
  symbol: string;
  code: string;
  label: string;
  /** ASCII-safe label for ESC/POS thermal printers and standard PDF fonts. */
  printSymbol: string;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { symbol: 'GH₵', code: 'GHS', label: 'Ghana Cedi (GH₵)', printSymbol: 'GHS' },
  { symbol: '$', code: 'USD', label: 'US Dollar ($)', printSymbol: '$' },
  { symbol: '€', code: 'EUR', label: 'Euro (€)', printSymbol: 'EUR' },
  { symbol: '£', code: 'GBP', label: 'British Pound (£)', printSymbol: 'GBP' },
  { symbol: '₦', code: 'NGN', label: 'Nigerian Naira (₦)', printSymbol: 'NGN' },
  { symbol: 'CFA', code: 'XOF', label: 'West African CFA (CFA)', printSymbol: 'CFA' },
  { symbol: 'KSh', code: 'KES', label: 'Kenyan Shilling (KSh)', printSymbol: 'KSh' },
  { symbol: 'R', code: 'ZAR', label: 'South African Rand (R)', printSymbol: 'R' },
  { symbol: 'CA$', code: 'CAD', label: 'Canadian Dollar (CA$)', printSymbol: 'CA$' },
  { symbol: '₹', code: 'INR', label: 'Indian Rupee (₹)', printSymbol: 'INR' },
];

export function getPrinterCurrency(currency?: string): string {
  const value = (currency || DEFAULT_CURRENCY).trim() || DEFAULT_CURRENCY;
  const match = CURRENCY_OPTIONS.find(
    (opt) => opt.symbol === value || opt.code === value.toUpperCase()
  );
  if (match) return match.printSymbol;
  return /^[\x20-\x7E]+$/.test(value) ? value : 'GHS';
}

export function formatMoney(value: number, currency = DEFAULT_CURRENCY): string {
  const num = Number.isFinite(value) ? value : 0;
  const sym = (currency || DEFAULT_CURRENCY).trim() || DEFAULT_CURRENCY;
  const spacer = /[A-Za-z]$/.test(sym) ? ' ' : '';
  return `${sym}${spacer}${num.toFixed(2)}`;
}

export function getTimestampMs(val: unknown, fallback?: number): number {
  if (typeof fallback === 'number' && Number.isFinite(fallback)) return fallback;
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
    if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  }
  return Date.now();
}

export function formatShortTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatShortDateTime(ms: number): string {
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizeString(str: string, maxLength: number): string {
  return str.trim().slice(0, maxLength);
}

export function sanitizeId(str: string): string {
  return str.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function sanitizeSyncKey(str: string): string {
  return str.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
}
