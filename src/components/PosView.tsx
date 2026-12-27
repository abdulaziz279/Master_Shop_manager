import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { DEFAULT_CURRENCY, formatMoney } from '../lib/crypto';
import type {
  CartItem,
  MobileMoneyProvider,
  PaymentMethod,
  Product,
  Store,
} from '../types';

const MOBILE_OPERATORS: MobileMoneyProvider[] = [
  'MTN Mobile Money',
  'Telecel Cash',
  'AirtelTigo Cash (AT Cash)',
];

interface PosViewProps {
  store: Store;
  products: Product[];
  cart: CartItem[];
  onAddToCart: (product: Product) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;
  onCheckout: (
    paymentMethod: PaymentMethod,
    amountPaid: number,
    mobileProvider?: MobileMoneyProvider
  ) => Promise<void>;
  onRequestAddProduct: () => void;
}

export const PosView: React.FC<PosViewProps> = ({
  store,
  products,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  onClearCart,
  onCheckout,
  onRequestAddProduct,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [mobileProvider, setMobileProvider] = useState<MobileMoneyProvider>('MTN Mobile Money');
  const [cashTendered, setCashTendered] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [error, setError] = useState('');

  const currency = store.currency || DEFAULT_CURRENCY;

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => set.add(p.category || 'General'));
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, category, search]);

  const subtotal = useMemo(
    () => Number(cart.reduce((sum, item) => sum + item.product.price * item.qty, 0).toFixed(2)),
    [cart]
  );
  const tax = useMemo(
    () => Number(((subtotal * (store.taxRate || 0)) / 100).toFixed(2)),
    [subtotal, store.taxRate]
  );
  const total = Number((subtotal + tax).toFixed(2));
  const itemCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const paidAmount = paymentMethod === 'cash' && cashTendered ? Number(cashTendered) : total;
  const changeDue = Math.max(0, Number((paidAmount - total).toFixed(2)));

  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    if (paymentMethod === 'cash' && paidAmount < total) {
      setError('Cash tendered is less than the total due.');
      return;
    }
    setError('');
    setCheckingOut(true);
    try {
      await onCheckout(
        paymentMethod,
        paidAmount,
        paymentMethod === 'mobile' ? mobileProvider : undefined
      );
      setCashTendered('');
      setMobileCartOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setCheckingOut(false);
    }
  };

  const cartPanel = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Current Order</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </p>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline px-2 py-1"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-3 space-y-2 min-h-[160px] max-h-[38vh] lg:max-h-none">
        {cart.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Tap any product to add it to this order.
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.product.id}
              className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/70"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate text-slate-900 dark:text-slate-100">
                  {item.product.name}
                </div>
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  {formatMoney(item.product.price, currency)} · {(item.product.price * item.qty).toFixed(2)}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => onUpdateQty(item.product.id, -1)}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-sm font-mono font-semibold tabular-nums">
                  {item.qty}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={item.qty >= item.product.stock}
                  onClick={() => onUpdateQty(item.product.id, 1)}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Remove item"
                  onClick={() => onRemoveFromCart(item.product.id)}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="space-y-1 text-sm tabular-nums">
          <div className="flex justify-between text-slate-500 dark:text-slate-400">
            <span>Subtotal</span>
            <span className="font-mono">{formatMoney(subtotal, currency)}</span>
          </div>
          {store.taxRate > 0 && (
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>Tax ({store.taxRate}%)</span>
              <span className="font-mono">{formatMoney(tax, currency)}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold text-slate-900 dark:text-slate-100 pt-1">
            <span>Total</span>
            <span className="font-mono">{formatMoney(total, currency)}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {(['cash', 'card', 'mobile'] as PaymentMethod[]).map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => { setPaymentMethod(method); setError(''); }}
              className={`py-2 text-xs font-medium rounded-lg capitalize transition-colors ${
                paymentMethod === method
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {method === 'mobile' ? 'Mobile Money' : method}
            </button>
          ))}
        </div>

        {paymentMethod === 'mobile' && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Select Mobile Money Operator
            </p>
            <div className="space-y-1.5">
              {MOBILE_OPERATORS.map((op) => {
                const selected = mobileProvider === op;
                return (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setMobileProvider(op)}
                    className={`w-full h-10 px-3 rounded-xl border text-left text-xs font-medium transition-colors flex items-center justify-between ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{op}</span>
                    <span className="text-[11px]">{selected ? 'Selected' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {paymentMethod === 'cash' && total > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                value={cashTendered}
                onChange={(e) => setCashTendered(e.target.value)}
                placeholder={`Paid (${formatMoney(total, currency)})`}
                className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => setCashTendered(total.toFixed(2))}
                className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Exact
              </button>
            </div>
            {changeDue > 0 && (
              <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                <span>Change Due</span>
                <span>{formatMoney(changeDue, currency)}</span>
              </div>
            )}
          </div>
        )}

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <button
          type="button"
          disabled={cart.length === 0 || checkingOut}
          onClick={() => void handleCompleteSale()}
          className="w-full h-12 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition-all disabled:opacity-40"
        >
          {checkingOut ? 'Processing Sale...' : `Charge ${formatMoney(total, currency)} & Print`}
        </button>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products, SKU, or barcode..."
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={onRequestAddProduct}
            className="h-11 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            + Add Item
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                category === cat
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No matching products</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
              Add your first product or clear the search filter.
            </p>
            <button
              type="button"
              onClick={onRequestAddProduct}
              className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
            >
              Add Product
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filtered.map((product) => {
              const inCart = cart.find((c) => c.product.id === product.id)?.qty || 0;
              const outOfStock = product.stock <= 0;
              const lowStock = product.stock > 0 && product.stock <= product.lowStockThreshold;
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock || inCart >= product.stock}
                  onClick={() => onAddToCart(product)}
                  className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3 hover:border-emerald-500 dark:hover:border-emerald-500 active:scale-[0.98] transition-all disabled:opacity-50 min-h-[124px]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {product.category}
                      </span>
                      {inCart > 0 && (
                        <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          ×{inCart}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 line-clamp-2 leading-snug">
                      {product.name}
                    </h3>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(product.price, currency)}
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        outOfStock
                          ? 'text-rose-600 dark:text-rose-400'
                          : lowStock
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {outOfStock ? 'Out' : `${product.stock} left`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop cart panel */}
      <div className="hidden lg:block lg:col-span-4 sticky top-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 min-h-[520px]">
        {cartPanel}
      </div>

      {/* Mobile cart floating trigger */}
      {itemCount > 0 && !mobileCartOpen && (
        <div className="lg:hidden fixed bottom-20 left-4 right-4 z-30">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full h-12 rounded-xl bg-emerald-600 text-white px-4 flex items-center justify-between text-sm font-semibold shadow-lg active:scale-[0.98] transition-transform"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
            <span className="font-mono tabular-nums">{formatMoney(total, currency)} →</span>
          </button>
        </div>
      )}

      {/* Mobile cart sheet */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[65] bg-slate-950/50 backdrop-blur-[1px] flex items-end"
          onClick={() => setMobileCartOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 flex flex-col overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 shrink-0" />
            {cartPanel}
          </div>
        </div>
      )}
    </div>
  );
};
