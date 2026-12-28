import { jsPDF } from 'jspdf';
import type { Sale, Store } from '../types';
import { generateBarcodeDataUrl } from './barcode';
import { DEFAULT_CURRENCY, formatMoney, formatShortDateTime, getPrinterCurrency, getTimestampMs } from './crypto';

// Common BLE Thermal Printer Service UUIDs (ESC/POS)
const THERMAL_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const THERMAL_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
];

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<BluetoothServerLike>;
    disconnect: () => void;
  };
  addEventListener: (event: string, handler: () => void) => void;
}

interface BluetoothServerLike {
  getPrimaryService: (uuid: string) => Promise<{
    getCharacteristic: (uuid: string) => Promise<BluetoothCharacteristicLike>;
    getCharacteristics: () => Promise<BluetoothCharacteristicLike[]>;
  }>;
}

interface BluetoothCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
}

let activeDevice: BluetoothDeviceLike | null = null;
let activeCharacteristic: BluetoothCharacteristicLike | null = null;

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function getConnectedPrinterName(): string | null {
  if (activeDevice?.gatt?.connected && activeCharacteristic) {
    return activeDevice.name || 'Bluetooth Printer';
  }
  return null;
}

export async function connectBluetoothPrinter(
  onDisconnected?: () => void
): Promise<string> {
  if (!isWebBluetoothSupported()) {
    throw new Error('Bluetooth printing requires Chrome, Edge, or Android browser over HTTPS. Use System Print or Share PDF as an alternative.');
  }

  const bt = (navigator as unknown as {
    bluetooth: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }) => Promise<BluetoothDeviceLike>;
    };
  }).bluetooth;

  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: THERMAL_SERVICES,
  });

  if (!device.gatt) {
    throw new Error('Selected device does not expose a Bluetooth printing interface.');
  }

  const server = await device.gatt.connect();
  let foundChar: BluetoothCharacteristicLike | null = null;

  for (const serviceUuid of THERMAL_SERVICES) {
    try {
      const service = await server.getPrimaryService(serviceUuid);
      for (const charUuid of THERMAL_CHARACTERISTICS) {
        try {
          const ch = await service.getCharacteristic(charUuid);
          if (ch.properties.write || ch.properties.writeWithoutResponse) {
            foundChar = ch;
            break;
          }
        } catch {
          // Try next characteristic UUID
        }
      }
      if (!foundChar) {
        const chars = await service.getCharacteristics();
        foundChar =
          chars.find((c) => c.properties.writeWithoutResponse || c.properties.write) || null;
      }
      if (foundChar) break;
    } catch {
      // Try next service UUID
    }
  }

  if (!foundChar) {
    device.gatt.disconnect();
    throw new Error('Connected, but no compatible ESC/POS thermal print service was found.');
  }

  activeDevice = device;
  activeCharacteristic = foundChar;
  device.addEventListener('gattserverdisconnected', () => {
    activeCharacteristic = null;
    activeDevice = null;
    onDisconnected?.();
  });

  return device.name || 'Thermal Printer';
}

export function disconnectBluetoothPrinter(): void {
  if (activeDevice?.gatt?.connected) {
    activeDevice.gatt.disconnect();
  }
  activeDevice = null;
  activeCharacteristic = null;
}

function padLine(left: string, right: string, width: number): string {
  const cleanLeft = left.slice(0, Math.max(0, width - right.length - 1));
  const spaces = Math.max(1, width - cleanLeft.length - right.length);
  return `${cleanLeft}${' '.repeat(spaces)}${right}`;
}

function formatItemRow(name: string, qty: string, amount: string, width: number): string {
  const qtyW = 5;
  const amtW = Math.max(8, amount.length + 1);
  const nameW = Math.max(8, width - qtyW - amtW);
  const n = name.slice(0, nameW).padEnd(nameW, ' ');
  const q = qty.slice(0, qtyW).padStart(qtyW, ' ');
  const a = amount.slice(0, amtW).padStart(amtW, ' ');
  return `${n}${q}${a}`;
}

export function buildReceiptPlainText(sale: Sale, store: Store, paperWidth: 58 | 80): string {
  const cols = paperWidth === 58 ? 32 : 42;
  const divider = '-'.repeat(cols);
  const currency = getPrinterCurrency(store.currency || DEFAULT_CURRENCY);
  const lines: string[] = [];

  lines.push(store.name.toUpperCase());
  if (store.address) lines.push(`Loc: ${store.address}`);
  if (store.phone) lines.push(`Tel: ${store.phone}`);
  lines.push(divider);
  lines.push(padLine(`Receipt: ${sale.receiptNumber}`, '', cols).trimEnd());
  lines.push(`Date: ${formatShortDateTime(getTimestampMs(sale.createdAt, sale.createdAtMs))}`);
  lines.push(`Cashier: ${sale.cashierName}`);
  lines.push(divider);
  lines.push(formatItemRow('ITEM', 'QTY', 'AMOUNT', cols));
  lines.push(divider);

  for (const item of sale.items) {
    lines.push(
      formatItemRow(item.name, String(item.qty), formatMoney(item.lineTotal, currency), cols)
    );
    lines.push(`  @ ${formatMoney(item.price, currency)} each`);
  }

  lines.push(divider);
  lines.push(padLine('Subtotal', formatMoney(sale.subtotal, currency), cols));
  if (sale.tax > 0) {
    lines.push(padLine(`Tax (${store.taxRate}%)`, formatMoney(sale.tax, currency), cols));
  }
  lines.push(padLine('TOTAL', formatMoney(sale.total, currency), cols));
  const payLabel =
    sale.paymentMethod === 'mobile' && sale.mobileProvider
      ? `Paid (${sale.mobileProvider})`
      : `Paid (${sale.paymentMethod.toUpperCase()})`;
  lines.push(padLine(payLabel, formatMoney(sale.amountPaid, currency), cols));
  if (sale.changeDue > 0) {
    lines.push(padLine('Change', formatMoney(sale.changeDue, currency), cols));
  }
  lines.push(divider);
  lines.push(store.receiptFooter || 'Thank you for shopping with us!');
  return lines.join('\n');
}

