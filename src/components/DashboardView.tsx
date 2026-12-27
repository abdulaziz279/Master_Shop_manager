import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DEFAULT_CURRENCY, formatMoney, getTimestampMs, getTodayKey } from '../lib/crypto';
import type { Cashier, Product, Sale, Store } from '../types';

interface DashboardViewProps {
  store: Store;
  products: Product[];
  sales: Sale[];
  cashiers: Cashier[];
  onResetDay: (newFloat: number) => Promise<void>;
  onOpenInventory: () => void;
  onViewSale: (sale: Sale) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  store,
  products,
  sales,
  cashiers,
  onResetDay,
  onOpenInventory,
  onViewSale,
}) => {
  const [floatInput, setFloatInput] = useState(String(store.openingFloat || 0));
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetting, setResetting] = useState(false);

  const todayKey = getTodayKey();
  const currency = store.currency || DEFAULT_CURRENCY;

  const stats = useMemo(() => {
    const todaySales = sales.filter((s) => s.dateKey === todayKey);
    const revenue = todaySales.reduce((s, r) => s + r.total, 0);
    const itemsSold = todaySales.reduce(
      (s, r) => s + r.items.reduce((a, i) => a + i.qty, 0),
      0
    );
    const cashTotal = todaySales
      .filter((s) => s.paymentMethod === 'cash')
      .reduce((s, r) => s + r.total, 0);
    const cardTotal = todaySales
      .filter((s) => s.paymentMethod === 'card')
      .reduce((s, r) => s + r.total, 0);
    const mobileTotal = todaySales
      .filter((s) => s.paymentMethod === 'mobile')
      .reduce((s, r) => s + r.total, 0);

    const hourly = new Array(24).fill(0) as number[];
    todaySales.forEach((s) => {
      const hour = new Date(getTimestampMs(s.createdAt, s.createdAtMs)).getHours();
      hourly[hour] += s.total;
    });

    const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
    todaySales.forEach((s) => {
      s.items.forEach((i) => {
        const cur = productMap.get(i.productId) || { name: i.name, qty: 0, revenue: 0 };
        cur.qty += i.qty;
        cur.revenue += i.lineTotal;
        productMap.set(i.productId, cur);
      });
    });
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const lowStock = products.filter((p) => p.stock <= p.lowStockThreshold);

    return {
      todaySales,
      revenue,
      itemsSold,
      cashTotal,
      cardTotal,
      mobileTotal,
      hourly,
      topProducts,
      lowStock,
      drawerBalance: (store.openingFloat || 0) + cashTotal,
    };
  }, [sales, products, store.openingFloat, todayKey]);

  const maxHour = Math.max(10, ...stats.hourly);

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await onResetDay(Math.max(0, Number(floatInput) || 0));
      setShowResetBox(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Daily Overview</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {todayKey} · Balances reset automatically at midnight (00:00)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowResetBox((v) => !v)}
          className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Close Day & Reset
        </button>
      </div>

      {showResetBox && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Archive Today & Reset Shift Balances</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Saves today&apos;s totals to Midnight Reports and resets cashier daily counters to zero.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">New Opening Float</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={floatInput}
                onChange={(e) => setFloatInput(e.target.value)}
                className="w-28 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={resetting}
              onClick={() => void handleConfirmReset()}
              className="h-10 px-4 rounded-xl bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
            >
              {resetting ? 'Resetting...' : 'Confirm Reset'}
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-slate-100">
            {formatMoney(stats.revenue, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {stats.todaySales.length} receipts
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Drawer Balance</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {formatMoney(stats.drawerBalance, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Float {formatMoney(store.openingFloat, currency)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Items Sold</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-slate-100">
            {stats.itemsSold}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {cashiers.filter((c) => c.active).length} active cashiers
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Low Stock Alerts</div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${stats.lowStock.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}`}>
            {stats.lowStock.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            of {products.length} tracked SKUs
          </div>
        </div>
      </div>

      {/* Hourly Sales Chart & Payment Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Sales by Hour (Today)</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Peak {formatMoney(maxHour === 10 && stats.revenue === 0 ? 0 : Math.max(...stats.hourly), currency)}
            </span>
          </div>
          <div className="flex items-end gap-1.5 h-44 pt-4">
            {stats.hourly.map((val, h) => {
              const pct = val > 0 ? Math.max(8, Math.round((val / maxHour) * 100)) : 2;
              return (
                <div key={h} className="flex-1 flex flex-col items-center gap-1.5 group relative">
                  <div
                    className={`w-full rounded-t-md transition-colors ${
                      val > 0
                        ? 'bg-emerald-600 dark:bg-emerald-500 group-hover:bg-emerald-500 dark:group-hover:bg-emerald-400'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                    style={{ height: `${pct}%` }}
                    title={`${h}:00 — ${formatMoney(val, currency)}`}
                  />
                  <span className="text-[9px] font-mono text-slate-400 tabular-nums">
                    {h % 4 === 0 ? h : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Payment Breakdown</h2>
          {([
            ['Cash', stats.cashTotal, 'bg-emerald-600'],
            ['Card', stats.cardTotal, 'bg-sky-600'],
            ['Mobile', stats.mobileTotal, 'bg-indigo-600'],
          ] as Array<[string, number, string]>).map(([label, amount, barClass]) => {
            const pct = stats.revenue > 0 ? Math.round((amount / stats.revenue) * 100) : 0;
            return (
              <div key={label} className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">{label}</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {formatMoney(amount, currency)} · {pct}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top Selling & Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold mb-3">Recent Sales Today</h2>
          {stats.todaySales.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No sales recorded today yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.todaySales.slice(0, 6).map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  onClick={() => onViewSale(sale)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div>
                    <div className="text-sm font-medium font-mono">{sale.receiptNumber}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {sale.cashierName} · {sale.paymentMethod}
                    </div>
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums">
                    {formatMoney(sale.total, currency)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Low Stock Watchlist</h2>
            <button
              type="button"
              onClick={onOpenInventory}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Manage Stock
            </button>
          </div>
          {stats.lowStock.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">All inventory levels are healthy.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.lowStock.slice(0, 6).map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{item.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Alert at {item.lowStockThreshold} {item.unit}
                    </div>
                  </div>
                  <span className="text-sm font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                    {item.stock} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
