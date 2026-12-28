import React, { useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldCheck,
  Store as StoreIcon,
  UserCheck,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY, verifySecret } from '../lib/crypto';
import type { ActiveOperator, Cashier, Store } from '../types';
import { PasswordInput } from './PasswordInput';

type AuthView = 'login' | 'register' | 'forgot' | 'recover' | 'setupStore' | 'joinStore';
type LoginRole = 'owner' | 'cashier';

interface AuthModalProps {
  open: boolean;
  initialView?: AuthView;
  isAuthenticated: boolean;
  currentStore: Store | null;
  cashiers?: Cashier[];
  operator?: ActiveOperator;
  isStoreOwner?: boolean;
  onClose?: () => void;
  canClose?: boolean;
  onSetupStore: (params: {
    storeName: string;
    address: string;
    phone: string;
    currency: string;
    taxRate: number;
    managerPassword: string;
    openingFloat: number;
    seedDemoProducts: boolean;
  }) => Promise<string>;
  onJoinStore: (syncKey: string) => Promise<void>;
  onCashierLogin?: (cashier: Cashier) => void;
  onOwnerSwitch?: () => void;
  onStayInLogin?: () => void;
  onResetManagerPassword?: (newPassword: string) => Promise<void>;
}

function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In above, or enable Email/Password under Authentication → Sign-in method.';
  }
  if (raw.includes('invalid-credential') || raw.includes('wrong-password')) {
    return 'Incorrect email or password.';
  }
  if (raw.includes('user-not-found')) {
    return 'No account found with that email address.';
  }
  if (raw.includes('email-already-in-use')) {
    return 'An account with this email already exists. Try logging in.';
  }
  if (raw.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (raw.includes('weak-password')) {
    return 'Password should be at least 6 characters.';
  }
  return raw.replace(/^Firebase:\s*/i, '');
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialView = 'login',
  isAuthenticated,
  currentStore,
  cashiers = [],
  operator,
  isStoreOwner = false,
  onClose,
  canClose = false,
  onSetupStore,
  onJoinStore,
  onCashierLogin,
  onOwnerSwitch,
  onStayInLogin,
  onResetManagerPassword,
}) => {
  const [view, setView] = useState<AuthView>(initialView);
  const [loginRole, setLoginRole] = useState<LoginRole>('owner');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Cashier login fields
  const [selectedCashierId, setSelectedCashierId] = useState('');
  const [cashierUsername, setCashierUsername] = useState('');
  const [cashierPin, setCashierPin] = useState('');
  const [cashierSyncKey, setCashierSyncKey] = useState('');
  const [showDeviceLinkForm, setShowDeviceLinkForm] = useState(false);

  // Owner switch verification (when a cashier is currently active on a shared device)
  const [ownerSwitchPassword, setOwnerSwitchPassword] = useState('');

  // Store setup fields
  const [storeName, setStoreName] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [taxRate, setTaxRate] = useState('0');
  const [managerPassword, setManagerPassword] = useState('');
  const [openingFloat, setOpeningFloat] = useState('0');
  const [seedDemo, setSeedDemo] = useState(true);
  const [createdRecoveryKey, setCreatedRecoveryKey] = useState('');

  // Join store
  const [syncKeyInput, setSyncKeyInput] = useState('');

  // Recovery
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newMgrPassword, setNewMgrPassword] = useState('');

  const activeCashiers = useMemo(
    () => cashiers.filter((c) => c.active),
    [cashiers]
  );

  // Sync view when modal opens or initialView changes
  useEffect(() => {
    if (open) {
      setView(initialView);
      setError('');
      setNotice('');
      setCashierPin('');
      setOwnerSwitchPassword('');
    }
  }, [open, initialView]);

  // Keep selected cashier valid when cashiers list loads/changes
  useEffect(() => {
    if (activeCashiers.length === 0) {
      setSelectedCashierId('');
      return;
    }
    if (!selectedCashierId || !activeCashiers.some((c) => c.id === selectedCashierId)) {
      setSelectedCashierId(activeCashiers[0].id);
    }
  }, [activeCashiers, selectedCashierId]);

  if (!open) return null;

  const activeView: AuthView =
    !isAuthenticated && (view === 'setupStore' || view === 'joinStore') ? 'login' : view;

  const switchRole = (next: LoginRole) => {
    setLoginRole(next);
    setError('');
    setNotice('');
    setCashierPin('');
    setOwnerSwitchPassword('');
    setShowDeviceLinkForm(false);
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithPopup(auth, googleProvider);
      if (loginRole === 'cashier') {
        const trimmedKey = cashierSyncKey.trim().toUpperCase();
        onStayInLogin?.();
        if (trimmedKey) {
          await onJoinStore(trimmedKey);
          setCashierSyncKey('');
          setNotice('Connected to store. Select your cashier profile and enter your Shift PIN.');
        } else if (!currentStore) {
          setView('joinStore');
          setNotice('Signed in. Enter the store Live Sync Key to load your cashier profile.');
        }
      } else if (!currentStore) {
        setView('setupStore');
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!currentStore) setView('setupStore');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore) return;
    setError('');
    setNotice('');

    if (operator?.role === 'owner' && isStoreOwner) {
      onClose?.();
      return;
    }

    if (!currentStore.managerPasswordHash) {
      onOwnerSwitch?.();
      onClose?.();
      return;
    }

    setBusy(true);
    try {
      const ok = await verifySecret(ownerSwitchPassword, currentStore.managerPasswordHash);
      if (!ok) {
        setError('Incorrect manager password.');
        return;
      }
      setOwnerSwitchPassword('');
      onOwnerSwitch?.();
      onClose?.();
    } catch {
      setError('Could not verify manager password.');
    } finally {
      setBusy(false);
    }
  };

  const handleCashierDeviceAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      const trimmedKey = cashierSyncKey.trim().toUpperCase();
      onStayInLogin?.();
      if (trimmedKey) {
        await onJoinStore(trimmedKey);
        setCashierSyncKey('');
        setNotice('Store connected. Select your cashier profile and enter your Shift PIN.');
      } else if (!currentStore) {
        setView('joinStore');
        setNotice('Signed in. Enter the store Live Sync Key to join as a cashier.');
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCashierShiftLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (activeCashiers.length === 0) {
      setError('No active cashiers found for this store yet.');
      return;
    }

    const target =
      activeCashiers.find((c) => c.id === selectedCashierId) ||
      activeCashiers.find(
        (c) => c.username.toLowerCase() === cashierUsername.trim().toLowerCase()
      );

    if (!target) {
      setError('Select a cashier profile or enter a valid username.');
      return;
    }
    if (!cashierPin) {
      setError('Enter your cashier Shift PIN / password.');
      return;
    }

    setBusy(true);
    try {
      const ok = await verifySecret(cashierPin, target.pinHash);
      if (!ok) {
        setError('Incorrect cashier Shift PIN / password.');
        return;
      }
      setCashierPin('');
      setCashierUsername('');
      onCashierLogin?.(target);
      onClose?.();
    } catch {
      setError('Could not verify cashier PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter your full name.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      try {
        await sendEmailVerification(cred.user);
        setNotice('Account created. A verification link was sent to your email.');
      } catch {
        // Ignore verification email failure in sandbox
      }
      setView('setupStore');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice('Password reset instructions have been sent to your email.');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!currentStore?.recoveryKeyHash) {
      setError('Sign in to your store first, or use Forgot Password for email reset.');
      return;
    }
    if (newMgrPassword.length < 4) {
      setError('New manager password must be at least 4 characters.');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifySecret(recoveryKeyInput.trim().toUpperCase(), currentStore.recoveryKeyHash);
      if (!ok) {
        setError('Invalid recovery key for this store.');
        setBusy(false);
        return;
      }
      if (onResetManagerPassword) {
        await onResetManagerPassword(newMgrPassword);
      }
      setNotice('Manager password has been reset successfully.');
      setRecoveryKeyInput('');
      setNewMgrPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupStoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) {
      setError('Enter your store name.');
      return;
    }
    if (managerPassword.length < 4) {
      setError('Set a manager password (at least 4 characters) to protect inventory actions.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const recKey = await onSetupStore({
        storeName: storeName.trim(),
        address: storeAddress.trim(),
        phone: storePhone.trim(),
        currency: currency.trim() || DEFAULT_CURRENCY,
        taxRate: Number(taxRate) || 0,
        managerPassword,
        openingFloat: Number(openingFloat) || 0,
        seedDemoProducts: seedDemo,
      });
      setCreatedRecoveryKey(recKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create store.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onJoinStore(syncKeyInput.trim().toUpperCase());
      if (loginRole === 'cashier') {
        setView('login');
        setNotice('Store connected. Select your cashier profile and enter your Shift PIN.');
      } else {
        onClose?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join store.');
    } finally {
      setBusy(false);
    }
  };

  if (createdRecoveryKey) {
    return (
      <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400 mb-3">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <h2 className="text-lg font-bold">Store Ready — Save Recovery Key</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
            Store this key somewhere safe. You can use it anytime to recover your account, reset your manager password, or unlock your startup PIN.
          </p>
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-4 text-center font-mono text-lg font-semibold tracking-wider text-slate-900 dark:text-slate-100 select-all mb-5">
            {createdRecoveryKey}
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedRecoveryKey('');
              onClose?.();
            }}
            className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors"
          >
            I Saved My Recovery Key — Open Shop
          </button>
        </div>
      </div>
    );
  }

  const showGoogleDivider =
    activeView === 'register' ||
    (activeView === 'login' && loginRole === 'owner' && !isAuthenticated);

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 my-8">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <StoreIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Master Shop Manager
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeView === 'login' &&
                  (loginRole === 'cashier'
                    ? 'Cashier shift sign in'
                    : isAuthenticated && currentStore
                      ? 'Switch to Owner mode'
                      : 'Owner sign in to manage & sync')}
                {activeView === 'register' && 'Create your shop account'}
                {activeView === 'forgot' && 'Reset your password'}
                {activeView === 'recover' && 'Recover with recovery key'}
                {activeView === 'setupStore' && 'Set up your shop workspace'}
                {activeView === 'joinStore' && 'Connect via Live Sync Key'}
              </p>
            </div>
          </div>
          {canClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {!isAuthenticated && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => { setView('login'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => { setView('register'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'register' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => { setView('forgot'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'forgot' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => { setView('recover'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'recover' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Recover
            </button>
          </div>
        )}

        {isAuthenticated && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-5">
            {currentStore && (
              <button
                type="button"
                onClick={() => { setView('login'); setError(''); setNotice(''); }}
                className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
              >
                Login
              </button>
            )}
            <button
              type="button"
              onClick={() => { setView('setupStore'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'setupStore' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              New Store
            </button>
            <button
              type="button"
              onClick={() => { setView('joinStore'); setError(''); setNotice(''); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'joinStore' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Join Key
            </button>
            {currentStore && (
              <button
                type="button"
                onClick={() => { setView('recover'); setError(''); setNotice(''); }}
                className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${activeView === 'recover' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
              >
                Recover
              </button>
            )}
          </div>
        )}

        {/* Selective Owner / Cashier Role Switcher inside Login view */}
        {activeView === 'login' && (
          <div className="mb-4">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Select Account Role
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchRole('owner')}
                className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                  loginRole === 'owner'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Owner
              </button>
              <button
                type="button"
                onClick={() => switchRole('cashier')}
                className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                  loginRole === 'cashier'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                Cashier
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}

        {showGoogleDivider && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2.5 mb-4"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              {activeView === 'login' && loginRole === 'cashier'
                ? 'Connect Cashier Device with Google'
                : 'Continue with Google'}
            </button>
            <div className="relative flex items-center my-4">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 text-xs text-slate-400">or use email</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>
          </>
        )}

        {/* LOGIN -> OWNER */}
        {activeView === 'login' && loginRole === 'owner' && !isAuthenticated && (
          <form onSubmit={(e) => void handleOwnerLogin(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Owner Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@shop.com" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Signing in...' : 'Sign In as Owner'}
            </button>
          </form>
        )}

        {/* LOGIN -> OWNER (already authenticated on store device: switch operator back to Owner) */}
        {activeView === 'login' && loginRole === 'owner' && isAuthenticated && currentStore && (
          <form onSubmit={(e) => void handleOwnerSwitch(e)} className="space-y-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
              Store: <span className="font-semibold text-slate-900 dark:text-slate-100">{currentStore.name}</span>
              {operator && (
                <div className="mt-0.5">
                  Current operator: <span className="font-medium text-slate-800 dark:text-slate-200">{operator.name}</span> ({operator.role})
                </div>
              )}
            </div>
            {operator?.role !== 'owner' || !isStoreOwner ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Manager Password
                </label>
                <PasswordInput
                  required
                  value={ownerSwitchPassword}
                  onChange={(e) => setOwnerSwitchPassword(e.target.value)}
                  placeholder="Enter manager password"
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You are already signed in as the Store Owner on this device.
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60"
            >
              {busy
                ? 'Verifying...'
                : operator?.role === 'owner' && isStoreOwner
                  ? 'Continue as Owner'
                  : 'Switch to Owner'}
            </button>
          </form>
        )}

        {/* LOGIN -> CASHIER (PIN-only login when cashiers are loaded on this device) */}
        {activeView === 'login' && loginRole === 'cashier' && activeCashiers.length > 0 && (
          <form onSubmit={(e) => void handleCashierShiftLogin(e)} className="space-y-3.5">
            {currentStore && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                Store: <span className="font-semibold text-slate-900 dark:text-slate-100">{currentStore.name}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Select Cashier
              </label>
              <select
                value={selectedCashierId}
                onChange={(e) => {
                  setSelectedCashierId(e.target.value);
                  setError('');
                }}
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {activeCashiers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (@{c.username})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cashier PIN
              </label>
              <PasswordInput
                autoFocus
                required
                value={cashierPin}
                onChange={(e) => setCashierPin(e.target.value)}
                placeholder="Enter your PIN"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60"
            >
              {busy ? 'Verifying...' : 'Sign In as Cashier'}
            </button>
          </form>
        )}

        {/* LOGIN -> CASHIER (no cashiers loaded on this device yet) */}
        {activeView === 'login' && loginRole === 'cashier' && activeCashiers.length === 0 && (
          <div className="space-y-4">
            {isAuthenticated && currentStore ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No active cashiers are registered in <span className="font-semibold text-slate-800 dark:text-slate-200">{currentStore.name}</span> yet. Ask the owner to register a cashier with a PIN under the Cashiers tab first.
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-center space-y-2">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Cashier sign-in uses only your Cashier PIN.
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    No cashiers are linked to this device yet. Connect this device to your store once so cashiers can sign in with just their PIN.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowDeviceLinkForm((v) => !v)}
                    className="mt-1 inline-flex h-9 px-3.5 items-center justify-center rounded-lg border border-emerald-600/40 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    {showDeviceLinkForm ? 'Hide First-Time Setup' : 'Link This Device to Store'}
                  </button>
                </div>

                {showDeviceLinkForm && (
                  <div className="space-y-3 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleSignIn()}
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2.5"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                      </svg>
                      Connect with Google
                    </button>
                    <form onSubmit={(e) => void handleCashierDeviceAuth(e)} className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Live Sync Key
                        </label>
                        <input
                          type="text"
                          value={cashierSyncKey}
                          onChange={(e) => setCashierSyncKey(e.target.value.toUpperCase())}
                          placeholder="SYNC-XXXX-XXXX"
                          className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Store Account Email</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@shop.com"
                          className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Account Password</label>
                        <PasswordInput
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter password"
                          className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60"
                      >
                        {busy ? 'Connecting...' : 'Link Device & Continue'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeView === 'register' && (
          <form onSubmit={(e) => void handleRegister(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Abdul Aziz" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@shop.com" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <PasswordInput required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        )}

        {activeView === 'forgot' && (
          <form onSubmit={(e) => void handleForgot(e)} className="space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Mail className="w-4 h-4 shrink-0" />
              <span>We will send a password reset link to your email address.</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Account Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@shop.com" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>
        )}

        {activeView === 'recover' && (
          <form onSubmit={(e) => void handleRecoverAccount(e)} className="space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>Enter your store Recovery Key to reset the Manager Password.</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Recovery Key</label>
              <input type="text" required value={recoveryKeyInput} onChange={(e) => setRecoveryKeyInput(e.target.value.toUpperCase())} placeholder="REC-XXXX-XXXX-XXXX" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">New Manager Password</label>
              <PasswordInput required minLength={4} value={newMgrPassword} onChange={(e) => setNewMgrPassword(e.target.value)} placeholder="Minimum 4 characters" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Recovering...' : 'Reset Manager Password'}
            </button>
          </form>
        )}

        {activeView === 'setupStore' && (
          <form onSubmit={(e) => void handleSetupStoreSubmit(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Store Name</label>
              <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="e.g. Corner Market" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Shop Location / Address (printed on receipts)</label>
              <input type="text" value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} placeholder="e.g. Oxford Street, Osu, Accra" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Shop Telephone (printed on receipts)</label>
              <input type="tel" value={storePhone} onChange={(e) => setStorePhone(e.target.value)} placeholder="e.g. +233 24 000 0000" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {CURRENCY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.symbol}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tax %</label>
                <input type="number" step="0.1" min="0" max="50" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Opening Float</label>
                <input type="number" step="0.01" min="0" value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Manager Password (protects Add / Edit / Delete items)
              </label>
              <PasswordInput required minLength={4} value={managerPassword} onChange={(e) => setManagerPassword(e.target.value)} placeholder="Minimum 4 characters" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer pt-1">
              <input type="checkbox" checked={seedDemo} onChange={(e) => setSeedDemo(e.target.checked)} className="w-4 h-4 rounded accent-emerald-600" />
              <span>Include 8 starter retail products so I can test the register right away</span>
            </label>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Creating store...' : 'Create Store & Get Sync Key'}
            </button>
          </form>
        )}

        {activeView === 'joinStore' && (
          <form onSubmit={(e) => void handleJoinSubmit(e)} className="space-y-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ask the store owner for the Live Sync Key shown inside their sidebar Settings to connect this device in real time.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Live Sync Key</label>
              <input type="text" required value={syncKeyInput} onChange={(e) => setSyncKeyInput(e.target.value.toUpperCase())} placeholder="SYNC-XXXX-XXXX" className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <button type="submit" disabled={busy} className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-60">
              {busy ? 'Connecting...' : 'Connect Device to Store'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
