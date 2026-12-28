import React, { useRef, useState } from 'react';
import {
  Bluetooth,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Printer,
  Shield,
  Smartphone,
  Store as StoreIcon,
  Sun,
  Trash2,
  Upload,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY } from '../lib/crypto';
import { usePWAInstall } from '../lib/pwa';
import { printTestSlipViaBluetooth } from '../lib/printer';
import type {
  ActiveOperator,
  AppTab,
  PrinterState,
  Store,
  StoreBackupPayload,
  UserAccount,
} from '../types';
import { PasswordInput } from './PasswordInput';

interface SettingsSidebarProps {
  open: boolean;
  onClose: () => void;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  store: Store | null;
  userAccount: UserAccount | null;
  operator: ActiveOperator;
  isStoreOwner: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  printer: PrinterState;
  onConnectPrinter: () => Promise<void>;
  onDisconnectPrinter: () => void;
  onChangePaperWidth: (w: 58 | 80) => void;
  onLockNow: () => void;
  onTogglePinEnabled: (enabled: boolean) => Promise<void>;
  onChangeStartupPin: (newPin: string) => Promise<void>;
  onRenameAccount: (newName: string) => Promise<void>;
  onUpdateStoreDetails: (updates: {
    name: string;
    currency: string;
    taxRate: number;
    address: string;
    phone: string;
    receiptFooter: string;
  }) => Promise<void>;
  onChangeManagerPassword: (newPassword: string) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (payload: StoreBackupPayload) => Promise<void>;
  onOpenWipeConfirm: () => void;
  onOpenDeleteStoreConfirm: () => void;
  onOpenDeleteAccountConfirm: () => void;
  onOpenLogout: () => void;
  onOpenJoinStore: () => void;
  onOpenAuthSetup: () => void;
  onOpenOperatorLogin?: () => void;
}

