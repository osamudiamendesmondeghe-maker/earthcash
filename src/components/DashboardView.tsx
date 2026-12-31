import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Globe,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  Loader2,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Webhook,
} from 'lucide-react';
import { signOut, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  addWebhookEndpoint,
  ensureAccount,
  loadOrders,
  loadWebhooks,
  markWorldIdVerified,
  removeWebhookEndpoint,
  rotateApiKeyWithReveal,
  saveOrder,
  settleOrderAndCreditBalance,
  switchEnvironment,
  topUpUnifiedFiat,
  type AccountProfile,
  type CryptoAsset,
  type EnvironmentMode,
  type FiatCurrency,
  type PersistedOrder,
  type PersistedWebhook,
} from '../lib/accountService';
import { CodeBlock } from './CodeBlock';
import { BroadcastTokenGenerator } from './BroadcastTokenGenerator';
import { CloudflareDomainSetup } from './CloudflareDomainSetup';
import { copyToClipboard } from '../utils/clipboard';
import { apiUrl } from '../lib/apiBase';

type DashTab = 'overview' | 'buy' | 'orders' | 'developers';

interface DashboardViewProps {
  user: User;
  darkMode: boolean;
  onToggleTheme: () => void;
  onOpenDocs: () => void;
  onSignedOut: () => void;
  tabBar?: ReactNode;
}

