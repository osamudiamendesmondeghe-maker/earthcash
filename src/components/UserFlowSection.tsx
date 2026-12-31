import { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { CHECKOUT_STEPS } from '../data/guidesData';
import { apiUrl } from '../lib/apiBase';
import { CodeBlock } from './CodeBlock';

interface SimOrder {
  order_id: string;
  status: string;
  fiat_currency: string;
  fiat_amount: number;
  fiat_amount_paid: number;
  crypto_asset: string;
  crypto_amount: string;
  network: string;
  wallet_address: string;
  payment_method: string;
  tx_hash: string | null;
  payment_instructions: Record<string, string | number | null>;
  webhook_events?: { event_id: string; type: string; signature_header: string; payload: unknown }[];
}

export function UserFlowSection() {
  const [railMode, setRailMode] = useState<'NGN' | 'USD'>('NGN');
  const [amount, setAmount] = useState<string>('150000');
  const [asset, setAsset] = useState<'WLD' | 'USDC' | 'USDT' | 'ETH' | 'BTC'>('WLD');
  const [method, setMethod] = useState<string>('nip_bank_transfer');
  const [wallet, setWallet] = useState<string>('0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD');
  const [attachWorldId, setAttachWorldId] = useState<boolean>(true);

  const [simStep, setSimStep] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quoteData, setQuoteData] = useState<Record<string, unknown> | null>(null);
  const [orderData, setOrderData] = useState<SimOrder | null>(null);
  const [lastWebhook, setLastWebhook] = useState<Record<string, unknown> | null>(null);

  const switchCurrency = (cur: 'NGN' | 'USD') => {
    setRailMode(cur);
    setSimStep(0);
    setQuoteData(null);
    setOrderData(null);
    setLastWebhook(null);
    setErrorMsg(null);
    if (cur === 'NGN') {
      setAmount('150000');
      setAsset('WLD');
      setMethod('nip_bank_transfer');
      setWallet('0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD');
    } else {
      setAmount('250');
      setAsset('USDC');
      setMethod('debit_card');
      setWallet('0x71C7656EC7ab88b098defB751B7401B5f6d8976F');
    }
  };

  const defaultNetwork =
    asset === 'BTC' ? 'bitcoin' : asset === 'USDT' ? 'tron' : asset === 'WLD' ? 'optimism' : 'optimism';

  const handleQuote = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/v1/quotes'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
        },
        body: JSON.stringify({
          fiat_currency: railMode,
          fiat_amount: Number(amount),
          crypto_asset: asset,
          network: defaultNetwork,
          payment_method: method,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`[${data?.error?.code}] ${data?.error?.message}`);
      } else {
        setQuoteData(data);
        setSimStep(1);
      }
    } catch {
      setErrorMsg('Failed to reach sandbox quote endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateOrder = async () => {
    if (!quoteData) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/v1/onramp/orders'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
          'Idempotency-Key': `sim-${Date.now()}`,
        },
        body: JSON.stringify({
          quote_id: quoteData.quote_id,
          wallet_address: wallet,
          customer_reference: railMode === 'NGN' ? 'usr_chidi_okafor' : 'usr_maya_patel',
          customer_country: railMode === 'NGN' ? 'NG' : 'GB',
          is_smart_wallet: defaultNetwork === 'optimism',
          ...(attachWorldId
            ? {
                world_id_proof: {
                  verification_level: 'orb',
                  merkle_root: '0x1e4a9b2c8d3f0a1b2c3d4e5f6a7b8c9d',
                  nullifier_hash: '0x2a7f91c4e8b031d67f890abc1234',
                  proof: '0x0918273645abcdef',
                },
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`[${data?.error?.code}] ${data?.error?.message}`);
      } else {
        setOrderData(data);
        setLastWebhook(data.webhook_events?.[0] ?? null);
        setSimStep(2);
      }
    } catch {
      setErrorMsg('Failed to create sandbox order.');
    } finally {
      setLoading(false);
    }
  };

  const handleSimulate = async (outcome: 'payment_detected' | 'settle' | 'underpaid' | 'fail') => {
    if (!orderData) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/v1/sandbox/orders/${orderData.order_id}/simulate`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
        },
        body: JSON.stringify({ outcome }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`[${data?.error?.code}] ${data?.error?.message}`);
      } else {
        setOrderData(data.order);
        setLastWebhook(data.dispatched_event);
        setSimStep(outcome === 'settle' || outcome === 'fail' ? 4 : 3);
      }
    } catch {
      setErrorMsg('Failed to simulate payment transition.');
    } finally {
      setLoading(false);
    }
  };

  const resetSim = () => {
    setSimStep(0);
    setQuoteData(null);
    setOrderData(null);
    setLastWebhook(null);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-12">
      <section className="space-y-4 pb-8 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-[30px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
              Step-by-Step User Transaction Flow
            </h1>
            <p className="text-[15px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-2xl">
              Follow these seven stages to build a frictionless USD or NGN (Naira) checkout with
              clear status transitions, idempotency protection, and zero-trust payment confirmation.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
            {(['NGN', 'USD'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => switchCurrency(cur)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  railMode === cur
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cur === 'NGN' ? 'NGN (Naira) Flow' : 'USD (Dollar) Flow'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Live Checkout Simulator */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
              Interactive Checkout Flow Simulator ({railMode})
            </h2>
            <p className="text-[14px] text-slate-600 dark:text-slate-300">
              Walk through a real sandbox order lifecycle powered by the local Express API server.
            </p>
          </div>
          {simStep > 0 && (
            <button
              type="button"
              onClick={resetSim}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset Flow
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Form & Step Controls */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1722] p-5 space-y-5">
            <div className="flex items-center justify-between text-[12px] font-mono text-slate-500 dark:text-slate-400">
              <span>Step {Math.min(simStep + 1, 4)} of 4</span>
              <span>
                {simStep === 0
                  ? 'Quote'
                  : simStep === 1
                    ? 'Confirm Order'
                    : simStep === 2
                      ? 'Local Payment'
                      : 'Settled'}
              </span>
            </div>

            {simStep === 0 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Fiat Amount ({railMode})
                  </label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Crypto Asset
                    </label>
                    <select
                      value={asset}
                      onChange={(e) => {
                        const next = e.target.value as 'WLD' | 'USDC' | 'USDT' | 'ETH' | 'BTC';
                        setAsset(next);
                        if (next === 'BTC') setWallet('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh');
                        else if (next === 'USDT') setWallet('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
                        else setWallet('0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD');
                      }}
                      className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="WLD">WLD (Optimism)</option>
                      <option value="USDC">USDC (Optimism)</option>
                      <option value="USDT">USDT (Tron TRC-20)</option>
                      <option value="ETH">ETH (Optimism)</option>
                      <option value="BTC">BTC (Bitcoin)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Payment Rail
                    </label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {railMode === 'NGN' ? (
                        <>
                          <option value="nip_bank_transfer">NIP Bank Transfer</option>
                          <option value="ngn_virtual_account">Virtual Account</option>
                          <option value="ngn_card">NGN Card (3DS)</option>
                          <option value="ussd">USSD Code</option>
                        </>
                      ) : (
                        <>
                          <option value="debit_card">US Debit Card</option>
                          <option value="ach_pull">ACH Pull</option>
                          <option value="fednow">FedNow / RTP</option>
                          <option value="wire_transfer">Domestic Wire</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Destination Wallet Address
                  </label>
                  <input
                    type="text"
                    value={wallet}
                    onChange={(e) => setWallet(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12.5px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachWorldId}
                    onChange={(e) => setAttachWorldId(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Attach Orb-verified World ID proof (Tier 2 instant release)</span>
                </label>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleQuote}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>1. Get Locked Quote</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {simStep === 1 && quoteData && (
              <div className="space-y-4">
                <div className="space-y-2.5 text-[13.5px] border-y border-slate-200 dark:border-slate-800 py-4">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Quote ID</span>
                    <span className="font-mono text-[12.5px] text-slate-900 dark:text-slate-100">{String(quoteData.quote_id)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">You Pay</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                      {railMode === 'NGN' ? '₦' : '$'}
                      {Number(quoteData.fiat_amount).toLocaleString()} {railMode}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Processing + Network Fee</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {railMode === 'NGN' ? '₦' : '$'}
                      {(Number(quoteData.processing_fee_fiat) + Number(quoteData.network_fee_fiat)).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                    <span className="font-medium text-slate-900 dark:text-white">User Receives</span>
                    <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                      {String(quoteData.crypto_amount)} {asset}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCreateOrder}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>2. Create On-Ramp Order</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {simStep >= 2 && orderData && (
              <div className="space-y-4">
                <div className="space-y-2 text-[13px] border-y border-slate-200 dark:border-slate-800 py-3.5">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Order Status</span>
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                      {orderData.status}
                    </span>
                  </div>
                  {Object.entries(orderData.payment_instructions).slice(0, 5).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-slate-400 truncate">{k.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-[12px] text-slate-900 dark:text-slate-100 text-right truncate max-w-[200px]">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                  {orderData.tx_hash && (
                    <div className="flex justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                      <span className="text-slate-500 dark:text-slate-400">tx_hash</span>
                      <span className="font-mono text-[11.5px] text-teal-700 dark:text-teal-400 truncate max-w-[180px]">
                        {orderData.tx_hash}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-slate-600 dark:text-slate-300">
                    Simulate Webhook / Banking Event:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSimulate('payment_detected')}
                      className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      Payment Detected
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSimulate('underpaid')}
                      className="px-3 py-2 rounded-md border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-xs font-medium text-amber-800 dark:text-amber-300 cursor-pointer whitespace-nowrap"
                    >
                      NGN Underpaid
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSimulate('fail')}
                      className="px-3 py-2 rounded-md border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/40 text-xs font-medium text-red-800 dark:text-red-300 cursor-pointer whitespace-nowrap"
                    >
                      Simulate Failure
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSimulate('settle')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Settle On-Chain
                    </button>
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-[12.5px] font-mono text-red-800 dark:text-red-300">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right: Live JSON & Webhook Payload Inspector */}
          <div className="lg:col-span-7 flex flex-col">
            <CodeBlock
              code={
                lastWebhook
                  ? JSON.stringify(lastWebhook, null, 2)
                  : orderData
                    ? JSON.stringify(orderData, null, 2)
                    : quoteData
                      ? JSON.stringify(quoteData, null, 2)
                      : JSON.stringify(
                          {
                            ready: true,
                            tip: 'Click "1. Get Locked Quote" to execute a real sandbox POST request and inspect the live order JSON and HMAC-signed webhook event here.',
                          },
                          null,
                          2
                        )
              }
              label={
                lastWebhook
                  ? `Emitted Signed Webhook · ${String(lastWebhook.type)}`
                  : orderData
                    ? `Order Response · ${orderData.order_id}`
                    : quoteData
                      ? `Quote Response · ${String(quoteData.quote_id)}`
                      : 'Live API & Webhook Inspector'
              }
              maxHeightClass="max-h-[400px] h-full"
              className="flex-1"
            />
          </div>
        </div>
      </section>

      {/* 7-Stage Step-by-Step Guide */}
      <section className="space-y-4">
        <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
          Seven-Stage Checkout Implementation Checklist
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
          {CHECKOUT_STEPS.map((step) => (
            <article key={step.number} className="py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 space-y-1.5">
                <div className="font-mono text-[12px] font-semibold text-teal-700 dark:text-teal-400">
                  Stage {step.number} · {step.endpoint}
                </div>
                <h3 className="text-[17px] font-semibold text-slate-900 dark:text-white">
                  {step.title}
                </h3>
              </div>
              <div className="lg:col-span-8 space-y-3 text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">User Experience: </span>
                  {step.userAction}
                </div>
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Backend Action: </span>
                  {step.systemAction}
                </div>
                <div className="pt-2 text-[13.5px] text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-md px-3.5 py-2.5">
                  <span className="font-mono text-[11.5px] font-semibold text-teal-700 dark:text-teal-400 mr-2">
                    {railMode} Note:
                  </span>
                  {railMode === 'NGN' ? step.ngnDetail : step.usdDetail}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
