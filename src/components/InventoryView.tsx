import React, { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { DEFAULT_CURRENCY, formatMoney } from '../lib/crypto';
import type { Product, Store } from '../types';

interface InventoryViewProps {
  store: Store;
  products: Product[];
  onSaveProductProtected: (input: {
    id?: string;
    name: string;
    sku: string;
    category: string;
    price: number;
    cost: number;
    stock: number;
    lowStockThreshold: number;
    barcode: string;
    unit: string;
  }) => void;
  onDeleteProductProtected: (product: Product) => void;
  externalAddSignal?: number;
}

const DEFAULT_CATEGORIES = [
  'General',
  'Beverages',
  'Snacks',
  'Dairy',
  'Bakery',
  'Groceries',
  'Household',
  'Personal Care',
  'Electronics',
  'Stationery',
  'Health',
  'Clothing',
];

function computeNextSku(category: string, existing: Product[]): string {
  const clean = category.replace(/[^a-zA-Z]/g, '').toUpperCase();
  const prefix = (clean.slice(0, 3) || 'ITM').padEnd(3, 'X');
  let maxNum = 0;
  for (const p of existing) {
    const m = p.sku.toUpperCase().match(new RegExp(`^${prefix}-(\\d+)$`));
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

function generateAutoBarcode(existing: Product[]): string {
  const used = new Set(existing.map((p) => p.barcode));
  // EAN-13-style shop barcode with check digit starting with 200 (internal retail range)
  for (let attempt = 0; attempt < 25; attempt++) {
    const timePart = String(Date.now()).slice(-6);
    const randArr = new Uint32Array(1);
    crypto.getRandomValues(randArr);
    const randPart = String(randArr[0] % 1000).padStart(3, '0');
    const body12 = `200${timePart}${randPart}`;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const d = Number(body12[i]);
      sum += i % 2 === 0 ? d : d * 3;
    }
    const check = (10 - (sum % 10)) % 10;
    const candidate = `${body12}${check}`;
    if (!used.has(candidate)) return candidate;
  }
  return `200${String(Date.now()).slice(-10)}`;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  store,
  products,
  onSaveProductProtected,
  onDeleteProductProtected,
}) => {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [skuManual, setSkuManual] = useState(false);
  const [barcodeManual, setBarcodeManual] = useState(false);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'General',
    price: '',
    cost: '',
    stock: '',
    lowStockThreshold: '5',
    barcode: '',
    unit: 'unit',
  });

  const currency = store.currency || DEFAULT_CURRENCY;

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openAdd = () => {
    const defaultCat = 'General';
    setEditing(null);
    setCustomCategoryMode(false);
    setSkuManual(false);
    setBarcodeManual(false);
    setForm({
      name: '',
      sku: computeNextSku(defaultCat, products),
      category: defaultCat,
      price: '',
      cost: '',
      stock: '10',
      lowStockThreshold: '5',
      barcode: generateAutoBarcode(products),
      unit: 'unit',
    });
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setCustomCategoryMode(false);
    setSkuManual(true);
    setBarcodeManual(Boolean(p.barcode));
    setForm({
      name: p.name,
      sku: p.sku || computeNextSku(p.category, products),
      category: p.category || 'General',
      price: String(p.price),
      cost: String(p.cost),
      stock: String(p.stock),
      lowStockThreshold: String(p.lowStockThreshold),
      barcode: p.barcode || generateAutoBarcode(products),
      unit: p.unit,
    });
    setShowForm(true);
  };

  const handleCategoryChange = (nextCategory: string) => {
    if (nextCategory === '__custom__') {
      setCustomCategoryMode(true);
      setForm((prev) => ({
        ...prev,
        category: '',
      }));
      return;
    }
    setCustomCategoryMode(false);
    setForm((prev) => ({
      ...prev,
      category: nextCategory,
      sku: !editing && !skuManual ? computeNextSku(nextCategory, products) : prev.sku,
      barcode: !editing && !barcodeManual && !prev.barcode ? generateAutoBarcode(products) : prev.barcode,
    }));
  };

  const handleCustomCategoryInput = (val: string) => {
    setForm((prev) => ({
      ...prev,
      category: val,
      sku: !editing && !skuManual && val.trim().length >= 2 ? computeNextSku(val.trim(), products) : prev.sku,
    }));
  };

  const handleNameChange = (val: string) => {
    setForm((prev) => ({
      ...prev,
      name: val,
      sku: !editing && !skuManual ? computeNextSku(prev.category || val || 'General', products) : prev.sku,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const finalCat = form.category.trim() || 'General';
    const finalSku = form.sku.trim() || computeNextSku(finalCat, products);
    const finalBarcode = form.barcode.trim() || generateAutoBarcode(products);
    onSaveProductProtected({
      id: editing?.id,
      name: form.name.trim(),
      sku: finalSku,
      category: finalCat,
      price: Number(form.price) || 0,
      cost: Number(form.cost) || 0,
      stock: Math.floor(Number(form.stock) || 0),
      lowStockThreshold: Math.floor(Number(form.lowStockThreshold) || 0),
      barcode: finalBarcode,
      unit: form.unit.trim() || 'unit',
    });
    setShowForm(false);
  };

  const totalUnits = products.reduce((s, p) => s + p.stock, 0);
  const stockValue = products.reduce((s, p) => s + p.price * p.stock, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Inventory</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {products.length} products · {totalUnits} units · Retail value {formatMoney(stockValue, currency)}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-emerald-700 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Product
          <Lock className="w-3 h-3 opacity-80" />
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by product name, SKU, category, or barcode..."
          className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4 text-right">Price</th>
              <th className="py-3 px-4 text-right">Cost</th>
              <th className="py-3 px-4 text-right">Stock</th>
              <th className="py-3 px-4 text-right">Protected Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500 text-xs">
                  No inventory items match your filter.
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const low = p.stock <= p.lowStockThreshold;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.sku || 'No SKU'}
                        {p.barcode ? ` · ${p.barcode}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 text-xs">
                      {p.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatMoney(p.price, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {formatMoney(p.cost, currency)}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${low ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}`}>
                      {p.stock} {p.unit}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit item (password protected)"
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProductProtected(p)}
                          title="Delete item (password protected)"
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 my-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">
                  {editing ? 'Edit Product' : 'Add New Product'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  SKU and barcode auto-update; manager password is requested to save.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Product Name</label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Bottled Water"
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
                  {customCategoryMode ? (
                    <div className="flex gap-1">
                      <input
                        autoFocus
                        required
                        type="text"
                        value={form.category}
                        onChange={(e) => handleCustomCategoryInput(e.target.value)}
                        placeholder="Custom name"
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                      />
                      <button
                        type="button"
                        title="Back to list"
                        onClick={() => handleCategoryChange('General')}
                        className="h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        List
                      </button>
                    </div>
                  ) : (
                    <select
                      value={categoryOptions.includes(form.category) ? form.category : '__custom__'}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      <option value="__custom__">+ Custom category…</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Unit</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="unit, bottle"
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Selling Price ({currency})</label>
                  <input required type="number" step="0.01" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Cost Price ({currency})</label>
                  <input type="number" step="0.01" min="0" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stock Qty</label>
                  <input required type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Low Stock Alert</label>
                  <input type="number" min="0" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    <span>SKU (Auto)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSkuManual(false);
                        setForm((prev) => ({
                          ...prev,
                          sku: computeNextSku(prev.category || 'General', products),
                        }));
                      }}
                      title="Regenerate SKU"
                      className="text-emerald-600 dark:text-emerald-400 hover:opacity-80 inline-flex items-center gap-0.5 text-[10px]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Auto
                    </button>
                  </label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => {
                      setSkuManual(true);
                      setForm({ ...form, sku: e.target.value.toUpperCase() });
                    }}
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    <span>Barcode (Auto)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setBarcodeManual(false);
                        setForm((prev) => ({
                          ...prev,
                          barcode: generateAutoBarcode(products),
                        }));
                      }}
                      title="Regenerate Barcode"
                      className="text-emerald-600 dark:text-emerald-400 hover:opacity-80 inline-flex items-center gap-0.5 text-[10px]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Auto
                    </button>
                  </label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => {
                      setBarcodeManual(true);
                      setForm({ ...form, barcode: e.target.value });
                    }}
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-emerald-700"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {editing ? 'Verify & Update' : 'Verify & Add'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
