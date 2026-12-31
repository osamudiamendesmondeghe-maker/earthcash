import { useState } from 'react';
import { ArrowLeft, Loader2, Lock } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

interface SignInViewProps {
  onBackToDocs: () => void;
  onSignedIn: () => void;
}

export function SignInView({ onBackToDocs, onSignedIn }: SignInViewProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onSignedIn();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not complete sign-in. Please allow pop-ups and try again.';
      setErrorMsg(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={onBackToDocs}
          className="text-[17px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
        >
          Earth Cash
        </button>

        <button
          type="button"
          onClick={onBackToDocs}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Docs</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[440px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[12px] font-mono text-teal-700 dark:text-teal-400">
              <Lock className="w-3.5 h-3.5" />
              <span>Developer Console Access</span>
            </div>
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
              Sign in to Earth Cash
            </h1>
            <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">
              Access your interactive on-ramp dashboard with unified USD, NGN (Naira), and crypto
              balances that stay consistent as you switch between Sandbox and Live modes.
            </p>
          </div>

          <div className="space-y-3 border-y border-slate-200/80 dark:border-slate-800/80 py-4 text-[13px] text-slate-600 dark:text-slate-300">
            <div className="flex items-center justify-between">
              <span>Supported Fiat Rails</span>
              <span className="font-mono text-[12px] text-slate-900 dark:text-slate-100">
                USD · NGN (Naira)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Environment Switching</span>
              <span className="font-mono text-[12px] text-slate-900 dark:text-slate-100">
                Sandbox ↔ Live (Unified Ledger)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Supported Assets</span>
              <span className="font-mono text-[12px] text-slate-900 dark:text-slate-100">
                USDC · USDT · WLD · ETH · BTC
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-[12.5px] text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
            )}
            <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <p className="text-[12px] text-slate-500 dark:text-slate-400 text-center">
            Secured with Google Authentication and owner-only Firestore security rules.
          </p>
        </div>
      </main>
    </div>
  );
}
