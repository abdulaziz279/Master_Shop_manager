import JsBarcode from 'jsbarcode';

/**
 * Generates a high-contrast black-on-white Code-128 barcode PNG data URL
 * suitable for on-screen receipts, thermal printing, and jsPDF embedding.
 */
export function generateBarcodeDataUrl(
  code: string,
  options?: { width?: number; height?: number; fontSize?: number; displayValue?: boolean }
): string {
  const clean = (code || '').trim();
  if (!clean || typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, clean, {
      format: 'CODE128',
      displayValue: options?.displayValue ?? true,
      lineColor: '#000000',
      background: '#ffffff',
      width: options?.width ?? 2,
      height: options?.height ?? 50,
      margin: 6,
      fontSize: options?.fontSize ?? 13,
      fontOptions: 'bold',
      font: 'monospace',
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function normalizeReceiptCode(raw: string): string {
  return raw.trim().toUpperCase();
}
