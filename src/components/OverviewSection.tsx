import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Download, RefreshCw } from 'lucide-react';
import { CodeBlock } from './CodeBlock';
import { DocsDownloadPanel } from './DocsDownloadPanel';
import { FIAT_RAILS, SUPPORTED_ASSETS } from '../data/guidesData';
import { buildRequestSnippet, type CodeLang } from '../utils/codeSnippets';
import { apiUrl } from '../lib/apiBase';

interface OverviewSectionProps {
  onNavigate: (section: string, endpointId?: string) => void;
}

const LANG_LABELS: { id: CodeLang; label: string }[] = [
  { id: 'nodejs', label: 'Node.js' },
  { id: 'python', label: 'Python' },
  { id: 'curl', label: 'cURL' },
  { id: 'go', label: 'Go' },
];

export function OverviewSection({ onNavigate }: OverviewSectionProps) {
  const [quickstartCurrency, setQuickstartCurrency] = useState<'USD' | 'NGN'>('NGN');
  const [quickstartLang, setQuickstartLang] = useState<CodeLang>('nodejs');
  const [railFilter, setRailFilter] = useState<'ALL' | 'USD' | 'NGN'>('ALL');

  type PingResult = {
    status: 'checking' | 'online' | 'error' | 'offline';
    latencyMs: number | null;
    httpStatus?: number;
  };

  const [prodPing, setProdPing] = useState<PingResult>({ status: 'checking', latencyMs: null });
  const [activePing, setActivePing] = useState<PingResult>({ status: 'checking', latencyMs: null });

  const pingHealth = useCallback(async (url: string): Promise<PingResult> => {
    const start = performance.now();
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (res.ok) {
        return { status: 'online', latencyMs, httpStatus: res.status };
      }
      return { status: 'error', latencyMs, httpStatus: res.status };
    } catch {
      return { status: 'offline', latencyMs: null };
    }
  }, []);

  const runReachabilityCheck = useCallback(async () => {
    setProdPing({ status: 'checking', latencyMs: null });
    setActivePing({ status: 'checking', latencyMs: null });

    const activeHealthUrl = apiUrl('/api/v1/health');
    const [prodResult, activeResult] = await Promise.all([
      pingHealth('https://earth-ramp-hub.ai.studio/api/v1/health'),
      pingHealth(activeHealthUrl),
    ]);
    setProdPing(prodResult);
    setActivePing(activeResult);
  }, [pingHealth]);

  useEffect(() => {
    void runReachabilityCheck();
  }, [runReachabilityCheck]);

  const activeHostLabel =
    typeof window !== 'undefined' ? window.location.host : 'localhost:3000';

  const sampleBody =
    quickstartCurrency === 'NGN'
      ? {
          fiat_currency: 'NGN',
          fiat_amount: 150000,
          crypto_asset: 'WLD',
          network: 'optimism',
          payment_method: 'nip_bank_transfer',
          wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
          customer_reference: 'usr_chidi_okafor',
          customer_country: 'NG',
          is_smart_wallet: true,
        }
      : {
          fiat_currency: 'USD',
          fiat_amount: 250,
          crypto_asset: 'USDC',
          network: 'base',
          payment_method: 'ach_pull',
          wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
          customer_reference: 'usr_maya_patel',
          customer_country: 'US',
          is_smart_wallet: true,
        };

  const snippet = buildRequestSnippet(quickstartLang, 'POST', '/onramp/orders', sampleBody, {
    idempotent: true,
  });

  const filteredRails =
    railFilter === 'ALL' ? FIAT_RAILS : FIAT_RAILS.filter((r) => r.currency === railFilter);

  return (
    <div className="space-y-14">
      {/* Hero */}
      <section className="space-y-6 pb-10 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500 dark:text-slate-400">
          <span>API Version 2026-10-01</span>
          <span aria-hidden="true">·</span>
          <span>REST / JSON</span>
          <span aria-hidden="true">·</span>
          <span>USD &amp; NGN (Nigerian Naira)</span>
        </div>

        <h1 className="text-[clamp(2rem,3.6vw,3rem)] font-bold tracking-[-0.025em] leading-[1.12] text-slate-900 dark:text-white max-w-3xl text-balance">
          Earth Cash On-Ramp API Documentation
        </h1>

        <p className="text-[16px] leading-[1.65] text-slate-600 dark:text-slate-300 max-w-2xl">
          Integrate compliant fiat-to-crypto purchases directly into your web or mobile application.
          Quote locked conversion rates, accept local USD and Nigerian Naira bank rails, verify
          optional zero-knowledge World ID proofs, and track on-chain delivery via signed webhooks.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('api', 'create-order')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Explore POST Endpoints</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('flow')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Run Checkout Simulator</span>
          </button>
          <a
            href="#download-docs"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download Full Docs</span>
          </a>
        </div>

        {/* Key Specs Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] gap-6 pt-8 border-t border-slate-200/80 dark:border-slate-800/80">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                Production Base URL
              </div>
              <button
                type="button"
                onClick={() => void runReachabilityCheck()}
                disabled={prodPing.status === 'checking' || activePing.status === 'checking'}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 disabled:opacity-60 cursor-pointer"
                title="Ping /api/v1/health to measure live latency"
              >
                <RefreshCw
                  className={`w-3 h-3 ${
                    prodPing.status === 'checking' || activePing.status === 'checking'
                      ? 'animate-spin'
                      : ''
                  }`}
                />
                <span>Ping Again</span>
              </button>
            </div>
            <div className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100 break-all">
              https://earth-ramp-hub.ai.studio/api/v1
            </div>
            <div className="space-y-1 text-[11.5px] font-mono tabular-nums">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    prodPing.status === 'online'
                      ? 'bg-emerald-500'
                      : prodPing.status === 'checking'
                        ? 'bg-slate-400 animate-pulse'
                        : 'bg-amber-500'
                  }`}
                />
                <span className="text-slate-600 dark:text-slate-300">
                  earth-ramp-hub.ai.studio:{' '}
                  {prodPing.status === 'checking' && 'Pinging…'}
                  {prodPing.status === 'online' && (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      Active &amp; Online · {prodPing.latencyMs} ms
                    </span>
                  )}
                  {prodPing.status === 'error' && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      HTTP {prodPing.httpStatus} · {prodPing.latencyMs} ms
                    </span>
                  )}
                  {prodPing.status === 'offline' && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Offline
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    activePing.status === 'online'
                      ? 'bg-emerald-500'
                      : activePing.status === 'checking'
                        ? 'bg-slate-400 animate-pulse'
                        : 'bg-amber-500'
                  }`}
                />
                <span className="text-slate-600 dark:text-slate-300 truncate" title={activeHostLabel}>
                  Active host:{' '}
                  {activePing.status === 'checking' && 'Pinging…'}
                  {activePing.status === 'online' && (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      Live · {activePing.latencyMs} ms
                    </span>
                  )}
                  {activePing.status === 'error' && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      HTTP {activePing.httpStatus} · {activePing.latencyMs} ms
                    </span>
                  )}
                  {activePing.status === 'offline' && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Unreachable
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
          <div>
            <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
              Supported Fiat Rails
            </div>
            <div className="mt-1 text-[14px] font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              USD (4 rails) · NGN (4 rails)
            </div>
          </div>
          <div>
            <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
              Quote Lock Window
            </div>
            <div className="mt-1 text-[14px] font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              60 seconds guaranteed FX
            </div>
          </div>
          <div>
            <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
              Webhook Signing
            </div>
            <div className="mt-1 font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100">
              HMAC-SHA256 + 5m window
            </div>
          </div>
        </div>
      </section>

      {/* Downloadable API Documentation Hub */}
      <DocsDownloadPanel />

      {/* Architecture Flow Diagram */}
      <section className="space-y-4">
        <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
          01. End-to-End Integration Architecture
        </h2>
        <p className="text-[15px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-2xl">
          All authenticated POST calls must originate from your server backend using a secret API
          key. Never embed <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">sk_live_</code> keys
          inside client-side web bundles or mobile binaries.
        </p>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1722] p-6 overflow-x-auto">
          <svg
            viewBox="0 0 920 180"
            className="w-full min-w-[700px] h-auto"
            role="img"
            aria-label="Earth Cash On-Ramp Architecture Flow"
          >
            {/* Step Boxes */}
            {[
              { x: 10, label: 'Your App UI', sub: 'Web / Mobile Wallet' },
              { x: 195, label: 'Your Backend', sub: 'Bearer Key + Idempotency' },
              { x: 380, label: 'Earth Cash API', sub: 'Quote · KYC · Orders' },
              { x: 565, label: 'Fiat Banking Rails', sub: 'ACH / FedNow / NIP' },
              { x: 750, label: 'On-Chain Relayer', sub: 'Optimism · Base · BTC' },
            ].map((node, i) => (
              <g key={node.label}>
                <rect
                  x={node.x}
                  y={36}
                  width={160}
                  height={72}
                  rx={8}
                  className={
                    i === 2
                      ? 'fill-teal-700 dark:fill-teal-600 stroke-teal-800 dark:stroke-teal-400'
                      : 'fill-white dark:fill-[#16202C] stroke-slate-300 dark:stroke-slate-700'
                  }
                  strokeWidth={1.2}
                />
                <text
                  x={node.x + 80}
                  y={67}
                  textAnchor="middle"
                  className={
                    i === 2
                      ? 'fill-white font-semibold text-[13px]'
                      : 'fill-slate-900 dark:fill-slate-100 font-semibold text-[13px]'
                  }
                  style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
                >
                  {node.label}
                </text>
                <text
                  x={node.x + 80}
                  y={87}
                  textAnchor="middle"
                  className={
                    i === 2
                      ? 'fill-teal-100 text-[11px]'
                      : 'fill-slate-500 dark:fill-slate-400 text-[11px]'
                  }
                  style={{ fontFamily: 'DM Sans, sans-serif' }}
                >
                  {node.sub}
                </text>

                {i < 4 && (
                  <g>
                    <line
                      x1={node.x + 160}
                      y1={72}
                      x2={node.x + 185}
                      y2={72}
                      className="stroke-slate-400 dark:stroke-slate-500"
                      strokeWidth={1.5}
                    />
                    <polygon
                      points={`${node.x + 185},67 ${node.x + 193},72 ${node.x + 185},77`}
                      className="fill-slate-400 dark:fill-slate-500"
                    />
                  </g>
                )}
              </g>
            ))}

            {/* Webhook Return Path */}
            <path
              d="M 460 108 L 460 150 L 275 150 L 275 112"
              fill="none"
              className="stroke-teal-700 dark:stroke-teal-400"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
            <polygon
              points="270,117 275,109 280,117"
              className="fill-teal-700 dark:fill-teal-400"
            />
            <text
              x={367}
              y={144}
              textAnchor="middle"
              className="fill-teal-800 dark:fill-teal-300 text-[11px] font-medium"
              style={{ fontFamily: 'IBM Plex Mono, monospace' }}
            >
              POST webhook (EarthCash-Signature)
            </text>

            {/* World ID Optional Path */}
            <text
              x={745}
              y={144}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[11px]"
              style={{ fontFamily: 'DM Sans, sans-serif' }}
            >
              Optional: ERC-4337 gasless relay + World ID Proof of Personhood
            </text>
          </svg>
        </div>
      </section>

      {/* Quickstart POST Request */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
              02. Quickstart: Create Your First Order
            </h2>
            <p className="mt-1 text-[14.5px] text-slate-600 dark:text-slate-300">
              Switch between USD and NGN (Nigerian Naira) to inspect a production-ready POST request.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
              {(['NGN', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setQuickstartCurrency(cur)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    quickstartCurrency === cur
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cur === 'NGN' ? 'NGN (Naira)' : 'USD (Dollar)'}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
              {LANG_LABELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setQuickstartLang(l.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    quickstartLang === l.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <CodeBlock
          code={snippet}
          label={`POST /v1/onramp/orders · ${quickstartCurrency} Example`}
        />
      </section>

      {/* Supported Fiat Rails Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
              03. Supported Fiat Payment Rails (USD &amp; NGN)
            </h2>
            <p className="mt-1 text-[14.5px] text-slate-600 dark:text-slate-300">
              Pass the <code className="font-mono text-[13px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">payment_method</code> value into quotes and orders.
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
            {(['ALL', 'USD', 'NGN'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRailFilter(f)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  railFilter === f
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f === 'ALL' ? 'All Rails' : f}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Currency</th>
                <th className="py-3 px-4 whitespace-nowrap">Method Key</th>
                <th className="py-3 px-4 whitespace-nowrap">Rail Name</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Min / Max</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Fee</th>
                <th className="py-3 px-4 whitespace-nowrap">Settlement Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {filteredRails.map((rail) => (
                <tr key={rail.method} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 font-mono text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {rail.currency}
                  </td>
                  <td className="py-3 px-4 font-mono text-[12.5px] text-teal-700 dark:text-teal-400 whitespace-nowrap">
                    {rail.method}
                  </td>
                  <td className="py-3 px-4 text-slate-800 dark:text-slate-200">
                    <div className="font-medium">{rail.label}</div>
                    <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">{rail.notes}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[12.5px] tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {rail.min} – {rail.max}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[12.5px] tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {rail.fee}
                  </td>
                  <td className="py-3 px-4 text-[13px] text-slate-600 dark:text-slate-300">
                    {rail.settlement}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supported Crypto Assets */}
      <section className="space-y-4">
        <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
          04. Supported Crypto Assets &amp; Token Contracts
        </h2>
        <p className="text-[14.5px] text-slate-600 dark:text-slate-300 max-w-3xl">
          Includes official WLD ERC-20 deployments on Optimism and Ethereum Mainnet as documented in
          the attached Worldcoin Whitepaper, with automated jurisdiction screening for restricted
          territories.
        </p>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Asset</th>
                <th className="py-3 px-4 whitespace-nowrap">Supported Networks</th>
                <th className="py-3 px-4 whitespace-nowrap">Gasless Relay</th>
                <th className="py-3 px-4">Contract &amp; Compliance Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {SUPPORTED_ASSETS.map((asset) => (
                <tr key={asset.symbol} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{asset.symbol}</span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400 text-[12.5px]">{asset.name}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                    {asset.networks.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {asset.gaslessRelay}
                  </td>
                  <td className="py-3 px-4 text-[12.5px] text-slate-600 dark:text-slate-400">
                    <div className={asset.symbol === 'WLD' ? 'font-mono text-[11.5px] text-slate-800 dark:text-slate-200 break-all' : ''}>
                      {asset.contractNote}
                    </div>
                    <div className="mt-0.5 text-slate-500 dark:text-slate-400">{asset.jurisdictionNote}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
