import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

export type EnvironmentMode = 'sandbox' | 'live';
export type FiatCurrency = 'USD' | 'NGN';
export type CryptoAsset = 'USDC' | 'USDT' | 'ETH' | 'BTC' | 'WLD';
export type OrderStatus =
  | 'awaiting_payment'
  | 'processing'
  | 'settled'
  | 'underpaid'
  | 'failed'
  | 'cancelled';

export interface AccountProfile {
  ownerId: string;
  email: string;
  displayName: string;
  activeEnvironment: EnvironmentMode;
  usdBalance: number;
  ngnBalance: number;
  usdcBalance: number;
  usdtBalance: number;
  wldBalance: number;
  ethBalance: number;
  btcBalance: number;
  sandboxKeyHint: string;
  liveKeyHint: string;
  kycTier: 'tier_1' | 'tier_2' | 'tier_3';
  worldIdVerified: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PersistedOrder {
  id: string;
  ownerId: string;
  orderId: string;
  environment: EnvironmentMode;
  fiatCurrency: FiatCurrency;
  fiatAmount: number;
  cryptoAsset: CryptoAsset;
  cryptoAmount: number;
  network: string;
  paymentMethod: string;
  walletAddress: string;
  status: OrderStatus;
  txHash: string;
  worldIdVerified: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PersistedWebhook {
  id: string;
  ownerId: string;
  url: string;
  environment: EnvironmentMode;
  signingSecretHint: string;
  enabled: boolean;
  createdAt?: Timestamp;
}

function randomHex(len: number): string {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, len);
}

function maskKeyHint(prefix: 'sk_test_' | 'sk_live_'): string {
  return `${prefix}${randomHex(4)}••••${randomHex(4)}`;
}

export async function ensureAccount(user: User): Promise<AccountProfile> {
  const ref = doc(db, 'accounts', user.uid);
  const path = `accounts/${user.uid}`;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AccountProfile;
    }