function encodeEscPosBarcode(code: string): number[] {
  const safe = code.replace(/[^\x20-\x7E]/g, '').slice(0, 32);
  if (!safe) return [];
  const encoder = new TextEncoder();
  const payload = [0x7b, 0x42, ...Array.from(encoder.encode(safe))]; // CODE128 Subset B
  return [
    0x1b, 0x61, 0x01, // Center align
    0x1d, 0x68, 56, // Height 56 dots
    0x1d, 0x77, 2, // Module width 2
    0x1d, 0x48, 2, // HRI text below barcode
    0x1d, 0x6b, 73, payload.length, ...payload,
    0x0a,
    0x1b, 0x61, 0x00, // Left align
  ];
}

function encodeEscPosBytes(text: string, barcodeCode?: string): Uint8Array {
  const encoder = new TextEncoder();
  const init = [0x1b, 0x40];
  const alignLeft = [0x1b, 0x61, 0x00];
  const body = Array.from(encoder.encode(text + '\n'));
  const barcode = barcodeCode ? encodeEscPosBarcode(barcodeCode) : [];
  const trailer = Array.from(encoder.encode('\n\n\n'));
  const cut = [0x1d, 0x56, 0x42, 0x00];
  return new Uint8Array([...init, ...alignLeft, ...body, ...barcode, ...trailer, ...cut]);
}

