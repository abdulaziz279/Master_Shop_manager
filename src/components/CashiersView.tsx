import React, { useState } from 'react';
import { Check, Lock, LogIn, LogOut, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { DEFAULT_CURRENCY, formatMoney, getTodayKey, verifySecret } from '../lib/crypto';
import type { ActiveOperator, Cashier, CashierRole, Store } from '../types';
import { PasswordInput } from './PasswordInput';

interface CashiersViewProps {
  store: Store;
  cashiers: Cashier[];
  operator: ActiveOperator;
  isStoreOwner: boolean;
  onRegisterCashier: (input: { name: string; username: string; role: CashierRole; pin: string }) => Promise<void>;
  onUpdateCashierProtected: (
    cashierId: string,
    updates: { name: string; username: string; role: CashierRole; active: boolean; newPin?: string }
  ) => void;
  onDeleteCashier: (cashier: Cashier) => Promise<void>;
  onSwitchOperator: (next: ActiveOperator) => void;
  onSignOutCashier: (cashier: Cashier) => void;
  onResetToOwner: () => void;
}

export const CashiersView: React.FC<CashiersViewProps> = ({
  store,
  cashiers,
  operator,
  isStoreOwner,
  onRegisterCashier,
  onUpdateCashierProtected,
  onDeleteCashier,
  onSwitchOperator,
  onSignOutCashier,
  onResetToOwner,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<CashierRole>('cashier');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Owner edit cashier modal (triggers Manager Password prompt on submit)
  const [editing, setEditing] = useState<Cashier | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editRole, setEditRole] = useState<CashierRole>('cashier');
  const [editActive, setEditActive] = useState(true);
  const [editPin, setEditPin] = useState('');
  const [editErr, setEditErr] = useState('');

  // Cashier switch login modal
  const [loginTarget, setLoginTarget] = useState<Cashier | null>(null);
  const [loginPin, setLoginPin] = useState('');
  const [loginErr, setLoginErr] = useState('');

  // Cashier sign-out password modal
  const [signOutTarget, setSignOutTarget] = useState<Cashier | null>(null);
  const [signOutPin, setSignOutPin] = useState('');
  const [signOutErr, setSignOutErr] = useState('');

  const todayKey = getTodayKey();
  const currency = store.currency || DEFAULT_CURRENCY;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      setError('Enter cashier name and username.');
      return;
    }
    if (pin.length < 4) {
      setError('Cashier PIN/Password must be at least 4 digits/characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onRegisterCashier({ name: name.trim(), username: username.trim(), role, pin });
      setName('');
      setUsername('');
      setPin('');
      setRole('cashier');
      setShowAdd(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register cashier.');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (c: Cashier) => {
    setEditing(c);
    setEditName(c.name);
    setEditUsername(c.username);
    setEditRole(c.role);
    setEditActive(c.active);
    setEditPin('');
    setEditErr('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editName.trim() || !editUsername.trim()) {
      setEditErr('Name and username are required.');
      return;
    }
    if (editPin && editPin.length < 4) {
      setEditErr('New PIN must be at least 4 digits/characters.');
      return;
    }
    const targetId = editing.id;
    const payload = {
      name: editName.trim(),
      username: editUsername.trim(),
      role: editRole,
      active: editActive,
      ...(editPin ? { newPin: editPin } : {}),
    };
    setEditing(null);
    // Triggers manager password verification before modifying cashier details
    onUpdateCashierProtected(targetId, payload);
  };

  const handleCashierLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginTarget) return;
    const ok = await verifySecret(loginPin, loginTarget.pinHash);
    if (!ok) {
      setLoginErr('Incorrect cashier PIN.');
      return;
    }
    onSwitchOperator({
      id: loginTarget.id,
      name: loginTarget.name,
      role: loginTarget.role,
      username: loginTarget.username,
    });
    setLoginTarget(null);
    setLoginPin('');
    setLoginErr('');
  };

  const handleCashierSignOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signOutTarget) return;
    const ok = await verifySecret(signOutPin, signOutTarget.pinHash);
    if (!ok) {
      setSignOutErr('Incorrect cashier password / PIN.');
      return;
    }
    const target = signOutTarget;
    setSignOutTarget(null);
    setSignOutPin('');
    setSignOutErr('');
    onSignOutCashier(target);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Cashiers & Shifts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active operator: <span className="font-medium text-slate-800 dark:text-slate-200">{operator.name}</span> · Daily balances reset at midnight
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {operator.role !== 'owner' && isStoreOwner && (
            <button
              type="button"
              onClick={() => {
                const activeCashier = cashiers.find((c) => c.id === operator.id);
                if (activeCashier) {
                  setSignOutTarget(activeCashier);
                  setSignOutPin('');
                  setSignOutErr('');
                } else {
                  onResetToOwner();
                }
              }}
              className="h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Switch to Owner
            </button>
          )}
          {isStoreOwner && (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-emerald-700"
            >
              <UserPlus className="w-4 h-4" />
              Register Cashier
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>Share your store&apos;s Live Sync Key so cashiers on other phones or tablets can join this register and chat live:</span>
        <span className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100 shrink-0 select-all">
          {store.syncKey}
        </span>
      </div>

      {cashiers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No cashiers registered yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
            Register staff accounts so each cashier can log in with their own PIN and track daily sales separately.
          </p>
          {isStoreOwner && (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
            >
              Register First Cashier
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cashiers.map((c) => {
            const isActive = operator.id === c.id;
            const todaySales = c.lastActiveDate === todayKey ? c.dailySales : 0;
            const todayTx = c.lastActiveDate === todayKey ? c.dailyTransactions : 0;
            return (
              <div
                key={c.id}
                className={`rounded-2xl border bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 ${
                  isActive
                    ? 'border-emerald-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {c.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      @{c.username} · {c.role}{!c.active ? ' · Disabled' : ''}
                    </p>
                  </div>
                  {isActive && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" />
                      Active
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Sales Today</div>
                    <div className="text-lg font-bold font-mono tabular-nums">
                      {formatMoney(todaySales, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Receipts</div>
                    <div className="text-lg font-bold font-mono tabular-nums">{todayTx}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSignOutTarget(c);
                        setSignOutPin('');
                        setSignOutErr('');
                      }}
                      className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out Shift
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!c.active}
                      onClick={() => {
                        setLoginTarget(c);
                        setLoginPin('');
                        setLoginErr('');
                      }}
                      className="flex-1 h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-40"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Sign In Shift
                    </button>
                  )}
                  {isStoreOwner && (
                    <>
                      <button
                        type="button"
                        aria-label={`Edit ${c.name}`}
                        title="Edit cashier details (manager password protected)"
                        onClick={() => openEdit(c)}
                        className="h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 flex items-center justify-center"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${c.name}`}
                        title="Remove cashier"
                        onClick={() => void onDeleteCashier(c)}
                        className="h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">Register Cashier</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleRegister(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
                <input required type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sarah Mensah" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Username</label>
                <input required type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. sarah" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role</label>
                <select value={role} onChange={(e) => setRole(e.target.value as CashierRole)} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Shift PIN / Password (min 4)</label>
                <PasswordInput required value={pin} onChange={(e) => setPin(e.target.value)} placeholder="e.g. 1234" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono" />
              </div>
              {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300">Cancel</button>
                <button type="submit" disabled={busy} className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60">
                  {busy ? 'Registering...' : 'Register Cashier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">Edit Cashier Details</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manager password will be requested to save.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
                <input required type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Username</label>
                <input required type="text" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role</label>
                <select value={editRole} onChange={(e) => setEditRole(e.target.value as CashierRole)} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">New Shift PIN (leave blank to keep)</label>
                <PasswordInput value={editPin} onChange={(e) => setEditPin(e.target.value)} placeholder="Optional reset" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} className="w-4 h-4 accent-emerald-600" />
                <span>Account active (can sign into register)</span>
              </label>
              {editErr && <p className="text-xs text-rose-600 dark:text-rose-400">{editErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300">Cancel</button>
                <button type="submit" className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-emerald-700">
                  <Lock className="w-3.5 h-3.5" />
                  Verify & Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {loginTarget && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-semibold mb-1">Sign in as {loginTarget.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Enter shift PIN / password to switch operator.</p>
            <form onSubmit={(e) => void handleCashierLogin(e)} className="space-y-3">
              <PasswordInput
                autoFocus
                required
                value={loginPin}
                onChange={(e) => setLoginPin(e.target.value)}
                placeholder="Shift PIN"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
              />
              {loginErr && <p className="text-xs text-rose-600 dark:text-rose-400">{loginErr}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setLoginTarget(null)} className="h-10 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300">Cancel</button>
                <button type="submit" className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700">Start Shift</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {signOutTarget && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-semibold mb-1">Sign out {signOutTarget.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Enter {signOutTarget.name}&apos;s shift password / PIN to confirm signing out.
            </p>
            <form onSubmit={(e) => void handleCashierSignOut(e)} className="space-y-3">
              <PasswordInput
                autoFocus
                required
                value={signOutPin}
                onChange={(e) => setSignOutPin(e.target.value)}
                placeholder="Cashier password / PIN"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
              />
              {signOutErr && <p className="text-xs text-rose-600 dark:text-rose-400">{signOutErr}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSignOutTarget(null)} className="h-10 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300">Cancel</button>
                <button type="submit" className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90">
                  Sign Out
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