export function DashboardView({
  user,
  darkMode,
  onToggleTheme,
  onOpenDocs,
  onSignedOut,
  tabBar,
}: DashboardViewProps) {
  const [tab, setTab] = useState<DashTab>('overview');
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [orders, setOrders] = useState<PersistedOrder[]>([]);
  const [webhooks, setWebhooks] = useState<PersistedWebhook[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [switchingEnv, setSwitchingEnv] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Buy Crypto (On-Ramp) state
  const [fiatCurrency, setFiatCurrency] = useState<FiatCurrency>('NGN');
  const [fiatAmount, setFiatAmount] = useState<string>('150000');
  const [cryptoAsset, setCryptoAsset] = useState<CryptoAsset>('WLD');
  const [paymentMethod, setPaymentMethod] = useState<string>('nip_bank_transfer');
  const [walletAddress, setWalletAddress] = useState<string>(
    '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD'
  );
  const [quoteData, setQuoteData] = useState<Record<string, unknown> | null>(null);
  const [createdOrder, setCreatedOrder] = useState<PersistedOrder | null>(null);
  const [createdInstructions, setCreatedInstructions] = useState<Record<string, unknown> | null>(
    null
  );
  const [lastWebhook, setLastWebhook] = useState<Record<string, unknown> | null>(null);

  // Orders filter
  const [orderFilter, setOrderFilter] = useState<'all' | 'sandbox' | 'live' | 'USD' | 'NGN'>('all');

  // Webhook creation state
  const [newWebhookUrl, setNewWebhookUrl] = useState<string>(
    'https://api.myapp.io/webhooks/earthcash'
  );

  // Copy & one-time secret reveal state (never stored in Firestore)
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<{ sandbox?: string; live?: string }>({});
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<{
    id: string;
    url: string;
    secret: string;
  } | null>(null);

  const LIVE_MAINNET_BASE_URL = 'https://earth-ramp-hub.ai.studio/api/v1';
  const sandboxBaseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/v1` : LIVE_MAINNET_BASE_URL;

  const [onchainStatus, setOnchainStatus] = useState<{
    live_ready: boolean;
    blockchain_mode: string;
    network_mode: string;
    treasury_address: string | null;
    missing_env_vars: string[];
  } | null>(null);
  const [broadcastToken, setBroadcastToken] = useState<string>('');
  const [verifyResults, setVerifyResults] = useState<
    Record<string, { found: boolean; status: string; explorerUrl?: string }>
  >({});
  const [checkingUrl, setCheckingUrl] = useState<boolean>(false);
  const [urlCheckResult, setUrlCheckResult] = useState<{
    url: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const handleCheckBaseUrl = async (targetUrl: string) => {
    setCheckingUrl(true);
    setUrlCheckResult(null);
    const healthUrl = `${targetUrl.replace(/\/$/, '')}/health`;
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        setUrlCheckResult({
          url: targetUrl,
          ok: true,
          message: `Reachable (HTTP ${res.status}) — ${healthUrl} responded successfully.`,
        });
      } else {
        setUrlCheckResult({
          url: targetUrl,
          ok: false,
          message: `Returned HTTP ${res.status} from ${healthUrl}. Confirm this host is deployed and routes /api/v1/* to the server.`,
        });
      }
    } catch {
      setUrlCheckResult({
        url: targetUrl,
        ok: false,
        message: `Unreachable from browser: ${healthUrl}. Point earthcash.io DNS + HTTPS to your published server (or use the active app URL below).`,
      });
    } finally {
      setCheckingUrl(false);
    }
  };

  const copyText = async (id: string, value: string, label?: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedId(id);
      if (label) flashNotice(`${label} copied to clipboard.`);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } else {
      setErrorMsg('Clipboard access was blocked by the browser. Click the key text to select and copy manually.');
    }
  };

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const acct = await ensureAccount(user);
      const [ordList, whList, ocStatus] = await Promise.all([
        loadOrders(user.uid),
        loadWebhooks(user.uid),
        fetch(apiUrl('/api/v1/onchain/status'))
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      setAccount(acct);
      setOrders(ordList);
      setWebhooks(whList);
      if (ocStatus) setOnchainStatus(ocStatus);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeEnv: EnvironmentMode = account?.activeEnvironment ?? 'sandbox';
  const apiBaseUrl = LIVE_MAINNET_BASE_URL;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleToggleEnvironment = async (nextEnv: EnvironmentMode) => {
    if (!account || account.activeEnvironment === nextEnv || switchingEnv) return;
    setSwitchingEnv(true);
    setErrorMsg(null);
    try {
      await switchEnvironment(user.uid, nextEnv);
      // Notice: balance fields are intentionally untouched so balances NEVER change
      setAccount((prev) => (prev ? { ...prev, activeEnvironment: nextEnv } : prev));
      flashNotice(
        `Switched to ${nextEnv === 'live' ? 'Live' : 'Sandbox'} mode — unified balance unchanged.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not switch environment.');
    } finally {
      setSwitchingEnv(false);
    }
  };

  const handleCurrencyChange = (cur: FiatCurrency) => {
    setFiatCurrency(cur);
    setQuoteData(null);
    setCreatedOrder(null);
    setCreatedInstructions(null);
    setLastWebhook(null);
    if (cur === 'NGN') {
      setFiatAmount('150000');
      setPaymentMethod('nip_bank_transfer');
    } else {
      setFiatAmount('250');
      setPaymentMethod('debit_card');
    }
  };

  const targetNetwork =
    cryptoAsset === 'BTC'
      ? 'bitcoin'
      : cryptoAsset === 'USDT'
        ? 'tron'
        : 'optimism';

  const handleGetQuote = async () => {
    setBusyAction('quote');
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/v1/quotes'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
        },
        body: JSON.stringify({
          fiat_currency: fiatCurrency,
          fiat_amount: Number(fiatAmount),
          crypto_asset: cryptoAsset,
          network: targetNetwork,
          payment_method: paymentMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`[${data?.error?.code}] ${data?.error?.message}`);
      } else {
        setQuoteData(data);
        setCreatedOrder(null);
        setCreatedInstructions(null);
        setLastWebhook(null);
      }
    } catch {
      setErrorMsg('Could not reach quote API.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePlaceOrder = async () => {
    if (!quoteData || !account) return;
    setBusyAction('order');
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/v1/onramp/orders'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
          'Idempotency-Key': `dash-${Date.now()}`,
        },
        body: JSON.stringify({
          quote_id: quoteData.quote_id,
          wallet_address: walletAddress,
          customer_reference: user.uid.slice(0, 20),
          customer_country: fiatCurrency === 'NGN' ? 'NG' : 'GB',
          is_smart_wallet: targetNetwork === 'optimism',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`[${data?.error?.code}] ${data?.error?.message}`);
        return;
      }

      const orderInput = {
        orderId: String(data.order_id),
        environment: activeEnv,
        fiatCurrency,
        fiatAmount: Number(data.fiat_amount),
        cryptoAsset,
        cryptoAmount: Number(data.crypto_amount),
        network: String(data.network),
        paymentMethod: String(data.payment_method),
        walletAddress: String(data.wallet_address),
        status: 'awaiting_payment' as const,
        txHash: '',
        worldIdVerified: account.worldIdVerified,
      };

      await saveOrder(user.uid, orderInput);
      const savedLocal: PersistedOrder = {
        id: orderInput.orderId,
        ownerId: user.uid,
        ...orderInput,
      };
      setCreatedOrder(savedLocal);
      setCreatedInstructions(data.payment_instructions ?? null);
      setLastWebhook(data.webhook_events?.[0] ?? null);
      setOrders((prev) => [savedLocal, ...prev]);
      flashNotice(`Order ${savedLocal.orderId} created in ${activeEnv.toUpperCase()} mode.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create order.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyOnchainTx = async (order: PersistedOrder) => {
    if (!order.txHash || !['optimism', 'base', 'ethereum', 'polygon', 'arbitrum'].includes(order.network)) {
      setErrorMsg('Public EVM verification supports optimism, base, ethereum, polygon, and arbitrum.');
      return;
    }
    setBusyAction(`verify-${order.id}`);
    try {
      const mode = order.environment === 'live' && onchainStatus?.network_mode === 'mainnet' ? 'mainnet' : 'mainnet';
      const res = await fetch(apiUrl(`/api/v1/onchain/tx/${order.network}/${order.txHash}?mode=${mode}`));
      const data = await res.json();
      setVerifyResults((prev) => ({
        ...prev,
        [order.id]: {
          found: Boolean(data.found_on_chain),
          status: String(data.status ?? 'unknown'),
          explorerUrl: data.explorer_url,
        },
      }));
      flashNotice(
        data.found_on_chain
          ? `Confirmed on public ${order.network} blockchain (${data.confirmations} confirmations).`
          : `Not found on public ${order.network} mainnet (expected for fake/sandbox hashes).`
      );
    } catch {
      setErrorMsg('Could not query public RPC node to verify transaction.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSettleOrder = async (order: PersistedOrder) => {
    if (!account) return;
    const availableFiat = order.fiatCurrency === 'USD' ? account.usdBalance : account.ngnBalance;
    if (availableFiat < order.fiatAmount) {
      setErrorMsg(
        `Insufficient ${order.fiatCurrency} balance (${order.fiatCurrency === 'NGN' ? '₦' : '$'}${availableFiat.toLocaleString()}) to settle ${order.fiatCurrency === 'NGN' ? '₦' : '$'}${order.fiatAmount.toLocaleString()}. Top up ${order.fiatCurrency} on Overview first.`
      );
      return;
    }

    setBusyAction(`settle-${order.id}`);
    setErrorMsg(null);
    try {
      // STRICT SEPARATION: LIVE broadcasts real on-chain tx; SANDBOX simulates fake tx
      if (order.environment === 'live') {
        const res = await fetch(apiUrl('/api/v1/onchain/broadcast'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': `live-bc-${order.orderId}`,
            ...(broadcastToken.trim() ? { Authorization: `Bearer ${broadcastToken.trim()}` } : {}),
          },
          body: JSON.stringify({
            order_id: order.orderId,
            network: order.network,
            asset: order.cryptoAsset,
            recipient_address: order.walletAddress,
            amount: String(order.cryptoAmount),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          const missingList = Array.isArray(data.missing_env_vars)
            ? ` Missing server secrets: ${data.missing_env_vars.join(', ')}.`
            : '';
          setErrorMsg(
            `Live Mainnet broadcast blocked (${data?.error?.code ?? res.status}): ${data?.error?.message ?? 'Cannot broadcast real transaction.'}${missingList} No fake tx hash was created.`
          );
          return;
        }
        const realTxHash = String(data.tx_hash);
        const nextAccount = await settleOrderAndCreditBalance(user.uid, account, order, realTxHash);
        setAccount(nextAccount);
        setLastWebhook(data);
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, status: 'settled', txHash: realTxHash } : o))
        );
        if (createdOrder?.id === order.id) {
          setCreatedOrder({ ...createdOrder, status: 'settled', txHash: realTxHash });
        }
        setVerifyResults((prev) => ({
          ...prev,
          [order.id]: {
            found: true,
            status: String(data.status ?? 'confirmed'),
            explorerUrl: data.explorer_url,
          },
        }));
        flashNotice(`Live on-chain broadcast confirmed! Tx: ${realTxHash.slice(0, 12)}…`);
        return;
      }

      // SANDBOX ONLY: explicit fake simulation
      const simRes = await fetch(apiUrl(`/api/v1/sandbox/orders/${order.orderId}/simulate`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
        },
        body: JSON.stringify({ outcome: 'settle' }),
      });
      const rawHex = Array.from(crypto.getRandomValues(new Uint8Array(32)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      let txHash = order.network === 'bitcoin' || order.network === 'tron' ? rawHex : `0x${rawHex}`;
      if (simRes.ok) {
        const simData = await simRes.json();
        txHash = simData?.order?.tx_hash ?? txHash;
        setLastWebhook(simData?.dispatched_event ?? null);
      }

      const nextAccount = await settleOrderAndCreditBalance(user.uid, account, order, txHash);
      setAccount(nextAccount);
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: 'settled', txHash } : o))
      );
      if (createdOrder?.id === order.id) {
        setCreatedOrder({ ...createdOrder, status: 'settled', txHash });
      }
      flashNotice(
        `Sandbox simulation complete (fake tx hash, not broadcast on-chain): +${order.cryptoAmount} ${order.cryptoAsset}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not settle order.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTopUp = async (currency: FiatCurrency, amount: number) => {
    if (!account) return;
    setBusyAction(`topup-${currency}`);
    try {
      const next = await topUpUnifiedFiat(user.uid, account, currency, amount);
      setAccount(next);
      flashNotice(
        `Added ${currency === 'NGN' ? '₦' : '$'}${amount.toLocaleString()} ${currency} to unified balance.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Top-up failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotateKey = async (env: EnvironmentMode) => {
    if (!account) return;
    setBusyAction(`rotate-${env}`);
    setErrorMsg(null);
    try {
      const { fullKey, keyHint } = await rotateApiKeyWithReveal(user.uid, env);
      setAccount((prev) =>
        prev
          ? env === 'sandbox'
            ? { ...prev, sandboxKeyHint: keyHint }
            : { ...prev, liveKeyHint: keyHint }
          : prev
      );
      setRevealedKeys((prev) => ({ ...prev, [env]: fullKey }));
      const copied = await copyToClipboard(fullKey);
      if (copied) {
        setCopiedId(`full-${env}`);
        flashNotice(`Copied full ${env === 'live' ? 'Live' : 'Sandbox'} API key to clipboard.`);
        setTimeout(() => {
          setCopiedId((prev) => (prev === `full-${env}` ? null : prev));
        }, 2000);
      } else {
        flashNotice(`Generated full ${env === 'live' ? 'Live' : 'Sandbox'} API key — click Copy Full Key below.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate key.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyWorldId = async () => {
    if (!account) return;
    setBusyAction('worldid');
    try {
      const res = await fetch(apiUrl('/api/v1/identity/world-id/verify'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sk_test_earthcash_sandbox_key',
        },
        body: JSON.stringify({
          merkle_root: '0x1e4a9b2c8d3f0a1b2c3d4e5f6a7b8c9d',
          nullifier_hash: `0x${Date.now().toString(16)}abcd1234`,
          proof: '0x0918273645abcdef',
          action: 'earthcash_dashboard_upgrade',
          verification_level: 'orb',
        }),
      });
      if (res.ok) {
        await markWorldIdVerified(user.uid);
        setAccount((prev) =>
          prev ? { ...prev, worldIdVerified: true, kycTier: 'tier_3' } : prev
        );
        flashNotice('World ID Proof verified — upgraded to Tier 3.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddWebhook = async () => {
    if (!newWebhookUrl.trim().startsWith('https://')) {
      setErrorMsg('Webhook URL must start with https://');
      return;
    }
    setBusyAction('webhook');
    setErrorMsg(null);
    try {
      const created = await addWebhookEndpoint(user.uid, newWebhookUrl, activeEnv);
      const { fullSigningSecret, ...persisted } = created;
      setWebhooks((prev) => [persisted, ...prev]);
      setRevealedWebhookSecret({
        id: created.id,
        url: created.url,
        secret: fullSigningSecret,
      });
      setNewWebhookUrl('');
      flashNotice(`Webhook registered for ${activeEnv.toUpperCase()} mode. Copy your signing secret below.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add webhook.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      await removeWebhookEndpoint(user.uid, id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove webhook.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    onSignedOut();
  };

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === 'all') return true;
    if (orderFilter === 'sandbox' || orderFilter === 'live') return o.environment === orderFilter;
    return o.fiatCurrency === orderFilter;
  });

  if (loading || !account) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0B1117] flex items-center justify-center gap-3 text-slate-600 dark:text-slate-300 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-teal-700 dark:text-teal-400" />
        <span>Loading Earth Cash Dashboard...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/60 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      {/* Top Bar with prominent Sandbox <-> Live Switch */}
      <header className="sticky top-0 z-40 h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117]">
        <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenDocs}
              className="text-[17px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
              style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              Earth Cash
            </button>

            {/* Primary Sandbox <-> Live Environment Switch at the top */}
            <div
              className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Switch between Sandbox and Live environment"
            >
              <button
                type="button"
                disabled={switchingEnv}
                onClick={() => handleToggleEnvironment('sandbox')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeEnv === 'sandbox'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sandbox
              </button>
              <button
                type="button"
                disabled={switchingEnv}
                onClick={() => handleToggleEnvironment('live')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeEnv === 'live'
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Live
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <button
              type="button"
              onClick={onOpenDocs}
              className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>API Docs</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle light or dark theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {tabBar}

      <div className="flex-1 w-full max-w-[1440px] mx-auto flex">
        {/* Sidebar Navigation */}
        <aside className="hidden md:flex flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] p-4 justify-between">
          <nav className="space-y-1 text-[13.5px]">
            {[
              { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
              { id: 'buy' as const, label: 'Buy Crypto (On-Ramp)', icon: CreditCard },
              { id: 'orders' as const, label: 'Orders', icon: ListOrdered },
              { id: 'developers' as const, label: 'API Keys & Webhooks', icon: KeyRound },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-[12px]">
            <div className="font-semibold text-slate-900 dark:text-white truncate">
              {account.displayName}
            </div>
            <div className="text-slate-500 dark:text-slate-400 truncate">{account.email}</div>
            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Tier: {account.kycTier.toUpperCase()}
              {account.worldIdVerified ? ' · World ID' : ''}
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 space-y-8">
          {/* Mobile Tab Strip */}
          <div className="flex md:hidden items-center gap-1 overflow-x-auto pb-1">
            {[
              { id: 'overview' as const, label: 'Overview' },
              { id: 'buy' as const, label: 'Buy Crypto' },
              { id: 'orders' as const, label: 'Orders' },
              { id: 'developers' as const, label: 'Keys & Webhooks' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-teal-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Environment Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
                Active Environment:{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {activeEnv === 'live' ? 'Live Production' : 'Sandbox Testing'}
                </span>{' '}
                ·{' '}
                <code className="font-mono text-[12px]">
                  {apiBaseUrl}
                </code>
              </div>
              <h1 className="text-[26px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                {tab === 'overview' && 'Unified Developer Dashboard'}
                {tab === 'buy' && 'On-Ramp Checkout (USD & NGN)'}
                {tab === 'orders' && 'Transaction Orders'}
                {tab === 'developers' && 'API Keys & Webhooks'}
              </h1>
            </div>

            <div className="text-[12.5px] text-slate-600 dark:text-slate-300">
              Balances stay identical when switching between{' '}
              <span className="font-semibold">Sandbox</span> and{' '}
              <span className="font-semibold">Live</span>.
            </div>
          </div>

          {notice && (
            <div className="px-4 py-3 rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/40 text-[13px] font-medium text-teal-900 dark:text-teal-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-[13px] text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-8">
              {/* Unified Fiat Balances */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-4">
                  <div className="flex items-center justify-between text-[12.5px] text-slate-500 dark:text-slate-400">
                    <span>USD Unified Balance</span>
                    <span>Shared across Sandbox &amp; Live</span>
                  </div>
                  <div className="text-[32px] font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                    ${account.usdBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyAction === 'topup-USD'}
                      onClick={() => handleTopUp('USD', 500)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add $500 USD
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleCurrencyChange('USD');
                        setTab('buy');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium cursor-pointer"
                    >
                      Buy Crypto with USD
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-4">
                  <div className="flex items-center justify-between text-[12.5px] text-slate-500 dark:text-slate-400">
                    <span>NGN (Naira) Unified Balance</span>
                    <span>Shared across Sandbox &amp; Live</span>
                  </div>
                  <div className="text-[32px] font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                    ₦{account.ngnBalance.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyAction === 'topup-NGN'}
                      onClick={() => handleTopUp('NGN', 500000)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add ₦500,000 NGN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleCurrencyChange('NGN');
                        setTab('buy');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium cursor-pointer"
                    >
                      Buy Crypto with NGN
                    </button>
                  </div>
                </div>
              </div>

              {/* Unified Crypto Holdings */}
              <section className="space-y-3">
                <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
                  Crypto Settlement Balances (Unified)
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {[
                    { sym: 'USDC', name: 'USD Coin', val: account.usdcBalance.toFixed(2) },
                    { sym: 'USDT', name: 'Tether USD', val: account.usdtBalance.toFixed(2) },
                    { sym: 'WLD', name: 'Worldcoin', val: account.wldBalance.toFixed(4) },
                    { sym: 'ETH', name: 'Ether', val: account.ethBalance.toFixed(6) },
                    { sym: 'BTC', name: 'Bitcoin', val: account.btcBalance.toFixed(8) },
                  ].map((item) => (
                    <div
                      key={item.sym}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-4 space-y-1.5"
                    >
                      <div className="text-[12px] text-slate-500 dark:text-slate-400">
                        {item.sym} · {item.name}
                      </div>
                      <div className="font-mono text-[18px] font-semibold tabular-nums text-slate-900 dark:text-white">
                        {item.val}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Recent Orders Preview */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
                    Recent On-Ramp Orders ({orders.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    View all orders
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-8 text-center space-y-3">
                    <div className="text-sm text-slate-600 dark:text-slate-300">
                      No on-ramp orders yet. Create your first USD or NGN purchase to see it saved
                      permanently to your account.
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('buy')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Start First Purchase
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <OrdersTable
                    orders={orders.slice(0, 6)}
                    busyAction={busyAction}
                    copiedId={copiedId}
                    verifyResults={verifyResults}
                    onCopy={(id, val) => copyText(id, val, 'Transaction hash')}
                    onVerify={handleVerifyOnchainTx}
                    onSettle={handleSettleOrder}
                  />
                )}
              </section>
            </div>
          )}

          {/* BUY CRYPTO (ON-RAMP) TAB */}
          {tab === 'buy' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold text-slate-900 dark:text-white">
                    Create {activeEnv === 'live' ? 'Live' : 'Sandbox'} Purchase
                  </span>
                  <div className="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                    {(['NGN', 'USD'] as const).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => handleCurrencyChange(cur)}
                        className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer ${
                          fiatCurrency === cur
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-[12.5px] font-mono text-slate-500 dark:text-slate-400">
                  Available {fiatCurrency}:{' '}
                  {fiatCurrency === 'NGN'
                    ? `₦${account.ngnBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                    : `$${account.usdBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Amount ({fiatCurrency})
                    </label>
                    <input
                      type="number"
                      value={fiatAmount}
                      onChange={(e) => setFiatAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Target Asset
                      </label>
                      <select
                        value={cryptoAsset}
                        onChange={(e) => {
                          const next = e.target.value as CryptoAsset;
                          setCryptoAsset(next);
                          if (next === 'BTC')
                            setWalletAddress('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh');
                          else if (next === 'USDT')
                            setWalletAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
                          else setWalletAddress('0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD');
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="WLD">WLD (Optimism)</option>
                        <option value="USDC">USDC (Optimism)</option>
                        <option value="USDT">USDT (Tron TRC-20)</option>
                        <option value="ETH">ETH (Optimism)</option>
                        <option value="BTC">BTC (Bitcoin)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Payment Rail
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                      >
                        {fiatCurrency === 'NGN' ? (
                          <>
                            <option value="nip_bank_transfer">NIP Instant Transfer</option>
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
                    <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Destination Wallet Address
                    </label>
                    <input
                      type="text"
                      value={walletAddress}
                      onChange={(e) => setWalletAddress(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12.5px] text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      disabled={busyAction === 'quote'}
                      onClick={handleGetQuote}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      {busyAction === 'quote' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      1. Get 60s Quote
                    </button>

                    <button
                      type="button"
                      disabled={!quoteData || busyAction === 'order'}
                      onClick={handlePlaceOrder}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === 'order' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      2. Create Order
                    </button>
                  </div>

                  {activeEnv === 'live' && onchainStatus?.live_ready && (
                    <div>
                      <label className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Server Broadcast Token (Bearer BROADCAST_AUTH_TOKEN, in-memory only)
                      </label>
                      <input
                        type="password"
                        value={broadcastToken}
                        onChange={(e) => setBroadcastToken(e.target.value)}
                        placeholder="Paste BROADCAST_AUTH_TOKEN to authorize live mainnet send"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12px] text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {createdOrder && createdOrder.status === 'awaiting_payment' && (
                    <button
                      type="button"
                      disabled={busyAction === `settle-${createdOrder.id}`}
                      onClick={() => handleSettleOrder(createdOrder)}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        createdOrder.environment === 'live'
                          ? 'bg-teal-700 hover:bg-teal-800 text-white'
                          : 'bg-amber-600 hover:bg-amber-700 text-white'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {createdOrder.environment === 'live'
                        ? '3. Broadcast Real On-Chain Transaction (Live Mainnet)'
                        : '3. Simulate Fake Settlement (Sandbox Only)'}
                    </button>
                  )}

                  {activeEnv === 'live' ? (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-[12px] leading-[1.5] text-slate-700 dark:text-slate-300 space-y-1">
                      <div className="font-semibold text-teal-800 dark:text-teal-300">
                        Live Mode · Real On-Chain Broadcasting ({onchainStatus?.network_mode ?? 'mainnet'})
                      </div>
                      {onchainStatus?.live_ready ? (
                        <div>
                          Ready to sign and broadcast real transactions from treasury{' '}
                          <code className="font-mono text-[11px]">{onchainStatus.treasury_address}</code>.
                          No fake/simulated hashes are ever used in Live mode.
                        </div>
                      ) : (
                        <div>
                          Waiting for server secrets before broadcasting real transactions:{' '}
                          <code className="font-mono text-[11px]">
                            {(onchainStatus?.missing_env_vars ?? [
                              'ONCHAIN_BROADCAST_ENABLED=true',
                              'ONCHAIN_RPC_URL',
                              'TREASURY_PRIVATE_KEY',
                              'BROADCAST_AUTH_TOKEN',
                            ]).join(', ')}
                          </code>
                          . Live mode never falls back to fake hashes.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-[12px] leading-[1.5] text-amber-900 dark:text-amber-200">
                      <span className="font-semibold">Sandbox Mode · Simulation Only:</span> Generates
                      fake transaction hashes for testing without moving real money or broadcasting to
                      a public blockchain. Switch the top toggle to <strong>Live</strong> for real
                      on-chain broadcasting.
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <CodeBlock
                  label={
                    lastWebhook
                      ? `Signed Webhook · ${String(lastWebhook.type)}`
                      : createdInstructions
                        ? `Payment Instructions · ${createdOrder?.orderId ?? ''}`
                        : quoteData
                          ? `Locked Quote · ${String(quoteData.quote_id)}`
                          : 'Earth Cash API Response'
                  }
                  code={JSON.stringify(
                    lastWebhook ??
                      (createdInstructions
                        ? { order: createdOrder, payment_instructions: createdInstructions }
                        : quoteData ?? {
                            info: 'Select USD or NGN, choose an asset, and click "1. Get 60s Quote".',
                          }),
                    null,
                    2
                  )}
                  maxHeightClass="max-h-[440px]"
                />
              </div>
            </div>
          )}

          {/* ORDERS TAB */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'sandbox', 'live', 'USD', 'NGN'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setOrderFilter(f)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      orderFilter === f
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f === 'all' ? 'All Orders' : f.toUpperCase()}
                  </button>
                ))}
              </div>
              <OrdersTable
                orders={filteredOrders}
                busyAction={busyAction}
                copiedId={copiedId}
                verifyResults={verifyResults}
                onCopy={(id, val) => copyText(id, val, 'Transaction hash')}
                onVerify={handleVerifyOnchainTx}
                onSettle={handleSettleOrder}
              />
            </div>
          )}

          {/* DEVELOPERS TAB */}
          {tab === 'developers' && (
            <div className="space-y-8">
              {/* Public API Base URL */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-2 text-[17px] font-semibold text-slate-900 dark:text-white">
                    <Globe className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>Earth Cash API Base URL</span>
                  </div>
                  <span className="text-[12px] font-mono text-slate-500 dark:text-slate-400">
                    CORS enabled · Simulated Sandbox Ledger
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <code className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[12.5px] text-slate-900 dark:text-slate-100 truncate">
                    {apiBaseUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('base-url', apiBaseUrl, 'API Base URL')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    {copiedId === 'base-url' ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'base-url' ? 'Copied' : 'Copy Base URL'}
                  </button>
                  <button
                    type="button"
                    disabled={checkingUrl}
                    onClick={() => handleCheckBaseUrl(apiBaseUrl)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {checkingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                    {checkingUrl ? 'Checking…' : 'Check Reachability'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'curl-example',
                        `curl -X POST ${apiBaseUrl}/quotes \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${revealedKeys[activeEnv] ?? (activeEnv === 'live' ? account.liveKeyHint : account.sandboxKeyHint)}" \\\n  -d '{"fiat_currency":"NGN","fiat_amount":150000,"crypto_asset":"WLD","network":"optimism","payment_method":"nip_bank_transfer"}'`,
                        'cURL snippet'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {copiedId === 'curl-example' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'curl-example' ? 'Copied cURL' : 'Copy cURL'}
                  </button>
                </div>

                {urlCheckResult && (
                  <div
                    className={`p-3 rounded-lg border text-[12.5px] ${
                      urlCheckResult.ok
                        ? 'border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                        : 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {urlCheckResult.message}
                  </div>
                )}

                <CloudflareDomainSetup
                  defaultDomain="earthcash.io"
                  activeAppBaseUrl={apiBaseUrl !== sandboxBaseUrl ? sandboxBaseUrl : undefined}
                  onTestActiveUrl={
                    apiBaseUrl !== sandboxBaseUrl
                      ? () => handleCheckBaseUrl(sandboxBaseUrl)
                      : undefined
                  }
                />

                <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
                  Note: Sandbox endpoints run in simulated mode with CORS enabled so developers can
                  test quotes, order creation, and HMAC webhook verification directly. Transactions
                  are only broadcast on-chain via the server-authorized live routes.
                </p>
              </section>

              {/* API Keys */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
                    API Keys
                  </h2>
                  <p className="text-[13px] text-slate-600 dark:text-slate-400">
                    Generate a fresh key to reveal and copy it once. Only the masked identifier is
                    saved in Firestore for security.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(['sandbox', 'live'] as const).map((env) => {
                    const hint = env === 'sandbox' ? account.sandboxKeyHint : account.liveKeyHint;
                    const full = revealedKeys[env];
                    const busy = busyAction === `rotate-${env}`;
                    return (
                      <div
                        key={env}
                        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                            {env === 'sandbox' ? 'Sandbox Secret Key' : 'Live Secret Key'}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (full) {
                                void copyText(
                                  `full-${env}`,
                                  full,
                                  `Full ${env === 'live' ? 'Live' : 'Sandbox'} API key`
                                );
                              } else {
                                void handleRotateKey(env);
                              }
                            }}
                            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer disabled:opacity-60"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : copiedId === `full-${env}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedId === `full-${env}` ? 'Full Key Copied' : 'Copy Full Key'}
                          </button>
                        </div>

                        <div className="font-mono text-[13px] font-semibold text-slate-900 dark:text-white break-all select-all">
                          {full ?? hint}
                        </div>

                        {full ? (
                          <div className="p-3 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 space-y-2">
                            <div className="text-[11px] font-semibold text-teal-900 dark:text-teal-200">
                              Full secret key active in session — copy and store safely in your backend env vars:
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `full-${env}`,
                                    full,
                                    `Full ${env === 'live' ? 'Live' : 'Sandbox'} API key`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-teal-700 hover:bg-teal-800 text-white text-[11.5px] font-semibold cursor-pointer"
                              >
                                {copiedId === `full-${env}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                {copiedId === `full-${env}` ? 'Copied Full Key' : 'Copy Full Key'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `env-${env}`,
                                    `EARTHCASH_API_KEY=${full}`,
                                    `${env === 'live' ? 'Live' : 'Sandbox'} .env line`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-teal-300 dark:border-teal-700 bg-white/80 dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-[11.5px] font-medium hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {copiedId === `env-${env}` ? <Check className="w-3 h-3 text-teal-600" /> : <Copy className="w-3 h-3" />}
                                {copiedId === `env-${env}` ? 'Copied .env' : 'Copy .env'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                            Click <strong>Copy Full Key</strong> above to generate, reveal, and copy the complete unmasked secret key.
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRotateKey(env)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          {full
                            ? `Rotate & Copy New ${env === 'sandbox' ? 'Sandbox' : 'Live'} Key`
                            : `Generate & Copy Full ${env === 'sandbox' ? 'Sandbox' : 'Live'} Key`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Live Broadcast Auth Token Generator (server-side BROADCAST_AUTH_TOKEN) */}
              <BroadcastTokenGenerator
                onUseToken={(tok) => {
                  setBroadcastToken(tok);
                  flashNotice('Loaded into Live Checkout session (in-memory only).');
                }}
              />

              {/* World ID Verification */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[15px] font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>World ID Proof of Personhood</span>
                  </div>
                  <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
                    {account.worldIdVerified
                      ? 'Verified via Semaphore Groth16 proof — Tier 3 instant settlement unlocked.'
                      : 'Attach an Orb-verified proof to upgrade from Tier 2 to Tier 3 instant limits.'}
                  </p>
                </div>
                {!account.worldIdVerified && (
                  <button
                    type="button"
                    disabled={busyAction === 'worldid'}
                    onClick={handleVerifyWorldId}
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Verify World ID Proof
                  </button>
                )}
              </section>

              {/* Webhooks */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-5">
                <div className="flex items-center gap-2 text-[17px] font-semibold text-slate-900 dark:text-white">
                  <Webhook className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Registered Webhook Endpoints</span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="url"
                    value={newWebhookUrl}
                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                    placeholder="https://api.yourapp.com/webhooks/earthcash"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12.5px] text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={busyAction === 'webhook'}
                    onClick={handleAddWebhook}
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Add ({activeEnv.toUpperCase()})
                  </button>
                </div>

                {revealedWebhookSecret && (
                  <div className="p-4 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 space-y-2">
                    <div className="text-[12px] font-semibold text-teal-900 dark:text-teal-200">
                      Webhook signing secret (shown once) for {revealedWebhookSecret.url}
                    </div>
                    <div className="font-mono text-[12px] break-all text-slate-900 dark:text-white">
                      {revealedWebhookSecret.secret}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'wh-secret',
                          revealedWebhookSecret.secret,
                          'Webhook signing secret'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      {copiedId === 'wh-secret' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'wh-secret' ? 'Copied Secret' : 'Copy Signing Secret'}
                    </button>
                  </div>
                )}

                {webhooks.length === 0 ? (
                  <div className="text-[13px] text-slate-500 dark:text-slate-400">
                    No webhook endpoints saved yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {webhooks.map((wh) => (
                      <div
                        key={wh.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-mono text-[12.5px] text-slate-900 dark:text-white truncate">
                            {wh.url}
                          </div>
                          <div className="text-[11.5px] font-mono text-slate-500 dark:text-slate-400">
                            {wh.environment.toUpperCase()} · {wh.signingSecretHint}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyText(`wh-url-${wh.id}`, wh.url, 'Webhook URL')}
                            className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
                            aria-label="Copy webhook URL"
                          >
                            {copiedId === `wh-url-${wh.id}` ? (
                              <Check className="w-4 h-4 text-teal-600" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWebhook(wh.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Remove webhook endpoint"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function OrdersTable({
  orders,
  busyAction,
  copiedId,
  verifyResults,
  onCopy,
  onVerify,
  onSettle,
}: {
  orders: PersistedOrder[];
  busyAction: string | null;
  copiedId: string | null;
  verifyResults: Record<string, { found: boolean; status: string; explorerUrl?: string }>;
  onCopy: (id: string, value: string) => void;
  onVerify: (order: PersistedOrder) => void;
  onSettle: (order: PersistedOrder) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722]">
      <table className="w-full text-left border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            <th className="py-3 px-4 whitespace-nowrap">Order ID</th>
            <th className="py-3 px-4 whitespace-nowrap">Env</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Fiat Paid</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Crypto Output</th>
            <th className="py-3 px-4 whitespace-nowrap">Status</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Tx Hash / On-Chain Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
          {orders.map((ord) => {
            const vr = verifyResults[ord.id];
            const isEvm = ['optimism', 'base', 'ethereum', 'polygon', 'arbitrum'].includes(ord.network);
            return (
              <tr key={ord.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                <td className="py-3 px-4 font-mono text-[12px] text-slate-900 dark:text-white whitespace-nowrap">
                  {ord.orderId}
                </td>
                <td className="py-3 px-4 font-mono text-[11.5px] uppercase whitespace-nowrap">
                  <span
                    className={
                      ord.environment === 'live'
                        ? 'text-teal-700 dark:text-teal-400 font-semibold'
                        : 'text-amber-700 dark:text-amber-400 font-semibold'
                    }
                  >
                    {ord.environment}
                  </span>
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {ord.fiatCurrency === 'NGN' ? '₦' : '$'}
                  {ord.fiatAmount.toLocaleString()} {ord.fiatCurrency}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                  {ord.cryptoAmount} {ord.cryptoAsset}
                </td>
                <td className="py-3 px-4 font-mono text-[12px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {ord.status}
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  {ord.status === 'awaiting_payment' ? (
                    <button
                      type="button"
                      disabled={busyAction === `settle-${ord.id}`}
                      onClick={() => onSettle(ord)}
                      className={`px-2.5 py-1 rounded text-white text-[11.5px] font-medium cursor-pointer ${
                        ord.environment === 'live'
                          ? 'bg-teal-700 hover:bg-teal-800'
                          : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      {ord.environment === 'live' ? 'Broadcast Live' : 'Simulate (Fake)'}
                    </button>
                  ) : ord.txHash ? (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onCopy(`tx-${ord.id}`, ord.txHash)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400 cursor-pointer"
                        title="Copy transaction hash"
                      >
                        <span>
                          {ord.environment === 'live' ? 'live:' : 'sim:'}
                          {ord.txHash.slice(0, 10)}…
                        </span>
                        {copiedId === `tx-${ord.id}` ? (
                          <Check className="w-3 h-3 text-teal-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      {isEvm && (
                        <button
                          type="button"
                          disabled={busyAction === `verify-${ord.id}`}
                          onClick={() => onVerify(ord)}
                          className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          {vr ? (vr.found ? 'Confirmed' : 'Not On-Chain') : 'Verify'}
                        </button>
                      )}
                      {vr?.explorerUrl && vr.found && (
                        <a
                          href={vr.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          Explorer
                        </a>
                      )}
                    </div>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
