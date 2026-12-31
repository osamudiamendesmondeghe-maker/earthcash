import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';

interface BroadcastTokenGeneratorProps {
  compact?: boolean;
  onUseToken?: (token: string) => void;
}

type EntropyBytes = 24 | 32 | 48;

const ENTROPY_OPTIONS: Array<{ bytes: EntropyBytes; label: string; bits: number }> = [
  { bytes: 24, label: '24 B', bits: 192 },
  { bytes: 32, label: '32 B', bits: 256 },
  { bytes: 48, label: '48 B', bits: 384 },
];

function generateSecureBroadcastToken(byteLength: EntropyBytes): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ec_bcast_${hex}`;
}

export const BroadcastTokenGenerator: React.FC<BroadcastTokenGeneratorProps> = ({
  compact = false,
  onUseToken,
}) => {
  const [entropyBytes, setEntropyBytes] = useState<EntropyBytes>(32);
  const [token, setToken] = useState<string>('');
  const [visible, setVisible] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<'token' | 'env' | 'header' | null>(null);
  const [loadedInSession, setLoadedInSession] = useState<boolean>(false);

  const handleGenerate = (bytes: EntropyBytes = entropyBytes) => {
    setEntropyBytes(bytes);
    setToken(generateSecureBroadcastToken(bytes));
    setVisible(true);
    setCopiedKey(null);
    setLoadedInSession(false);
  };

  const copyText = async (value: string, key: 'token' | 'env' | 'header') => {
    if (!value) return;
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const envSnippet = token
    ? [
        'ONCHAIN_BROADCAST_ENABLED=true',
        'ONCHAIN_RPC_URL=https://mainnet.optimism.io',
        `BROADCAST_AUTH_TOKEN=${token}`,
      ].join('\n')
    : '';

  const headerSnippet = token ? `Authorization: Bearer ${token}` : '';

  const maskedToken = token
    ? `${token.slice(0, 13)}${'•'.repeat(Math.min(24, Math.max(8, token.length - 17)))}${token.slice(-4)}`
    : '';

  const selectedBits = ENTROPY_OPTIONS.find((opt) => opt.bytes === entropyBytes)?.bits ?? 256;

  return (
    <section
      className={`border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] ${
        compact ? 'rounded-lg p-4' : 'rounded-xl p-6'
      }`}
    >
      <div className={`flex flex-wrap items-start justify-between gap-3 ${compact ? 'mb-3' : 'mb-4'}`}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <KeyRound className={compact ? 'h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400' : 'h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400'} />
            <h3 className={compact ? 'text-[13.5px] font-semibold tracking-tight' : 'text-[17px] font-semibold tracking-tight'}>
              Broadcast Auth Token Generator
            </h3>
          </div>
          <p className={`mt-1 text-slate-600 dark:text-slate-400 ${compact ? 'text-[12px] leading-relaxed' : 'text-[13px] leading-relaxed max-w-2xl'}`}>
            Generate a high-entropy <code className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200">ec_bcast_</code> secret
            for <code className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200">POST /api/v1/onchain/broadcast</code> and{' '}
            <code className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200">POST /onramp/orders/:id/settle-live</code>.
          </p>
        </div>

        <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-0.5 shrink-0">
          {ENTROPY_OPTIONS.map((opt) => {
            const active = entropyBytes === opt.bytes;
            return (
              <button
                key={opt.bytes}
                type="button"
                onClick={() => {
                  setEntropyBytes(opt.bytes);
                  if (token) {
                    handleGenerate(opt.bytes);
                  }
                }}
                className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
                title={`${opt.bits}-bit entropy (${opt.bytes * 2} hex chars)`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Token Display */}
      <div className="rounded-md border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B121B] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {token ? `${selectedBits}-bit entropy · ${entropyBytes * 2} hex chars` : 'BROADCAST_AUTH_TOKEN (in-memory only)'}
          </span>
          {token && (
            <button
              type="button"
              onClick={() => setVisible((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              {visible ? (
                <>
                  <EyeOff className="h-3 w-3" /> Hide
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" /> Reveal
                </>
              )}
            </button>
          )}
        </div>
        {token ? (
          <div className="font-mono text-[12px] text-slate-900 dark:text-slate-100 break-all select-all leading-relaxed">
            {visible ? token : maskedToken}
          </div>
        ) : (
          <div className="font-mono text-[12px] text-slate-400 dark:text-slate-500">
            ec_bcast_{'•'.repeat(24)}
          </div>
        )}
      </div>

      {/* Action Controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleGenerate(entropyBytes)}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{token ? 'Rotate Token' : 'Generate Token'}</span>
        </button>

        {token && (
          <>
            <button
              type="button"
              onClick={() => copyText(token, 'token')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedKey === 'token' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Token
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => copyText(envSnippet, 'env')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedKey === 'env' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" /> .env Copied
                </>
              ) : (
                <>
                  <Terminal className="h-3.5 w-3.5" /> Copy .env
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => copyText(headerSnippet, 'header')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedKey === 'header' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" /> Header Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Header
                </>
              )}
            </button>

            {onUseToken && (
              <button
                type="button"
                onClick={() => {
                  onUseToken(token);
                  setLoadedInSession(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-teal-700/40 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950 transition-colors cursor-pointer"
              >
                {loadedInSession ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Loaded in Session
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="h-3.5 w-3.5" /> Use in Live Checkout
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>

      {/* Security note */}
      <div className="mt-3 flex items-start gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" />
        <span>
          Generated locally in browser memory via <code className="font-mono">crypto.getRandomValues</code>.
          Never stored in Firestore, <code className="font-mono">localStorage</code>, or server logs.
          Save only in backend env vars as <code className="font-mono">BROADCAST_AUTH_TOKEN</code>.
        </span>
      </div>
    </section>
  );
};