export const SettingsSidebar: React.FC<SettingsSidebarProps> = ({
  open,
  onClose,
  activeTab,
  onSelectTab,
  store,
  userAccount,
  operator,
  isStoreOwner,
  darkMode,
  onToggleDarkMode,
  printer,
  onConnectPrinter,
  onDisconnectPrinter,
  onChangePaperWidth,
  onLockNow,
  onTogglePinEnabled,
  onChangeStartupPin,
  onRenameAccount,
  onUpdateStoreDetails,
  onChangeManagerPassword,
  onExportBackup,
  onImportBackup,
  onOpenWipeConfirm,
  onOpenDeleteStoreConfirm,
  onOpenDeleteAccountConfirm,
  onOpenLogout,
  onOpenJoinStore,
  onOpenOperatorLogin,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [section, setSection] = useState<'main' | 'account' | 'store' | 'security' | 'printer'>('main');
  const [accountName, setAccountName] = useState(userAccount?.displayName || operator.name);
  const [storeName, setStoreName] = useState(store?.name || '');
  const [currency, setCurrency] = useState(store?.currency || DEFAULT_CURRENCY);
  const [taxRate, setTaxRate] = useState(String(store?.taxRate ?? 0));
  const [address, setAddress] = useState(store?.address || '');
  const [phone, setPhone] = useState(store?.phone || '');
  const [footer, setFooter] = useState(store?.receiptFooter || '');
  const [newPin, setNewPin] = useState('');
  const [newMgrPass, setNewMgrPass] = useState('');
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const syncFields = (target: typeof section) => {
    setMsg('');
    if (target === 'account') {
      setAccountName(userAccount?.displayName || operator.name);
      if (store) {
        setStoreName(store.name);
        setCurrency(store.currency || DEFAULT_CURRENCY);
        setAddress(store.address);
        setPhone(store.phone);
      }
    }
    if (target === 'store' && store) {
      setStoreName(store.name);
      setCurrency(store.currency || DEFAULT_CURRENCY);
      setTaxRate(String(store.taxRate));
      setAddress(store.address);
      setPhone(store.phone);
      setFooter(store.receiptFooter);
    }
    setSection(target);
  };

  const handleCopySyncKey = async () => {
    if (!store?.syncKey) return;
    try {
      await navigator.clipboard.writeText(store.syncKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setMsg(`Sync Key: ${store.syncKey}`);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StoreBackupPayload;
      if (!parsed || !Array.isArray(parsed.products)) {
        throw new Error('Invalid backup JSON format.');
      }
      await onImportBackup(parsed);
      setMsg('Store backup restored successfully.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex justify-start bg-slate-950/40 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        className="w-full max-w-[320px] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {section === 'main' && (store?.name || 'Master Shop Manager')}
              {section === 'account' && 'Account Settings'}
              {section === 'store' && 'Store Settings & Backup'}
              {section === 'security' && 'PIN & Password Security'}
              {section === 'printer' && 'Bluetooth Thermal Printer'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {operator.name} · {operator.role}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {section !== 'main' && (
              <button
                type="button"
                onClick={() => { setSection('main'); setMsg(''); }}
                className="px-2.5 h-8 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sidebar"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {msg && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {msg}
            </div>
          )}

          {section === 'main' && (
            <>
              <nav className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400 px-2 mb-1">Workspace</p>
                {([
                  ['pos', 'Register (POS)'],
                  ['dashboard', 'Daily Dashboard'],
                  ['inventory', 'Inventory'],
                  ['cashiers', 'Cashiers'],
                  ['chat', 'Live Team Chat'],
                  ['reports', 'Midnight Reports'],
                ] as Array<[AppTab, string]>).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { onSelectTab(id); onClose(); }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      activeTab === id
                        ? 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              {store && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">Live Sync Key (multi-device)</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold tracking-wide text-slate-900 dark:text-slate-100">
                      {store.syncKey}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySyncKey()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-400 px-2">Settings</p>
                <button
                  type="button"
                  onClick={() => syncFields('account')}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <User className="w-4 h-4 text-slate-500" />
                  Account Settings
                </button>
                <button
                  type="button"
                  onClick={() => syncFields('store')}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <StoreIcon className="w-4 h-4 text-slate-500" />
                  Store & Backup
                </button>
                <button
                  type="button"
                  onClick={() => syncFields('security')}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Shield className="w-4 h-4 text-slate-500" />
                  PIN & Passwords
                </button>
                <button
                  type="button"
                  onClick={() => syncFields('printer')}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-3">
                    <Bluetooth className="w-4 h-4 text-slate-500" />
                    Thermal Printer
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {printer.connected ? 'Paired' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenJoinStore}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <KeyRound className="w-4 h-4 text-slate-500" />
                  Switch / Join Store Key
                </button>
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-3">
                    {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-500" />}
                    {darkMode ? 'Light Mode' : 'Dark Mode'}
                  </span>
                  <span className="text-[11px] text-slate-400">{darkMode ? 'Dark' : 'Light'}</span>
                </button>
              </div>

              {!isInstalled && (isInstallable || isIOS) && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isInstallable) void install();
                      else setShowIOSGuide((v) => !v);
                    }}
                    className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 flex items-center justify-center gap-2"
                  >
                    <Smartphone className="w-4 h-4" />
                    {isInstallable ? 'Install App for Offline Use' : 'Install on iPhone / iPad'}
                  </button>
                  {showIOSGuide && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
                      In Safari, tap Share then choose Add to Home Screen.
                    </p>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                {store && onOpenOperatorLogin && (
                  <button
                    type="button"
                    onClick={() => { onOpenOperatorLogin(); onClose(); }}
                    className="w-full h-10 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-medium flex items-center justify-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Switch Login (Owner / Cashier)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { onLockNow(); onClose(); }}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock App (PIN)
                </button>
                <button
                  type="button"
                  onClick={() => { onOpenLogout(); onClose(); }}
                  className="w-full h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium flex items-center justify-center gap-2 hover:opacity-90"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </>
          )}

          {section === 'account' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rename Account</label>
                  <input
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                {store && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Store Name</label>
                      <input
                        type="text"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        disabled={!isStoreOwner}
                        placeholder="Your shop name"
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Shop Location / Address (on receipts)</label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        disabled={!isStoreOwner}
                        placeholder="e.g. Oxford Street, Osu, Accra"
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Shop Phone Number (on receipts)</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        disabled={!isStoreOwner}
                        placeholder="e.g. +233 24 000 0000"
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Currency</label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        disabled={!isStoreOwner}
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
                      >
                        {!CURRENCY_OPTIONS.some((o) => o.symbol === currency) && currency && (
                          <option value={currency}>Custom ({currency})</option>
                        )}
                        {CURRENCY_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.symbol}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await onRenameAccount(accountName.trim());
                    if (store && isStoreOwner) {
                      await onUpdateStoreDetails({
                        name: storeName.trim() || store.name,
                        currency: currency.trim() || DEFAULT_CURRENCY,
                        taxRate: store.taxRate,
                        address: address.trim(),
                        phone: phone.trim(),
                        receiptFooter: store.receiptFooter,
                      });
                    }
                    setMsg('Account and store settings saved.');
                  }}
                  className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                >
                  Save Account Settings
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <div>Email: <span className="text-slate-900 dark:text-slate-200">{userAccount?.email || 'Local/Cashier'}</span></div>
                <div>Role: <span className="text-slate-900 dark:text-slate-200 capitalize">{operator.role}</span></div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">Danger Zone</p>
                {isStoreOwner && store && (
                  <button
                    type="button"
                    onClick={() => { onOpenWipeConfirm(); onClose(); }}
                    className="w-full h-10 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Wipe All Account Data
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { onOpenDeleteAccountConfirm(); onClose(); }}
                  className="w-full h-10 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Account
                </button>
              </div>
            </div>
          )}

          {section === 'store' && store && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Store Name</label>
                  <input type="text" value={storeName} onChange={(e) => setStoreName(e.target.value)} disabled={!isStoreOwner} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60" />
                </div>
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      disabled={!isStoreOwner}
                      className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
                    >
                      {!CURRENCY_OPTIONS.some((o) => o.symbol === currency) && currency && (
                        <option value={currency}>Custom ({currency})</option>
                      )}
                      {CURRENCY_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.symbol}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tax %</label>
                    <input type="number" step="0.1" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} disabled={!isStoreOwner} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono disabled:opacity-60" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Shop Location / Address (on receipts)</label>
                  <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} disabled={!isStoreOwner} placeholder="e.g. Oxford Street, Osu, Accra" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone</label>
                  <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!isStoreOwner} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Receipt Footer</label>
                  <input type="text" value={footer} onChange={(e) => setFooter(e.target.value)} disabled={!isStoreOwner} className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60" />
                </div>
                {isStoreOwner && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateStoreDetails({
                        name: storeName.trim() || store.name,
                        currency: currency.trim() || DEFAULT_CURRENCY,
                        taxRate: Number(taxRate) || 0,
                        address: address.trim(),
                        phone: phone.trim(),
                        receiptFooter: footer.trim(),
                      });
                      setMsg('Store details saved.');
                    }}
                    className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                  >
                    Save Store Settings
                  </button>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Store Backup</p>
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download JSON Backup
                </button>
                <input ref={fileRef} type="file" accept="application/json" onChange={(e) => void handleFileChange(e)} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore from Backup
                </button>
              </div>

              {isStoreOwner && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => { onOpenDeleteStoreConfirm(); onClose(); }}
                    className="w-full h-10 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Store
                  </button>
                </div>
              )}
            </div>
          )}

          {section === 'security' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <label className="flex items-center justify-between text-xs font-medium">
                  <span>Require PIN on Startup</span>
                  <input
                    type="checkbox"
                    checked={userAccount?.pinEnabled ?? true}
                    onChange={(e) => void onTogglePinEnabled(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
                <PasswordInput
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="New 4-digit PIN"
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                />
                <button
                  type="button"
                  disabled={newPin.length !== 4}
                  onClick={async () => {
                    await onChangeStartupPin(newPin);
                    setNewPin('');
                    setMsg('Startup PIN updated.');
                  }}
                  className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                >
                  Update Startup PIN
                </button>
              </div>

              {isStoreOwner && store && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <p className="text-xs font-semibold">Manager Action Password</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Protects adding, editing, and deleting inventory items as well as store wipe actions.
                  </p>
                  <PasswordInput
                    value={newMgrPass}
                    onChange={(e) => setNewMgrPass(e.target.value)}
                    placeholder="New manager password (min 4 chars)"
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <button
                    type="button"
                    disabled={newMgrPass.length < 4}
                    onClick={async () => {
                      await onChangeManagerPassword(newMgrPass);
                      setNewMgrPass('');
                      setMsg('Manager password updated.');
                    }}
                    className="w-full h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50"
                  >
                    Update Manager Password
                  </button>
                </div>
              )}
            </div>
          )}

          {section === 'printer' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs space-y-1">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {printer.connected ? `Connected: ${printer.deviceName}` : 'No printer paired'}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {printer.statusMessage || 'Pair a 58mm or 80mm ESC/POS Bluetooth thermal printer via Chrome / Android.'}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Paper Width</p>
                <div className="grid grid-cols-2 gap-2">
                  {([58, 80] as Array<58 | 80>).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onChangePaperWidth(w)}
                      className={`h-10 rounded-xl text-xs font-medium border transition-colors ${
                        printer.paperWidth === w
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {w}mm Roll
                    </button>
                  ))}
                </div>
              </div>

              {printer.connected ? (
                <div className="space-y-2">
                  {store && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await printTestSlipViaBluetooth(store, printer.paperWidth);
                          setMsg('Test slip sent to printer.');
                        } catch (err) {
                          setMsg(err instanceof Error ? err.message : 'Test print failed.');
                        }
                      }}
                      className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-medium flex items-center justify-center gap-2 hover:bg-emerald-700"
                    >
                      <Printer className="w-4 h-4" />
                      Print Test Slip
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDisconnectPrinter}
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    Disconnect Printer
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onConnectPrinter();
                      setMsg('Bluetooth printer connected.');
                    } catch (err) {
                      setMsg(err instanceof Error ? err.message : 'Pairing cancelled or failed.');
                    }
                  }}
                  className="w-full h-11 rounded-xl bg-emerald-600 text-white text-xs font-medium flex items-center justify-center gap-2 hover:bg-emerald-700"
                >
                  <Bluetooth className="w-4 h-4" />
                  Pair Bluetooth Printer
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
