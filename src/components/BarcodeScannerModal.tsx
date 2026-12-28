import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Loader2,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  ScanBarcode,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { generateBarcodeDataUrl, normalizeReceiptCode } from '../lib/barcode';
import { DEFAULT_CURRENCY, formatMoney, formatShortDateTime, getTimestampMs } from '../lib/crypto';
import { findSaleByReceiptNumber } from '../lib/storeService';
import type { Sale, Store } from '../types';

interface BarcodeScannerModalProps {
  open: boolean;
  store: Store | null;
  sales: Sale[];
  onOpenReceiptModal: (sale: Sale) => void;
  onClose: () => void;
}

const READER_ELEMENT_ID = 'msm-receipt-barcode-reader';

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  store,
  sales,
  onOpenReceiptModal,
  onClose,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [matchedSale, setMatchedSale] = useState<Sale | null>(null);
  const [lastScannedCode, setLastScannedCode] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lookupBusyRef = useRef(false);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
      } catch {
        // Ignore stop errors if camera already closed
      }
      try {
        inst.clear();
      } catch {
        // Ignore clear errors
      }
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  const lookupReceipt = useCallback(
    async (rawCode: string) => {
      if (!store) return;
      const code = normalizeReceiptCode(rawCode);
      if (!code || lookupBusyRef.current) return;
      lookupBusyRef.current = true;
      setLastScannedCode(code);
      setStatusError('');
      setLookingUp(true);

      try {
        // 1. Instant lookup from already-synced local receipts (works offline too)
        const localHit = sales.find((s) => normalizeReceiptCode(s.receiptNumber) === code);
        if (localHit) {
          setMatchedSale(localHit);
          await stopCamera();
          return;
        }

        // 2. Fallback query to Firestore for older archived receipts
        const remoteHit = await findSaleByReceiptNumber(store.id, store.ownerId, code);
        if (remoteHit) {
          setMatchedSale(remoteHit);
          await stopCamera();
        } else {
          setStatusError(`No receipt found matching barcode "${code}".`);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Could not search for that receipt.');
      } finally {
        setLookingUp(false);
        lookupBusyRef.current = false;
      }
    },
    [store, sales, stopCamera]
  );

  const startCamera = useCallback(async () => {
    if (cameraActive || cameraStarting) return;
    setCameraError('');
    setStatusError('');
    setCameraStarting(true);

    try {
      const html5Qr = new Html5Qrcode(READER_ELEMENT_ID);
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 260, height: 120 },
          aspectRatio: 1.5,
        },
        (decodedText) => {
          void lookupReceipt(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
        setCameraError('Camera access was blocked. Allow camera permission or upload a receipt photo / type the receipt code below.');
      } else {
        setCameraError('Could not start camera on this device. You can upload a receipt photo or enter/scan the code manually below.');
      }
      await stopCamera();
    } finally {
      setCameraStarting(false);
    }
  }, [cameraActive, cameraStarting, lookupReceipt, stopCamera]);

  // Clean up camera when closing modal
  useEffect(() => {
    if (!open) {
      void stopCamera();
      setMatchedSale(null);
      setStatusError('');
      setCameraError('');
      setManualCode('');
      setLastScannedCode('');
    }
  }, [open, stopCamera]);

  // Stop camera on unmount
  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleImageScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError('');
    setCameraError('');
    setLookingUp(true);
    try {
      await stopCamera();
      const tempScanner = new Html5Qrcode(READER_ELEMENT_ID);
      try {
        const decoded = await tempScanner.scanFile(file, false);
        setLookingUp(false);
        await lookupReceipt(decoded);
      } finally {
        try {
          tempScanner.clear();
        } catch {
          // Ignore clear failure
        }
      }
    } catch {
      setLookingUp(false);
      setStatusError('Could not detect a readable barcode in that image. Try a clearer photo or type the receipt code.');
    }
  };

  const barcodeUrl = useMemo(
    () => (matchedSale ? generateBarcodeDataUrl(matchedSale.receiptNumber, { height: 44, fontSize: 12 }) : ''),
    [matchedSale]
  );

  if (!open || !store) return null;

  const currency = store.currency || DEFAULT_CURRENCY;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Receipt Barcode Reader"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 my-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {matchedSale ? 'Scanned Receipt Details' : 'Receipt Barcode Reader'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {matchedSale ? matchedSale.receiptNumber : 'Scan a receipt barcode to view full details'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Always keep hidden/visible reader mount point when scanning */}
        <div className={matchedSale ? 'hidden' : 'space-y-4'}>
          {/* Camera viewport */}
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 relative min-h-[210px] flex flex-col items-center justify-center">
            <div id={READER_ELEMENT_ID} className="w-full" />
            {!cameraActive && !cameraStarting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-slate-300 bg-slate-950">
                <ScanBarcode className="w-10 h-10 text-emerald-500 mb-2" />
                <p className="text-xs mb-3 max-w-[240px]">
                  Point your camera at the Code-128 barcode printed on any receipt.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="h-9 px-4 rounded-lg bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-emerald-700"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Start Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-lg border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Scan Photo
                  </button>
                </div>
              </div>
            )}
            {cameraStarting && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-white text-xs gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Starting camera…
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleImageScan(e)}
              className="hidden"
            />
          </div>

          {cameraActive && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Scanning… align barcode in box
              </span>
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <CameraOff className="w-3.5 h-3.5" />
                Stop
              </button>
            </div>
          )}

          {cameraError && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-3 py-2">
              {cameraError}
            </p>
          )}

          {/* Manual / USB handheld barcode scanner input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void lookupReceipt(manualCode);
            }}
            className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800"
          >
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Or enter / scan receipt barcode number
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="e.g. R261227-4K9M"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim() || lookingUp}
                className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-40 shrink-0"
              >
                {lookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Lookup'}
              </button>
            </div>
          </form>

          {lookingUp && !cameraStarting && (
            <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Looking up receipt {lastScannedCode}…
            </div>
          )}

          {statusError && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl px-3 py-2">
              {statusError}
            </p>
          )}
        </div>

        {/* Full Receipt Information Card after Successful Scan */}
        {matchedSale && (
          <div className="space-y-4">
            <div className="bg-white text-slate-950 border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs leading-relaxed max-h-[60vh] overflow-y-auto">
              <div className="text-center mb-3">
                <div className="font-bold text-sm uppercase tracking-wide">{store.name}</div>
                {store.address && (
                  <div className="text-[11px] text-slate-600 inline-flex items-center justify-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{store.address}</span>
                  </div>
                )}
                {store.phone && (
                  <div className="text-[11px] text-slate-700 font-medium inline-flex items-center justify-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3 shrink-0" />
                    <span>Tel: {store.phone}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-dashed border-slate-300 py-2 space-y-0.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span>Receipt</span>
                  <span className="font-semibold">{matchedSale.receiptNumber}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Date</span>
                  <span>{formatShortDateTime(getTimestampMs(matchedSale.createdAt, matchedSale.createdAtMs))}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Cashier</span>
                  <span className="truncate">{matchedSale.cashierName}</span>
                </div>
              </div>

              <div className="border-t border-dashed border-slate-300 py-2">
                <div className="grid grid-cols-12 gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-700 pb-1.5 border-b border-dashed border-slate-300">
                  <span className="col-span-6">Item</span>
                  <span className="col-span-2 text-right">Qty</span>
                  <span className="col-span-4 text-right">Amount</span>
                </div>
                <div className="divide-y divide-dotted divide-slate-200 pt-1">
                  {matchedSale.items.map((item, idx) => (
                    <div key={`${item.productId}-${idx}`} className="py-1.5">
                      <div className="grid grid-cols-12 gap-1 items-baseline tabular-nums">
                        <span className="col-span-6 font-medium break-words leading-tight">
                          {item.name}
                        </span>
                        <span className="col-span-2 text-right text-[11px] text-slate-700">
                          {item.qty}
                        </span>
                        <span className="col-span-4 text-right text-[11px] font-semibold">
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
                  <span>{formatMoney(matchedSale.subtotal, currency)}</span>
                </div>
                {matchedSale.tax > 0 && (
                  <div className="flex justify-between text-[11px]">
                    <span>Tax ({store.taxRate}%)</span>
                    <span>{formatMoney(matchedSale.tax, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1">
                  <span>TOTAL</span>
                  <span>{formatMoney(matchedSale.total, currency)}</span>
                </div>
                <div className="flex justify-between gap-2 text-[11px] pt-1">
                  <span className="break-words">
                    {matchedSale.paymentMethod === 'mobile' && matchedSale.mobileProvider
                      ? `Paid (${matchedSale.mobileProvider})`
                      : `Paid (${matchedSale.paymentMethod.toUpperCase()})`}
                  </span>
                  <span className="shrink-0">{formatMoney(matchedSale.amountPaid, currency)}</span>
                </div>
                {matchedSale.changeDue > 0 && (
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Change</span>
                    <span>{formatMoney(matchedSale.changeDue, currency)}</span>
                  </div>
                )}
              </div>

              {barcodeUrl && (
                <div className="border-t border-dashed border-slate-300 pt-2.5 flex justify-center">
                  <img src={barcodeUrl} alt={`Barcode ${matchedSale.receiptNumber}`} className="max-w-full h-auto" />
                </div>
              )}

              <div className="pt-2 text-center text-[11px] text-slate-600">
                {store.receiptFooter || 'Thank you for shopping with us!'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMatchedSale(null);
                  setManualCode('');
                  setStatusError('');
                }}
                className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Scan Another
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = matchedSale;
                  onClose();
                  onOpenReceiptModal(s);
                }}
                className="h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-emerald-700"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Share PDF
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
