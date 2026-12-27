import React, { useState } from 'react';
import { LogOut, X } from 'lucide-react';
import { formatMoney, verifySecret } from '../lib/crypto';
import type { ActiveOperator, Store } from '../types';
import { PasswordInput } from './PasswordInput';

interface LogoutModalProps {
  open: boolean;
  operator: ActiveOperator;
  cashierPinHash?: string;
  store: Store | null;
  todayRevenue: number;
  todayTransactions: number;
  onConfirmLogout: () => void;
  onClose: () => void;
}

export const LogoutModal: React.FC<LogoutModalProps> = ({
  open,
  operator,
  cashierPinHash,
  store,
  todayRevenue,
  todayTransactions,
  onConfirmLogout,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const requiresCashierPassword = Boolean(operator.role !== 'owner' && cashierPinHash);

  const handleConfirm = async () => {
    if (requiresCashierPassword && cashierPinHash) {
      if (!pin) {
        setError('Enter your cashier password / PIN to sign out.');
        return;
      }
      setBusy(true);
      const ok = await verifySecret(pin, cashierPinHash);
      setBusy(false);
      if (!ok) {
        setError('Incorrect cashier password / PIN.');
        return;
      }
    }
    setPin('');
    setError('');
    onConfirmLogout();
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center">
              <LogOut className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Sign out of Master Shop Manager?</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{operator.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { setPin(''); setError(''); onClose(); }}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {store && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 mb-4 grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Sales</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {formatMoney(todayRevenue, store.currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Transactions</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {todayTransactions}
              </div>
            </div>
          </div>
        )}

        {requiresCashierPassword && (
          <div className="mb-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Cashier Password / PIN Required
            </label>
            <PasswordInput
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder={`Enter ${operator.name}'s password`}
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {error && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">{error}</p>}
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          All synced sales and inventory changes remain safely backed up in Firebase cloud storage and offline cache.
        </p>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => { setPin(''); setError(''); onClose(); }}
            className="h-10 px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            {busy ? 'Verifying...' : 'Sign Out'}
          </button>
        </div>
      </div>
    </div>
  );
};
