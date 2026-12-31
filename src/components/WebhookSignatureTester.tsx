import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
import { apiUrl } from '../lib/apiBase';

type VerifyMode = 'local' | 'server';

interface SampleEvent {
  id: string;
  label: string;
  payload: string;
}

const SAMPLE_EVENTS: SampleEvent[] = [
  {
    id: 'order.settled',
    label: 'order.settled',
    payload: JSON.stringify(
      {
        event_id: 'evt_8c2a1b4d9e0f',
        type: 'order.settled',
        api_version: '2026-10-01',
        data: {
          order_id: 'ord_ngn_demo_4b8e71',
          status: 'settled',
          fiat_currency: 'NGN',
          fiat_amount: 150000,
          crypto_asset: 'WLD',
          crypto_amount: '39.3239',
          network: 'optimism',
          tx_hash: '0x94c2e1f84b7a3d0e6c5a1f2d8e4b7c9a0d3e5f1a',
        },
      },
      null,
      2
    ),
  },
  {
    id: 'order.payment_received',
    label: 'order.payment_received',
    payload: JSON.stringify(
      {
        event_id: 'evt_3f9d0e1a7b2c',
        type: 'order.payment_received',
        api_version: '2026-10-01',
        data: {
          order_id: 'ord_usd_demo_91ac42',
          status: 'payment_received',
          fiat_currency: 'USD',
          fiat_amount: 250,
          payment_method: 'ach_pull',
          crypto_asset: 'USDC',
          network: 'base',
        },
      },
      null,
      2
    ),
  },
  {
    id: 'order.underpaid',
    label: 'order.underpaid',
    payload: JSON.stringify(
      {
        event_id: 'evt_5a1e8c4b0d7f',
        type: 'order.underpaid',
        api_version: '2026-10-01',
        data: {
          order_id: 'ord_ngn_demo_77e120',
          status: 'underpaid',
          fiat_currency: 'NGN',
          fiat_amount_expected: 100000,
          fiat_amount_received: 95000,
          shortfall_amount: 5000,
        },
      },
      null,
      2
    ),
  },
  {
    id: 'order.failed',
    label: 'order.failed',
    payload: JSON.stringify(
      {
        event_id: 'evt_9b4c2d1f6e8a',
        type: 'order.failed',
        api_version: '2026-10-01',
        data: {
          order_id: 'ord_usd_demo_30f9a1',
          status: 'failed',
          fiat_currency: 'USD',
          fiat_amount: 500,
          failure_code: 'ach_return_r01',
          failure_reason: 'Insufficient funds returned by originating bank.',
        },
      },
      null,
      2
    ),
  },
];

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

function parseSignatureHeader(raw: string): {
  timestamp: string | null;
  v1: string | null;
  format: 'header' | 'raw_hex' | 'empty' | 'invalid';
} {
  const trimmed = raw.trim();
  if (!trimmed) return { timestamp: null, v1: null, format: 'empty' };

  const cleaned = trimmed.replace(/^earthcash-signature\s*:\s*/i, '');

  if (cleaned.includes('v1=')) {
    const parts = cleaned.split(',').map((p) => p.trim());
    let timestamp: string | null = null;
    let v1: string | null = null;
    for (const part of parts) {
      if (part.startsWith('t=')) timestamp = part.slice(2).trim();
      if (part.startsWith('v1=')) v1 = part.slice(3).trim();
    }
    if (v1 && /^[a-f0-9]+$/i.test(v1)) {
      return { timestamp, v1: v1.toLowerCase(), format: 'header' };
    }
    return { timestamp, v1, format: 'invalid' };
  }

  if (/^[a-f0-9]{64}$/i.test(cleaned)) {
    return { timestamp: null, v1: cleaned.toLowerCase(), format: 'raw_hex' };
  }

  return { timestamp: null, v1: null, format: 'invalid' };
}

function generateTestWebhookSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `whsec_test_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function WebhookSignatureTester() {
  const [mode, setMode] = useState<VerifyMode>('local');
  const [activePreset, setActivePreset] = useState<string>(SAMPLE_EVENTS[0].id);
  const [secret, setSecret] = useState<string>('whsec_sandbox_earthcash_demo_secret');
  const [showSecret, setShowSecret] = useState<boolean>(true);
  const [timestamp, setTimestamp] = useState<string>(() => String(Math.floor(Date.now() / 1000)));
  const [payloadText, setPayloadText] = useState<string>(SAMPLE_EVENTS[0].payload);
  const [providedHeader, setProvidedHeader] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'header' | 'secret' | 'curl' | null>(null);
  const [showSignedInput, setShowSignedInput] = useState<boolean>(false);

  const [computedHex, setComputedHex] = useState<string>('');
  const [serverMeta, setServerMeta] = useState<{
    loading: boolean;
    error: string | null;
    latencyMs: number | null;
    verified: boolean | null;
    header: string | null;
  }>({
    loading: false,
    error: null,
    latencyMs: null,
    verified: null,
    header: null,
  });

  const parsedProvided = useMemo(() => parseSignatureHeader(providedHeader), [providedHeader]);

  const effectiveTimestamp = useMemo(() => {
    const trimmed = timestamp.trim();
    return /^\d+$/.test(trimmed) ? trimmed : '';
  }, [timestamp]);

  const signedMessage = useMemo(
    () => `${effectiveTimestamp}.${payloadText}`,
    [effectiveTimestamp, payloadText]
  );

  // Instant live HMAC-SHA256 via Web Crypto API (secrets stay in browser memory)
  useEffect(() => {
    let cancelled = false;
    async function compute() {
      if (!secret || !effectiveTimestamp) {
        setComputedHex('');
        return;
      }
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey(
          'raw',
          enc.encode(secret),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['sign']
        );
        const signature = await crypto.subtle.sign('HMAC', key, enc.encode(signedMessage));
        if (!cancelled) {
          setComputedHex(bytesToHex(signature));
        }
      } catch {
        if (!cancelled) setComputedHex('');
      }
    }
    void compute();
    return () => {
      cancelled = true;
    };
  }, [secret, effectiveTimestamp, signedMessage]);

  const computedHeader = useMemo(
    () => (effectiveTimestamp && computedHex ? `t=${effectiveTimestamp},v1=${computedHex}` : ''),
    [effectiveTimestamp, computedHex]
  );

  // Clear stale server verification result whenever any input changes
  useEffect(() => {
    setServerMeta({ loading: false, error: null, latencyMs: null, verified: null, header: null });
  }, [secret, payloadText, effectiveTimestamp, providedHeader]);

  const localVerified = useMemo(() => {
    if (!computedHex || parsedProvided.format === 'empty') return null;
    if (parsedProvided.format === 'invalid' || !parsedProvided.v1) return false;
    return timingSafeHexEqual(computedHex, parsedProvided.v1);
  }, [computedHex, parsedProvided]);

  const headerTimestampMismatch =
    parsedProvided.timestamp !== null &&
    effectiveTimestamp !== '' &&
    parsedProvided.timestamp !== effectiveTimestamp;

  const timestampAgeSeconds = useMemo(() => {
    if (!effectiveTimestamp) return null;
    const now = Math.floor(Date.now() / 1000);
    return now - Number(effectiveTimestamp);
  }, [effectiveTimestamp]);

  const withinReplayWindow =
    timestampAgeSeconds !== null ? Math.abs(timestampAgeSeconds) <= 300 : false;

  const handleServerVerify = useCallback(async () => {
    if (!secret) {
      setServerMeta({
        loading: false,
        error: 'Enter a signing secret before calling the verification endpoint.',
        latencyMs: null,
        verified: null,
        header: null,
      });
      return;
    }
    setServerMeta((prev) => ({ ...prev, loading: true, error: null }));
    const start = performance.now();
    try {
      const res = await fetch(apiUrl('/api/v1/webhooks/verify-signature'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: payloadText,
          secret,
          timestamp: Number(effectiveTimestamp || Math.floor(Date.now() / 1000)),
          provided_signature: providedHeader || undefined,
        }),
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const data = await res.json();
      if (!res.ok) {
        setServerMeta({
          loading: false,
          error: data?.error?.message ?? `Verification returned HTTP ${res.status}`,
          latencyMs,
          verified: null,
          header: null,
        });
        return;
      }
      setServerMeta({
        loading: false,
        error: null,
        latencyMs,
        verified: data.verified,
        header: data.signature_header,
      });
    } catch {
      setServerMeta({
        loading: false,
        error: 'Unable to reach /api/v1/webhooks/verify-signature. Use Local Web Crypto mode to verify offline.',
        latencyMs: null,
        verified: null,
        header: null,
      });
    }
  }, [secret, payloadText, effectiveTimestamp, providedHeader]);

  const handleCopy = async (text: string, key: 'header' | 'secret' | 'curl') => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const handleTamperTest = () => {
    // Flip a single digit in the payload to demonstrate immediate HMAC mismatch
    setPayloadText((prev) => {
      if (prev.includes('150000')) return prev.replace('150000', '150001');
      if (prev.includes('150001')) return prev.replace('150001', '150000');
      if (prev.includes('250')) return prev.replace('250', '251');
      if (prev.includes('251')) return prev.replace('251', '250');
      if (prev.includes('500')) return prev.replace('500', '501');
      if (prev.includes('501')) return prev.replace('501', '500');
      return prev.endsWith(' ') ? prev.trimEnd() : `${prev} `;
    });
    if (!providedHeader && computedHeader) {
      setProvidedHeader(computedHeader);
    }
  };

  const handleApplyComputedHeader = () => {
    if (!computedHeader) return;
    setProvidedHeader(computedHeader);
  };

  const handleLoadPreset = (preset: SampleEvent) => {
    setActivePreset(preset.id);
    setPayloadText(preset.payload);
    setTimestamp(String(Math.floor(Date.now() / 1000)));
    setProvidedHeader('');
    setServerMeta({ loading: false, error: null, latencyMs: null, verified: null, header: null });
  };

  const handleUseHeaderTimestamp = () => {
    if (parsedProvided.timestamp && /^\d+$/.test(parsedProvided.timestamp)) {
      setTimestamp(parsedProvided.timestamp);
    }
  };

  const curlSnippet = computedHeader
    ? `curl -X POST https://your-app.example/webhooks/earthcash \\\n  -H "Content-Type: application/json" \\\n  -H "EarthCash-Signature: ${computedHeader}" \\\n  --data-raw '${payloadText.replace(/'/g, "'\\''")}'`
    : '';

  const isJsonValid = useMemo(() => {
    try {
      JSON.parse(payloadText);
      return true;
    } catch {
      return false;
    }
  }, [payloadText]);

  const effectiveVerified =
    mode === 'server' && serverMeta.header !== null ? serverMeta.verified : localVerified;

  return (
    <section
      id="signature-tester"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-5 sm:p-6 space-y-5"
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-[20px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
            Live Webhook Signature Tester
          </h2>
          <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            Verify <code className="font-mono text-[12px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">EarthCash-Signature</code>{' '}
            headers in real time as you edit your signing secret, timestamp, or raw payload bytes.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shrink-0">
          <button
            type="button"
            onClick={() => setMode('local')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'local'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Local (Web Crypto)
          </button>
          <button
            type="button"
            onClick={() => setMode('server')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'server'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Server className="w-3 h-3" />
            Server API
          </button>
        </div>
      </div>

      {/* Preset Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            Sample event:
          </span>
          {SAMPLE_EVENTS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleLoadPreset(preset)}
              className={`px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors cursor-pointer ${
                activePreset === preset.id
                  ? 'border-teal-700/50 dark:border-teal-500/50 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-medium'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleTamperTest}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          title="Modify 1 byte in the raw payload to verify HMAC tamper detection"
        >
          <Sparkles className="w-3 h-3 text-teal-700 dark:text-teal-400" />
          <span>Flip 1 Byte (Test Tamper)</span>
        </button>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Inputs */}
        <div className="lg:col-span-6 space-y-4">
          {/* Signing Secret */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="webhook-signing-secret"
                className="text-[12px] font-medium text-slate-600 dark:text-slate-300"
              >
                Signing Secret (<code className="font-mono text-[11px]">whsec_...</code>)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSecret(generateTestWebhookSecret())}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Generate Test
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(secret, 'secret')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {copiedKey === 'secret' ? (
                    <>
                      <Check className="w-3 h-3 text-teal-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSecret((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                </button>
              </div>
            </div>
            <input
              id="webhook-signing-secret"
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="whsec_..."
              spellCheck={false}
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B121B] font-mono text-[12px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Timestamp */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="webhook-timestamp"
                className="text-[12px] font-medium text-slate-600 dark:text-slate-300"
              >
                Timestamp (Unix seconds)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimestamp(String(Math.floor(Date.now() / 1000)))}
                  className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Now
                </button>
                <button
                  type="button"
                  onClick={() => setTimestamp(String(Math.floor(Date.now() / 1000) - 600))}
                  className="text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                  title="Set timestamp 10 minutes in the past to test replay-window rejection"
                >
                  Test Stale (-10m)
                </button>
              </div>
            </div>
            <input
              id="webhook-timestamp"
              type="text"
              value={timestamp}
              onChange={(e) => setTimestamp(e.target.value)}
              placeholder="1767180000"
              spellCheck={false}
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B121B] font-mono text-[12px] tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Raw Payload Body */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="webhook-payload"
                className="text-[12px] font-medium text-slate-600 dark:text-slate-300"
              >
                Raw Webhook JSON Body
              </label>
              <span
                className={`text-[11px] font-mono ${
                  isJsonValid
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                }`}
              >
                {payloadText.length} bytes · {isJsonValid ? 'Valid JSON' : 'Raw text (non-JSON)'}
              </span>
            </div>
            <textarea
              id="webhook-payload"
              rows={9}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              spellCheck={false}
              className="docs-scroll w-full p-3 rounded-md border border-slate-300 dark:border-slate-700 bg-[#0B121B] text-slate-100 font-mono text-[12px] leading-[1.55] focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        {/* Right: Verification Header & Live Result */}
        <div className="lg:col-span-6 space-y-4">
          {/* Provided Signature Header */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="webhook-provided-header"
                className="text-[12px] font-medium text-slate-600 dark:text-slate-300"
              >
                Incoming <code className="font-mono text-[11px]">EarthCash-Signature</code> (or raw hex)
              </label>
              <div className="flex items-center gap-2">
                {computedHeader && (
                  <button
                    type="button"
                    onClick={handleApplyComputedHeader}
                    className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Fill Expected Header
                  </button>
                )}
                {providedHeader && (
                  <button
                    type="button"
                    onClick={() => setProvidedHeader('')}
                    className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              id="webhook-provided-header"
              type="text"
              value={providedHeader}
              onChange={(e) => setProvidedHeader(e.target.value)}
              placeholder="t=1767180000,v1=5257a869...  or paste raw 64-char hex"
              spellCheck={false}
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B121B] font-mono text-[12px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            {headerTimestampMismatch && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px] text-amber-700 dark:text-amber-400">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Header timestamp (<code className="font-mono">{parsedProvided.timestamp}</code>) differs from input above.
                </span>
                <button
                  type="button"
                  onClick={handleUseHeaderTimestamp}
                  className="font-medium underline whitespace-nowrap cursor-pointer"
                >
                  Use header t
                </button>
              </div>
            )}
          </div>

          {/* Live Status Card */}
          <div
            className={`rounded-lg border p-4 space-y-3 ${
              effectiveVerified === true
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30'
                : effectiveVerified === false
                  ? 'border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B121B]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold">
                {!secret ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span className="text-amber-800 dark:text-amber-300">
                      Enter a signing secret to compute HMAC-SHA256
                    </span>
                  </>
                ) : effectiveVerified === true ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-emerald-800 dark:text-emerald-300">
                      Signature verified — authentic payload
                    </span>
                  </>
                ) : effectiveVerified === false ? (
                  <>
                    <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
                    <span className="text-red-700 dark:text-red-300">
                      Signature mismatch — secret, timestamp, or body differs
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span className="text-slate-900 dark:text-white">
                      Computed expected signature
                    </span>
                  </>
                )}
              </div>

              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {mode === 'local'
                  ? 'Web Crypto · Local only'
                  : serverMeta.latencyMs
                    ? `Server API · ${serverMeta.latencyMs} ms`
                    : 'Server API'}
              </span>
            </div>

            {/* Expected Header */}
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Expected EarthCash-Signature
              </div>
              <div className="font-mono text-[11.5px] break-all p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 select-all">
                {computedHeader || 'Waiting for secret and valid Unix timestamp...'}
              </div>
            </div>

            {/* Replay Window Indicator */}
            {timestampAgeSeconds !== null && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] tabular-nums">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    withinReplayWindow ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="text-slate-700 dark:text-slate-300">
                  Timestamp age: <strong>{Math.abs(timestampAgeSeconds)}s</strong>
                  {timestampAgeSeconds < 0 ? ' (future)' : ''} ·{' '}
                  {withinReplayWindow ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      Within 300s replay window
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Outside 300s window — reject in production
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* Digest Comparison Breakdown */}
            {parsedProvided.format !== 'empty' && computedHex && (
              <div className="grid grid-cols-1 gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 font-mono text-[11px]">
                <div className="flex items-start gap-2">
                  <span className="w-16 shrink-0 text-slate-500 dark:text-slate-400">Expected</span>
                  <span className="break-all text-slate-800 dark:text-slate-200">{computedHex}</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-16 shrink-0 text-slate-500 dark:text-slate-400">Provided</span>
                  <span
                    className={`break-all ${
                      effectiveVerified
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {parsedProvided.v1 ?? '(invalid header format)'}
                  </span>
                </div>
              </div>
            )}

            {serverMeta.error && (
              <div className="text-[12px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded p-2">
                {serverMeta.error}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'server' && (
              <button
                type="button"
                onClick={() => void handleServerVerify()}
                disabled={serverMeta.loading || !secret}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {serverMeta.loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Server className="w-3.5 h-3.5" />
                )}
                <span>Verify via Server API</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCopy(computedHeader, 'header')}
              disabled={!computedHeader}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {copiedKey === 'header' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" /> Copied Header
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy Header
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy(curlSnippet, 'curl')}
              disabled={!curlSnippet}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {copiedKey === 'curl' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" /> Copied cURL
                </>
              ) : (
                <>
                  <Terminal className="w-3.5 h-3.5" /> Copy Signed cURL
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowSignedInput((prev) => !prev)}
              className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 ml-auto cursor-pointer"
            >
              {showSignedInput ? 'Hide' : 'Inspect'} signed message
            </button>
          </div>

          {showSignedInput && (
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Exact bytes hashed (<code className="font-mono">{'{timestamp}.{raw_body}'}</code>):
              </div>
              <pre className="docs-scroll max-h-36 overflow-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B121B] p-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">
                {signedMessage}
              </pre>
            </div>
          )}

          {/* Privacy note */}
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
            In <strong>Local (Web Crypto)</strong> mode, your signing secret never leaves your browser
            and is never stored in Firestore or <code className="font-mono">localStorage</code>.
          </p>
        </div>
      </div>
    </section>
  );
}
