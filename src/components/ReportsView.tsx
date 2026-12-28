import React, { useState } from 'react';
import { Download, Printer, ScanBarcode } from 'lucide-react';
import { DEFAULT_CURRENCY, formatMoney, formatShortDateTime, getTimestampMs } from '../lib/crypto';
import type { DailyClose, Sale, Store } from '../types';

interface ReportsViewProps {
  store: Store;
  sales: Sale[];
  dailyCloses: DailyClose[];
  onViewSale: (sale: Sale) => void;
  onOpenScanner: () => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  store,
  sales,
  dailyCloses,
  onViewSale,
  onOpenScanner,
}) => {
  const [tab, setTab] = useState<'receipts' | 'daily'>('receipts');
  const currency = store.currency || DEFAULT_CURRENCY;

  const exportCsv = () => {
    const header = ['Receipt', 'Date', 'Cashier', 'Payment', 'Items', 'Subtotal', 'Tax', 'Total'].join(',');
    const rows = sales.map((s) =>
      [
        s.receiptNumber,
        `"${formatShortDateTime(getTimestampMs(s.createdAt, s.createdAtMs))}"`,
        `"${s.cashierName.replace(/"/g, '""')}"`,
        s.paymentMethod === 'mobile' && s.mobileProvider ? s.mobileProvider : s.paymentMethod,
        s.items.reduce((a, i) => a + i.qty, 0),
        s.subtotal.toFixed(2),
        s.tax.toFixed(2),
        s.total.toFixed(2),
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.name.replace(/\s+/g, '_')}_sales.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Reports & Receipts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Re-print thermal receipts or review midnight balance reset archives
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenScanner}
            className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-emerald-700"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Scan Receipt
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={sales.length === 0}
            className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('receipts')}
          className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            tab === 'receipts'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Receipts ({sales.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            tab === 'daily'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Midnight Archives ({dailyCloses.length})
        </button>
      </div>

      {tab === 'receipts' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Receipt</th>
                <th className="py-3 px-4">Date & Time</th>
                <th className="py-3 px-4">Cashier</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No receipts saved yet. Complete a sale from the Register to generate one.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-medium text-xs">{sale.receiptNumber}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatShortDateTime(getTimestampMs(sale.createdAt, sale.createdAtMs))}
                    </td>
                    <td className="py-3 px-4 text-xs">{sale.cashierName}</td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-600 dark:text-slate-400">
                      {sale.paymentMethod === 'mobile' && sale.mobileProvider ? sale.mobileProvider : sale.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(sale.total, currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onViewSale(sale)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label={`View receipt ${sale.receiptNumber}`}
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Opening Float</th>
                <th className="py-3 px-4 text-right">Cash</th>
                <th className="py-3 px-4 text-right">Card / Mobile</th>
                <th className="py-3 px-4 text-right">Total Sales</th>
                <th className="py-3 px-4 text-right">Closing Drawer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {dailyCloses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No midnight reset archives yet. They are saved automatically each night at 00:00 or when closing the day.
                  </td>
                </tr>
              ) : (
                dailyCloses.map((dc) => (
                  <tr key={dc.dateKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs font-medium">{dc.dateKey}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{formatMoney(dc.openingFloat, currency)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{formatMoney(dc.cashTotal, currency)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{formatMoney(dc.cardTotal + dc.mobileTotal, currency)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatMoney(dc.totalSales, currency)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(dc.closingBalance, currency)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
