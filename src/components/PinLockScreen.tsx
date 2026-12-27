import React, { useState } from 'react';
import { Delete, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { verifySecret } from '../lib/crypto';

interface PinLockScreenProps {
  mode: 'setup' | 'unlock';
  pinHash: string;
  recoveryKeyHash?: string;
  storeName?: string;
  onUnlock: () => void;
  onSetupPin: (newPin: string) => Promise<void>;
  onResetPinWithRecovery?: (newPin: string) => Promise<void>;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  mode,
  pinHash,
  recoveryKeyHash,
  storeName,
  onUnlock,
  onSetupPin,
  onResetPinWithRecovery,
}) => {
  const [pin, setPin] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRecover, setShowRecover] = useState(false);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');

  const handleDigit = async (digit: string) => {
    if (busy || pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      if (mode === 'setup' || (showRecover && recoveryVerified)) {
        if (!confirmStep) {
          setFirstPin(next);
          setPin('');
          setConfirmStep(true);
        } else if (next !== firstPin) {
          setError('PINs did not match. Try again.');
          setPin('');
          setFirstPin('');
          setConfirmStep(false);
        } else {
          setBusy(true);
          try {
            if (showRecover && onResetPinWithRecovery) {
              await onResetPinWithRecovery(next);
            } else {
              await onSetupPin(next);
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save PIN.');
            setPin('');
            setConfirmStep(false);
          } finally {
            setBusy(false);
          }
        }
      } else {
        setBusy(true);
        const ok = await verifySecret(next, pinHash);
        setBusy(false);
        if (ok) {
          setPin('');
          onUnlock();
        } else {
          setError('Incorrect PIN. Please try again.');
          setPin('');
        }
      }
    }
  };

  const handleRecoveryVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryKeyHash) {
      setError('No recovery key is set for this device yet.');
      return;
    }
    const ok = await verifySecret(recoveryInput.trim().toUpperCase(), recoveryKeyHash);
    if (!ok) {
      setError('Invalid recovery key.');
      return;
    }
    setError('');
    setPin('');
    setFirstPin('');
    setConfirmStep(false);
    setRecoveryVerified(true);
  };

  const heading =
    mode === 'setup'
      ? confirmStep
        ? 'Confirm App PIN'
        : 'Set Startup PIN'
      : showRecover
        ? recoveryVerified
          ? confirmStep
            ? 'Confirm New PIN'
            : 'Create New PIN'
          : 'Recover App PIN'
        : 'Enter App PIN';

  const subtitle =
    mode === 'setup'
      ? 'Protect your shop register with a 4-digit startup PIN.'
      : showRecover
        ? recoveryVerified
          ? 'Choose a new 4-digit PIN to unlock this device.'
          : 'Enter your store Recovery Key to set a new PIN.'
        : storeName
          ? `Unlock ${storeName}`
          : 'Enter your 4-digit PIN to continue';

  return (
    <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-6 py-8">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
            {mode === 'setup' ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">{subtitle}</p>
        </div>

        {showRecover && recoveryKeyHash && !recoveryVerified ? (
          <form onSubmit={(e) => void handleRecoveryVerify(e)} className="space-y-4 mb-6">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Store Recovery Key
              </label>
              <input
                type="text"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                placeholder="REC-XXXX-XXXX-XXXX"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors"
            >
              Verify Recovery Key
            </button>
            <button
              type="button"
              onClick={() => {
                setShowRecover(false);
                setRecoveryVerified(false);
                setRecoveryInput('');
                setError('');
              }}
              className="w-full h-10 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Back to PIN entry
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-center gap-4 mb-6" aria-label={`Entered ${pin.length} of 4 digits`}>
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                    idx < pin.length
                      ? 'bg-emerald-600 border-emerald-600 scale-110'
                      : 'border-slate-300 dark:border-slate-700 bg-transparent'
                  }`}
                />
              ))}
            </div>

            {error ? (
              <p className="text-center text-xs font-medium text-rose-600 dark:text-rose-400 mb-5 min-h-[16px]">
                {error}
              </p>
            ) : (
              <div className="mb-5 min-h-[16px]" />
            )}

            <div className="grid grid-cols-3 gap-3">
              {KEYS.map((key, i) => {
                if (key === '') return <div key={`empty-${i}`} />;
                if (key === 'del') {
                  return (
                    <button
                      key="del"
                      type="button"
                      aria-label="Backspace"
                      disabled={busy || pin.length === 0}
                      onClick={() => setPin((p) => p.slice(0, -1))}
                      className="h-16 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 transition-all disabled:opacity-30"
                    >
                      <Delete className="w-5 h-5" />
                    </button>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDigit(key)}
                    className="h-16 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xl font-semibold font-mono tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    {key}
                  </button>
                );
              })}
            </div>

            {mode === 'unlock' && recoveryKeyHash && (
              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecover(true);
                    setError('');
                    setPin('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Forgot PIN? Use Recovery Key
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