    const initialAccount: Record<string, unknown> = {
      ownerId: user.uid,
      email: (user.email ?? 'developer@earthcash.io').slice(0, 160),
      displayName: (user.displayName ?? user.email?.split('@')[0] ?? 'Developer').slice(0, 120),
      activeEnvironment: 'sandbox',
      usdBalance: 12500.0,
      ngnBalance: 18500000.0,
      usdcBalance: 4250.0,
      usdtBalance: 1800.0,
      wldBalance: 640.5,
      ethBalance: 1.45,
      btcBalance: 0.085,
      sandboxKeyHint: maskKeyHint('sk_test_'),
      liveKeyHint: maskKeyHint('sk_live_'),
      kycTier: 'tier_2',
      worldIdVerified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, initialAccount);
    const createdSnap = await getDoc(ref);
    return createdSnap.data() as AccountProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Switches between Sandbox and Live mode.
 * IMPORTANT: Only updates activeEnvironment and updatedAt so unified fiat & crypto
 * balances NEVER change when toggling environments.
 */
export async function switchEnvironment(
  uid: string,
  env: EnvironmentMode
): Promise<void> {
  const path = `accounts/${uid}`;
  try {
    await updateDoc(doc(db, 'accounts', uid), {
      activeEnvironment: env,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rotateApiKeyWithReveal(
  uid: string,
  env: EnvironmentMode
): Promise<{ fullKey: string; keyHint: string }> {
  const path = `accounts/${uid}`;
  const prefix = env === 'sandbox' ? 'sk_test_' : 'sk_live_';
  const body = randomHex(32);
  const fullKey = `${prefix}${body}`;
  const keyHint = `${prefix}${body.slice(0, 4)}••••${body.slice(-4)}`;
  try {
    await updateDoc(
      doc(db, 'accounts', uid),
      env === 'sandbox'
        ? { sandboxKeyHint: keyHint, updatedAt: serverTimestamp() }
        : { liveKeyHint: keyHint, updatedAt: serverTimestamp() }
    );
    return { fullKey, keyHint };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rotateMaskedApiKey(
  uid: string,
  env: EnvironmentMode
): Promise<string> {
  const { keyHint } = await rotateApiKeyWithReveal(uid, env);
  return keyHint;
}

export async function markWorldIdVerified(uid: string): Promise<void> {
  const path = `accounts/${uid}`;
  try {
    await updateDoc(doc(db, 'accounts', uid), {
      worldIdVerified: true,
      kycTier: 'tier_3',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadOrders(uid: string): Promise<PersistedOrder[]> {
  const path = `accounts/${uid}/orders`;
  try {
    const q = query(
      collection(db, 'accounts', uid, 'orders'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PersistedOrder, 'id'>),
      }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOrder(
  uid: string,
  input: {
    orderId: string;
    environment: EnvironmentMode;
    fiatCurrency: FiatCurrency;
    fiatAmount: number;
    cryptoAsset: CryptoAsset;
    cryptoAmount: number;
    network: string;
    paymentMethod: string;
    walletAddress: string;
    status: OrderStatus;
    txHash?: string;
    worldIdVerified: boolean;
  }
): Promise<void> {
  const safeId = input.orderId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80);
  const path = `accounts/${uid}/orders/${safeId}`;
  try {
    await setDoc(doc(db, 'accounts', uid, 'orders', safeId), {
      ownerId: uid,
      orderId: safeId,
      environment: input.environment,
      fiatCurrency: input.fiatCurrency,
      fiatAmount: Number(input.fiatAmount),
      cryptoAsset: input.cryptoAsset,
      cryptoAmount: Number(input.cryptoAmount),
      network: input.network.slice(0, 32),
      paymentMethod: input.paymentMethod.slice(0, 40),
      walletAddress: input.walletAddress.slice(0, 120),
      status: input.status,
      txHash: (input.txHash ?? '').slice(0, 120),
      worldIdVerified: input.worldIdVerified,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function settleOrderAndCreditBalance(
  uid: string,
  account: AccountProfile,
  order: PersistedOrder,
  txHash: string
): Promise<AccountProfile> {
  const orderPath = `accounts/${uid}/orders/${order.id}`;
  const accountPath = `accounts/${uid}`;

  try {
    await updateDoc(doc(db, 'accounts', uid, 'orders', order.id), {
      status: 'settled',
      txHash: txHash.slice(0, 120),
      updatedAt: serverTimestamp(),
    });

    const nextUsd =
      order.fiatCurrency === 'USD'
        ? Math.max(0, Number((account.usdBalance - order.fiatAmount).toFixed(2)))
        : account.usdBalance;
    const nextNgn =
      order.fiatCurrency === 'NGN'
        ? Math.max(0, Number((account.ngnBalance - order.fiatAmount).toFixed(2)))
        : account.ngnBalance;

    const updatedBalances = {
      usdBalance: nextUsd,
      ngnBalance: nextNgn,
      usdcBalance:
        order.cryptoAsset === 'USDC'
          ? Number((account.usdcBalance + order.cryptoAmount).toFixed(2))
          : account.usdcBalance,
      usdtBalance:
        order.cryptoAsset === 'USDT'
          ? Number((account.usdtBalance + order.cryptoAmount).toFixed(2))
          : account.usdtBalance,
      wldBalance:
        order.cryptoAsset === 'WLD'
          ? Number((account.wldBalance + order.cryptoAmount).toFixed(4))
          : account.wldBalance,
      ethBalance:
        order.cryptoAsset === 'ETH'
          ? Number((account.ethBalance + order.cryptoAmount).toFixed(6))
          : account.ethBalance,
      btcBalance:
        order.cryptoAsset === 'BTC'
          ? Number((account.btcBalance + order.cryptoAmount).toFixed(8))
          : account.btcBalance,
      updatedAt: serverTimestamp(),
    };

    await updateDoc(doc(db, 'accounts', uid), updatedBalances);
    return {
      ...account,
      ...updatedBalances,
      updatedAt: account.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${orderPath} | ${accountPath}`);
  }
}

export async function topUpUnifiedFiat(
  uid: string,
  account: AccountProfile,
  currency: FiatCurrency,
  amount: number
): Promise<AccountProfile> {
  const path = `accounts/${uid}`;
  const updated = {
    usdBalance:
      currency === 'USD' ? Number((account.usdBalance + amount).toFixed(2)) : account.usdBalance,
    ngnBalance:
      currency === 'NGN' ? Number((account.ngnBalance + amount).toFixed(2)) : account.ngnBalance,
    usdcBalance: account.usdcBalance,
    usdtBalance: account.usdtBalance,
    wldBalance: account.wldBalance,
    ethBalance: account.ethBalance,
    btcBalance: account.btcBalance,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'accounts', uid), updated);
    return {
      ...account,
      usdBalance: updated.usdBalance,
      ngnBalance: updated.ngnBalance,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadWebhooks(uid: string): Promise<PersistedWebhook[]> {
  const path = `accounts/${uid}/webhooks`;
  try {
    const q = query(
      collection(db, 'accounts', uid, 'webhooks'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PersistedWebhook, 'id'>),
      }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addWebhookEndpoint(
  uid: string,
  url: string,
  env: EnvironmentMode
): Promise<PersistedWebhook & { fullSigningSecret: string }> {
  const id = `we_${randomHex(12)}`;
  const path = `accounts/${uid}/webhooks/${id}`;
  const secretBody = randomHex(32);
  const fullSigningSecret = `whsec_${secretBody}`;
  const secretHint = `whsec_${secretBody.slice(0, 4)}••••${secretBody.slice(-4)}`;
  try {
    await setDoc(doc(db, 'accounts', uid, 'webhooks', id), {
      ownerId: uid,
      url: url.trim().slice(0, 300),
      environment: env,
      signingSecretHint: secretHint,
      enabled: true,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      url: url.trim().slice(0, 300),
      environment: env,
      signingSecretHint: secretHint,
      enabled: true,
      fullSigningSecret,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeWebhookEndpoint(uid: string, id: string): Promise<void> {
  const path = `accounts/${uid}/webhooks/${id}`;
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'webhooks', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
