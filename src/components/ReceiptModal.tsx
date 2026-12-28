import React, { useMemo, useState } from 'react';
import { Bluetooth, Check, Download, Printer, Share2, X } from 'lucide-react';
import { generateBarcodeDataUrl } from '../lib/barcode';
import { DEFAULT_CURRENCY, formatMoney, formatShortDateTime, getTimestampMs } from '../lib/crypto';
import {
  downloadReceiptText,
  printReceiptViaBluetooth,
  shareOrDownloadReceiptPdf,
} from '../lib/printer';
import type { PrinterState, Sale, Store } from '../types';

interface ReceiptModalProps {
  sale: Sale | null;
  store: Store | null;
  printer: PrinterState;
  onConnectPrinter: () => Promise<void>;
  onReceiptPrinted?: (sale: Sale, method: string) => void;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  sale,
  store,
  printer,
  onConnectPrinter,
  onReceiptPrinted,
  onClose,
}) => {
  const [printing, setPrinting] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [feedback, setFeedback] = useState('');

  const barcodeUrl = useMemo(
    () =>
      sale?.receiptNumber
        ? generateBarcodeDataUrl(sale.receiptNumber, { width: 2, height: 48, fontSize: 12 })
        : '',
    [sale?.receiptNumber]
  );

  if (!sale || !store) return null;

  const currency = store.currency || DEFAULT_CURRENCY;

  const handleBluetoothPrint = async () => {
    setPrinting(true);
    setFeedback('');
    try {
      if (!printer.connected) {
        await onConnectPrinter();
      }
      await printReceiptViaBluetooth(sale, store, printer.paperWidth);
      setFeedback('Receipt sent to Bluetooth thermal printer.');
      onReceiptPrinted?.(sale, 'Bluetooth thermal printer');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Thermal print failed.');
    } finally {
      setPrinting(false);
    }
  };

  const handleSharePdf = async () => {
    setSharingPdf(true);
    setFeedback('');
    try {
      const result = await shareOrDownloadReceiptPdf(sale, store, printer.paperWidth);
      setFeedback(
        result === 'shared'
          ? 'PDF receipt shared.'
          : 'PDF receipt downloaded to your device.'
      );
      onReceiptPrinted?.(sale, result === 'shared' ? 'PDF share' : 'PDF download');
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setFeedback(err instanceof Error ? err.message : 'Could not export PDF receipt.');
      }
    } finally {
      setSharingPdf(false);
    }
  };

  const handleSystemPrint = () => {
    window.print();
    onReceiptPrinted?.(sale, 'System print');
  };

  const paymentLabel =
    sale.paymentMethod === 'mobile' && sale.mobileProvider
      ? `Paid (${sale.mobileProvider})`
      : `Paid (${sale.paymentMethod.toUpperCase()})`;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 my-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <Check className="w-5 h-5" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Receipt Ready</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id="thermal-receipt-print-area"
          className={`mx-auto bg-white text-slate-950 border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs leading-relaxed ${
            printer.paperWidth === 58 ? 'max-w-[260px]' : 'max-w-[320px]'
          }`}
        >
          <div className="text-center mb-3">
            <div className="font-bold text-sm uppercase tracking-wide">{store.name}</div>
            <div className="text-[11px] text-slate-600">
              Loc: {store.address || 'Add location in Store Settings'}
            </div>
            <div className="text-[11px] text-slate-700 font-medium">
              Tel: {store.phone || 'Add phone in Store Settings'}
            </div>
          </div>

          <div className="border-t border-dashed border-slate-300 py-2 space-y-0.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <span>Receipt</span>
              <span className="font-semibold">{sale.receiptNumber}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Date</span>
              <span>{formatShortDateTime(getTimestampMs(sale.createdAt, sale.createdAtMs))}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Cashier</span>
              <span className="truncate">{sale.cashierName}</span>
            </div>
          </div>

          {/* Product table with ITEM / QTY / AMOUNT header */}
          <div className="border-t border-dashed border-slate-300 py-2">
            <div className="grid grid-cols-12 gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-700 pb-1.5 border-b border-dashed border-slate-300">
              <span className="col-span-6">Item</span>
              <span className="col-span-2 text-right">Qty</span>
              <span className="col-span-4 text-right">Amount</span>
            </div>
            <div className="divide-y divide-dotted divide-slate-200 pt-1">
              {sale.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="py-1.5">
                  <div className="grid grid-cols-12 gap-1 items-baseline tabular-nums">
                    <span className="col-span-6 font-medium break-words leading-tight">
                      {item.name}
                    </span>
                    <span className="col-span-2 text-right text-[11px] text-slate-700">
                      {item.qty}
                    </span>
                    <span className="col-span-4 text-right text-[11px] font-semibold text-slate-950">
                      {formatMoney(item.lineTotal, currency)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                    @ {formatMoney(item.price, currency)} each
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-dashed border-slate-300 py-2 space-y-1 tabular-nums">
            <div className="flex justify-between text-[11px]">
              <span>Subtotal</span>
              <span>{formatMoney(sale.subtotal, currency)}</span>
            </div>
            {sale.tax > 0 && (
              <div className="flex justify-between text-[11px]">
                <span>Tax ({store.taxRate}%)</span>
                <span>{formatMoney(sale.tax, currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm pt-1">
              <span>TOTAL</span>
              <span>{formatMoney(sale.total, currency)}</span>
            </div>
            <div className="flex justify-between gap-2 text-[11px] pt-1">
              <span className="break-words">{paymentLabel}</span>
              <span className="shrink-0">{formatMoney(sale.amountPaid, currency)}</span>
            </div>
            {sale.changeDue > 0 && (
              <div className="flex justify-between text-[11px] font-medium">
                <span>Change</span>
                <span>{formatMoney(sale.changeDue, currency)}</span>
              </div>
            )}
          </div>

          {barcodeUrl && (
            <div className="border-t border-dashed border-slate-300 pt-2.5 pb-1.5 flex flex-col items-center">
              <img
                src={barcodeUrl}
                alt={`Barcode ${sale.receiptNumber}`}
                className="max-w-full h-auto max-h-16 object-contain"
              />
            </div>
          )}

          <div className="border-t border-dashed border-slate-300 pt-2 text-center text-[11px] text-slate-600">
            {store.receiptFooter || 'Thank you for shopping with us!'}
          </div>
        </div>

        {feedback && (
          <p className="mt-3 text-center text-xs text-slate-600 dark:text-slate-300">{feedback}</p>
        )}

        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={printing}
            onClick={() => void handleBluetoothPrint()}
            className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Bluetooth className="w-4 h-4" />
            {printing ? 'Printing...' : printer.connected ? `Print (${printer.deviceName})` : 'Print via Bluetooth Printer'}
          </button>

          <button
            type="button"
            disabled={sharingPdf}
            onClick={() => void handleSharePdf()}
            className="w-full h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Share2 className="w-3.5 h-3.5" />
            {sharingPdf ? 'Preparing PDF...' : 'Share / Save Receipt PDF'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSystemPrint}
              className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              System Print
            </button>
            <button
              type="button"
              onClick={() => downloadReceiptText(sale, store, printer.paperWidth)}
              className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Save TXT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