async function sendBytesChunked(data: Uint8Array): Promise<void> {
  if (!activeCharacteristic) {
    throw new Error('No Bluetooth thermal printer connected.');
  }
  const chunkSize = 100;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const slice = data.slice(offset, offset + chunkSize);
    if (activeCharacteristic.properties.writeWithoutResponse && activeCharacteristic.writeValueWithoutResponse) {
      await activeCharacteristic.writeValueWithoutResponse(slice);
    } else {
      await activeCharacteristic.writeValue(slice);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

export async function printReceiptViaBluetooth(
  sale: Sale,
  store: Store,
  paperWidth: 58 | 80
): Promise<void> {
  const text = buildReceiptPlainText(sale, store, paperWidth);
  await sendBytesChunked(encodeEscPosBytes(text, sale.receiptNumber));
}

export async function printTestSlipViaBluetooth(store: Store, paperWidth: 58 | 80): Promise<void> {
  const cols = paperWidth === 58 ? 32 : 42;
  const text = [
    store.name.toUpperCase(),
    ...(store.address ? [`Loc: ${store.address}`] : []),
    ...(store.phone ? [`Tel: ${store.phone}`] : []),
    '-'.repeat(cols),
    'THERMAL PRINTER TEST SLIP',
    `Paper Width: ${paperWidth}mm`,
    `Time: ${new Date().toLocaleString()}`,
    `Sync Key: ${store.syncKey}`,
    '-'.repeat(cols),
    'Printer ready for receipts.',
  ].join('\n');
  await sendBytesChunked(encodeEscPosBytes(text));
}

export function downloadReceiptText(sale: Sale, store: Store, paperWidth: 58 | 80): void {
  const text = buildReceiptPlainText(sale, store, paperWidth);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sale.receiptNumber}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateReceiptPdfBlob(sale: Sale, store: Store, paperWidth: 58 | 80): Blob {
  const widthMm = paperWidth === 58 ? 58 : 80;
  const estimatedHeight = Math.max(138, 108 + sale.items.length * 9 + (store.address ? 6 : 0) + (store.phone ? 5 : 0));
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, estimatedHeight],
  });

  const margin = 4;
  const rightX = widthMm - margin;
  const centerX = widthMm / 2;
  const qtyX = widthMm - 22;
  const currency = getPrinterCurrency(store.currency || DEFAULT_CURRENCY);
  let y = 7;

  pdf.setFont('courier', 'bold');
  pdf.setFontSize(paperWidth === 58 ? 10 : 11);
  pdf.text(store.name.toUpperCase(), centerX, y, { align: 'center', maxWidth: widthMm - margin * 2 });
  y += 5;

  pdf.setFont('courier', 'normal');
  pdf.setFontSize(7.5);
  if (store.address) {
    pdf.text(`Loc: ${store.address}`, centerX, y, { align: 'center', maxWidth: widthMm - margin * 2 });
    y += 4.5;
  }
  if (store.phone) {
    pdf.text(`Tel: ${store.phone}`, centerX, y, { align: 'center' });
    y += 4;
  }

  const drawDashed = () => {
    pdf.setLineDashPattern([1, 1], 0);
    pdf.setDrawColor(120);
    pdf.line(margin, y, rightX, y);
    pdf.setLineDashPattern([], 0);
    y += 3.5;
  };

  drawDashed();
  pdf.setFontSize(7.5);
  pdf.text('Receipt:', margin, y);
  pdf.setFont('courier', 'bold');
  pdf.text(sale.receiptNumber, rightX, y, { align: 'right' });
  y += 3.8;
  pdf.setFont('courier', 'normal');
  pdf.text('Date:', margin, y);
  pdf.text(formatShortDateTime(getTimestampMs(sale.createdAt, sale.createdAtMs)), rightX, y, { align: 'right' });
  y += 3.8;
  pdf.text('Cashier:', margin, y);
  pdf.text(sale.cashierName, rightX, y, { align: 'right', maxWidth: widthMm - 22 });
  y += 3.8;

  drawDashed();
  // Column Headers: ITEM | QTY | AMOUNT
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('ITEM', margin, y);
  pdf.text('QTY', qtyX, y, { align: 'right' });
  pdf.text('AMOUNT', rightX, y, { align: 'right' });
  y += 3;
  drawDashed();

  pdf.setFont('courier', 'normal');
  for (const item of sale.items) {
    const label = item.name.length > (paperWidth === 58 ? 16 : 24)
      ? `${item.name.slice(0, paperWidth === 58 ? 15 : 23)}…`
      : item.name;
    pdf.text(label, margin, y);
    pdf.text(String(item.qty), qtyX, y, { align: 'right' });
    pdf.text(formatMoney(item.lineTotal, currency), rightX, y, { align: 'right' });
    y += 3.6;
    pdf.setFontSize(6.5);
    pdf.setTextColor(100);
    pdf.text(`@ ${formatMoney(item.price, currency)} each`, margin + 1, y);
    pdf.setTextColor(0);
    pdf.setFontSize(7.5);
    y += 4;
  }

  drawDashed();
  pdf.text('Subtotal', margin, y);
  pdf.text(formatMoney(sale.subtotal, currency), rightX, y, { align: 'right' });
  y += 3.8;
  if (sale.tax > 0) {
    pdf.text(`Tax (${store.taxRate}%)`, margin, y);
    pdf.text(formatMoney(sale.tax, currency), rightX, y, { align: 'right' });
    y += 3.8;
  }
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(9.5);
  pdf.text('TOTAL', margin, y + 0.5);
  pdf.text(formatMoney(sale.total, currency), rightX, y + 0.5, { align: 'right' });
  y += 5;

  pdf.setFont('courier', 'normal');
  pdf.setFontSize(7.5);
  const payText =
    sale.paymentMethod === 'mobile' && sale.mobileProvider
      ? `Paid (${sale.mobileProvider})`
      : `Paid (${sale.paymentMethod.toUpperCase()})`;
  pdf.text(payText, margin, y, { maxWidth: widthMm - 24 });
  pdf.text(formatMoney(sale.amountPaid, currency), rightX, y, { align: 'right' });
  y += 3.8;

  if (sale.changeDue > 0) {
    pdf.text('Change', margin, y);
    pdf.text(formatMoney(sale.changeDue, currency), rightX, y, { align: 'right' });
    y += 3.8;
  }

  drawDashed();
  const barcodeDataUrl = generateBarcodeDataUrl(sale.receiptNumber, {
    width: 2,
    height: 48,
    fontSize: 12,
  });
  if (barcodeDataUrl) {
    const bcW = paperWidth === 58 ? 44 : 56;
    const bcH = 16;
    pdf.addImage(barcodeDataUrl, 'PNG', centerX - bcW / 2, y, bcW, bcH);
    y += bcH + 3;
  }
  pdf.setFontSize(7.5);
  pdf.text(store.receiptFooter || 'Thank you for shopping with us!', centerX, y, {
    align: 'center',
    maxWidth: widthMm - margin * 2,
  });

  return pdf.output('blob');
}

export async function shareOrDownloadReceiptPdf(
  sale: Sale,
  store: Store,
  paperWidth: 58 | 80
): Promise<'shared' | 'downloaded'> {
  const blob = generateReceiptPdfBlob(sale, store, paperWidth);
  const fileName = `${sale.receiptNumber}.pdf`;
  const file = new File([blob], fileName, { type: 'application/pdf' });

  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
  };
  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
    try {
      await nav.share({
        title: `Receipt ${sale.receiptNumber} — ${store.name}`,
        text: `Receipt ${sale.receiptNumber} total ${formatMoney(sale.total, store.currency || DEFAULT_CURRENCY)}`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      // Fall through to download if share sheet fails on desktop
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
