import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseEther,
  parseUnits,
  type Address,
  type Chain,
  type Hash,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  arbitrum,
  base,
  baseSepolia,
  mainnet,
  optimism,
  optimismSepolia,
  polygon,
  sepolia,
} from 'viem/chains';

export type EvmNetworkId = 'optimism' | 'base' | 'ethereum' | 'polygon' | 'arbitrum';
export type SupportedBroadcastAsset = 'ETH' | 'USDC' | 'USDT' | 'WLD';

const ERC20_ABI = [
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const;

const MAINNET_CHAINS: Record<EvmNetworkId, Chain> = {
  ethereum: mainnet,
  optimism,
  base,
  polygon,
  arbitrum,
};

const TESTNET_CHAINS: Partial<Record<EvmNetworkId, Chain>> = {
  ethereum: sepolia,
  optimism: optimismSepolia,
  base: baseSepolia,
};

const EXPLORER_TX_BASE: Record<string, string> = {
  ethereum: 'https://etherscan.io/tx/',
  optimism: 'https://optimistic.etherscan.io/tx/',
  base: 'https://basescan.org/tx/',
  polygon: 'https://polygonscan.com/tx/',
  arbitrum: 'https://arbiscan.io/tx/',
  'ethereum-testnet': 'https://sepolia.etherscan.io/tx/',
  'optimism-testnet': 'https://sepolia-optimism.etherscan.io/tx/',
  'base-testnet': 'https://sepolia.basescan.org/tx/',
};

// Canonical mainnet ERC-20 token contract addresses
const CANONICAL_TOKENS: Record<string, Partial<Record<EvmNetworkId, { address: Address; decimals: number }>>> = {
  USDC: {
    ethereum: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 },
    optimism: { address: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', decimals: 6 },
    base: { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6 },
    polygon: { address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6 },
    arbitrum: { address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', decimals: 6 },
  },
  USDT: {
    ethereum: { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6 },
    optimism: { address: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', decimals: 6 },
    base: { address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', decimals: 6 },
    polygon: { address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', decimals: 6 },
    arbitrum: { address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', decimals: 6 },
  },
  WLD: {
    ethereum: { address: '0x163f8c2467924be0ae7b5347228cabf260318753', decimals: 18 },
    optimism: { address: '0xdc6ff44d5d932cbd77b52e5612ba0529dc6226f1', decimals: 18 },
  },
};

export function isEvmNetwork(network: string): network is EvmNetworkId {
  return network in MAINNET_CHAINS;
}

export function getNetworkMode(): 'mainnet' | 'testnet' {
  return process.env.ONCHAIN_NETWORK_MODE === 'mainnet' ? 'mainnet' : 'testnet';
}

export function getExplorerUrl(network: EvmNetworkId, txHash: string, mode: 'mainnet' | 'testnet'): string {
  const key = mode === 'testnet' && EXPLORER_TX_BASE[`${network}-testnet`] ? `${network}-testnet` : network;
  return `${EXPLORER_TX_BASE[key] ?? 'https://etherscan.io/tx/'}${txHash}`;
}

function resolveRpcUrl(network: EvmNetworkId): string | undefined {
  const chainVar = `${network.toUpperCase()}_RPC_URL`;
  const perChain = process.env[chainVar]?.trim();
  if (perChain) return perChain;
  return process.env.ONCHAIN_RPC_URL?.trim() || undefined;
}

export function getMissingBroadcastEnvVars(): string[] {
  const hasAnyRpc =
    Boolean(process.env.ONCHAIN_RPC_URL?.trim()) ||
    (Object.keys(MAINNET_CHAINS) as EvmNetworkId[]).some((n) => Boolean(process.env[`${n.toUpperCase()}_RPC_URL`]?.trim()));
  const missing: string[] = [];
  if (process.env.ONCHAIN_BROADCAST_ENABLED !== 'true') missing.push('ONCHAIN_BROADCAST_ENABLED=true');
  if (!hasAnyRpc) missing.push('ONCHAIN_RPC_URL (or per-chain OPTIMISM_RPC_URL / BASE_RPC_URL)');
  if (!process.env.TREASURY_PRIVATE_KEY) missing.push('TREASURY_PRIVATE_KEY');
  if (!process.env.BROADCAST_AUTH_TOKEN) missing.push('BROADCAST_AUTH_TOKEN');
  return missing;
}

function getTreasuryAccount() {
  const key = process.env.TREASURY_PRIVATE_KEY?.trim() ?? '';
  if (!/^0x[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error('TREASURY_PRIVATE_KEY must be a 0x-prefixed 64-character hex string.');
  }
  return privateKeyToAccount(key as `0x${string}`);
}

function resolveChain(network: EvmNetworkId, mode: 'mainnet' | 'testnet'): Chain {
  if (mode === 'testnet') {
    const testChain = TESTNET_CHAINS[network];
    if (!testChain) {
      throw new Error(`Testnet mode does not have a built-in chain config for '${network}'. Use optimism, base, or ethereum.`);
    }
    return testChain;
  }
  return MAINNET_CHAINS[network];
}

function resolveTokenConfig(asset: SupportedBroadcastAsset, network: EvmNetworkId) {
  if (asset === 'ETH') return null;
  const overrideVar = `ERC20_${asset}_CONTRACT`;
  const overrideAddr = process.env[overrideVar]?.trim();
  const canonical = CANONICAL_TOKENS[asset]?.[network];
  if (overrideAddr && isAddress(overrideAddr)) {
    return { address: overrideAddr as Address, decimals: canonical?.decimals ?? (asset === 'WLD' ? 18 : 6) };
  }
  if (!canonical) {
    throw new Error(`No default ${asset} contract address configured for '${network}'. Set ${overrideVar} in server secrets.`);
  }
  return canonical;
}

export async function getOnchainStatus() {
  const missing = getMissingBroadcastEnvVars();
  const mode = getNetworkMode();
  const liveReady = missing.length === 0;
  let treasuryAddress: string | null = null;
  let latestBlock: string | null = null;
  let rpcConnected = false;

  if (process.env.TREASURY_PRIVATE_KEY && /^0x[a-fA-F0-9]{64}$/.test(process.env.TREASURY_PRIVATE_KEY.trim())) {
    try {
      treasuryAddress = getTreasuryAccount().address;
    } catch {
      treasuryAddress = null;
    }
  }

  const configuredChainRpcs = (Object.keys(MAINNET_CHAINS) as EvmNetworkId[]).filter((n) =>
    Boolean(resolveRpcUrl(n))
  );
  const probeRpc =
    process.env.ONCHAIN_RPC_URL?.trim() ||
    (configuredChainRpcs[0] ? resolveRpcUrl(configuredChainRpcs[0]) : undefined);

  if (probeRpc) {
    try {
      const publicClient = createPublicClient({ transport: http(probeRpc) });
      const block = await publicClient.getBlockNumber();
      latestBlock = block.toString();
      rpcConnected = true;
    } catch {
      rpcConnected = false;
    }
  }

  return {
    live_ready: liveReady,
    blockchain_mode: liveReady ? `live_evm_${mode}` : 'simulated_sandbox',
    network_mode: mode,
    supported_evm_networks: Object.keys(MAINNET_CHAINS),
    configured_chain_rpcs: configuredChainRpcs,
    non_evm_note: 'BTC and TRON mainnet broadcasting require dedicated Bitcoin/TRON signing nodes.',
    treasury_address: treasuryAddress,
    rpc_connected: rpcConnected,
    latest_block: latestBlock,
    missing_env_vars: missing,
    required_for_real_fiat_payments: [
      'Licensed NGN payment gateway (e.g., Paystack, Flutterwave, Monnify) with webhook verification',
      'Licensed USD payment gateway (e.g., Stripe, Plaid/ACH, Cross River) with webhook verification',
      'Funded treasury wallet + ONCHAIN_RPC_URL + TREASURY_PRIVATE_KEY + BROADCAST_AUTH_TOKEN',
      'KYC/AML compliance & server-authenticated order settlement',
    ],
  };
}

export async function broadcastEvmTransfer(params: {
  network: EvmNetworkId;
  asset: SupportedBroadcastAsset;
  recipientAddress: string;
  amount: string;
}) {
  const missing = getMissingBroadcastEnvVars();
  if (missing.length > 0) {
    const err = new Error(`Live on-chain broadcasting is disabled. Missing server secrets: ${missing.join(', ')}`);
    (err as Error & { code?: string; status?: number }).code = 'onchain_broadcast_not_configured';
    (err as Error & { code?: string; status?: number }).status = 503;
    throw err;
  }
  if (!isAddress(params.recipientAddress)) {
    const err = new Error('recipient_address must be a valid EVM address (0x...).');
    (err as Error & { code?: string; status?: number }).code = 'invalid_wallet_address';
    (err as Error & { code?: string; status?: number }).status = 422;
    throw err;
  }

  const mode = getNetworkMode();
  const chain = resolveChain(params.network, mode);
  const account = getTreasuryAccount();
  const rpcUrl = resolveRpcUrl(params.network);
  if (!rpcUrl) {
    const err = new Error(`No RPC URL configured for '${params.network}'. Set ${params.network.toUpperCase()}_RPC_URL or ONCHAIN_RPC_URL.`);
    (err as Error & { code?: string; status?: number }).code = 'onchain_broadcast_not_configured';
    (err as Error & { code?: string; status?: number }).status = 503;
    throw err;
  }
  const transport = http(rpcUrl);

  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });

  let txHash: Hash;
  const recipient = params.recipientAddress as Address;

  if (params.asset === 'ETH') {
    txHash = await walletClient.sendTransaction({
      account,
      chain,
      to: recipient,
      value: parseEther(params.amount),
    });
  } else {
    const token = resolveTokenConfig(params.asset, params.network);
    if (!token) {
      throw new Error(`Unsupported token configuration for ${params.asset} on ${params.network}.`);
    }
    let decimals = token.decimals;
    try {
      decimals = await publicClient.readContract({
        address: token.address,
        abi: ERC20_ABI,
        functionName: 'decimals',
      });
    } catch {
      // Use canonical fallback decimals
    }
    txHash = await walletClient.writeContract({
      account,
      chain,
      address: token.address,
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [recipient, parseUnits(params.amount, decimals)],
    });
  }

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    timeout: 60_000,
  });

  return {
    tx_hash: txHash,
    status: receipt.status === 'success' ? 'confirmed' : 'reverted',
    block_number: receipt.blockNumber.toString(),
    gas_used: receipt.gasUsed.toString(),
    confirmations: 1,
    network: params.network,
    chain_id: chain.id,
    asset: params.asset,
    amount: params.amount,
    recipient_address: recipient,
    from_treasury_address: account.address,
    explorer_url: getExplorerUrl(params.network, txHash, mode),
    blockchain_mode: `live_evm_${mode}`,
    is_onchain_broadcast: true,
  };
}

export async function verifyPublicTx(params: {
  network: EvmNetworkId;
  txHash: string;
  mode?: 'mainnet' | 'testnet';
}) {
  const mode = params.mode ?? 'mainnet';
  if (!/^0x[a-fA-F0-9]{64}$/.test(params.txHash)) {
    const err = new Error('tx_hash must be a 0x-prefixed 64-character hex string.');
    (err as Error & { code?: string; status?: number }).code = 'invalid_tx_hash';
    (err as Error & { code?: string; status?: number }).status = 422;
    throw err;
  }
  const chain = resolveChain(params.network, mode);
  const rpcUrl = mode === getNetworkMode() ? resolveRpcUrl(params.network) : undefined;
  const publicClient = createPublicClient({
    chain,
    transport: http(rpcUrl),
  });

  const explorerUrl = getExplorerUrl(params.network, params.txHash, mode);
  try {
    const [tx, receipt, currentBlock] = await Promise.all([
      publicClient.getTransaction({ hash: params.txHash as Hash }),
      publicClient.getTransactionReceipt({ hash: params.txHash as Hash }).catch(() => null),
      publicClient.getBlockNumber(),
    ]);
    const confirmations = receipt ? Number(currentBlock - receipt.blockNumber + 1n) : 0;
    return {
      found_on_chain: true,
      network: params.network,
      chain_id: chain.id,
      network_mode: mode,
      tx_hash: params.txHash,
      status: receipt ? (receipt.status === 'success' ? 'confirmed' : 'reverted') : 'pending',
      block_number: receipt ? receipt.blockNumber.toString() : null,
      confirmations: Math.max(0, confirmations),
      from: tx.from,
      to: tx.to,
      gas_used: receipt ? receipt.gasUsed.toString() : null,
      explorer_url: explorerUrl,
    };
  } catch (err) {
    const e = err as { name?: string; shortMessage?: string; message?: string; cause?: { name?: string } };
    const isNotFound =
      e?.name === 'TransactionReceiptNotFoundError' ||
      e?.name === 'TransactionNotFoundError' ||
      e?.cause?.name === 'TransactionReceiptNotFoundError' ||
      e?.cause?.name === 'TransactionNotFoundError';

    if (isNotFound) {
      return {
        found_on_chain: false,
        network: params.network,
        chain_id: chain.id,
        network_mode: mode,
        tx_hash: params.txHash,
        status: 'not_found',
        block_number: null,
        confirmations: 0,
        from: null,
        to: null,
        gas_used: null,
        explorer_url: explorerUrl,
        note: 'Transaction hash was not found on the public blockchain. Simulated sandbox hashes are not broadcast on-chain.',
      };
    }

    const rpcErr = new Error(e?.shortMessage || e?.message || 'Failed to query public RPC node.');
    (rpcErr as Error & { code?: string; status?: number }).code = 'rpc_lookup_failed';
    (rpcErr as Error & { code?: string; status?: number }).status = 502;
    throw rpcErr;
  }
}
