import type { WalletConnection } from "../types";

type AddressListener = (address: string, connection: WalletConnection) => void;

interface EvmProvider {
  selectedAddress?: string | null;
  on?: (event: "accountsChanged", handler: (accounts: unknown[]) => void) => void;
}

interface SolanaProvider {
  isConnected?: boolean;
  publicKey?: { toBase58?: () => string };
  on?: (event: "connect", handler: () => void) => void;
}

const connections = new Map<string, WalletConnection>();
const addressListeners = new Set<AddressListener>();
/** Names of the wallets that announced themselves (EIP-6963). */
const announced = new Set<string>();
/** Wallets announce themselves again on every request, so remember who we already listen to. */
const followed = new WeakSet<object>();
let listening = false;

export function onWalletAddress(listener: AddressListener): () => void {
  addressListeners.add(listener);
  return () => addressListeners.delete(listener);
}

/** EVM addresses mean the same in any case. Solana addresses do not. */
const normalizeAddress = (address: string) => (address.startsWith("0x") ? address.toLowerCase() : address);

function addConnection(rawAddress: string, chain: "evm" | "solana", provider: string, method: WalletConnection["method"]) {
  const address = normalizeAddress(rawAddress);
  if (connections.has(address)) return;
  const connection: WalletConnection = { address, chain, provider, method };
  connections.set(address, connection);
  for (const listener of addressListeners) {
    try {
      listener(address, connection);
    } catch { /* one bad subscriber must not break detection */ }
  }
}

/** Note the address of a wallet that is already connected. Reads a property, so no dialog opens. */
function readSolanaAddress(provider: SolanaProvider | undefined, name: string, method: WalletConnection["method"]) {
  try {
    const address = provider?.publicKey?.toBase58?.();
    if (address) addConnection(address, "solana", name, method);
  } catch { /* locked wallet */ }
}

function follow(provider: EvmProvider | undefined, name: string) {
  if (!provider?.on || followed.has(provider)) return;
  followed.add(provider);
  provider.on("accountsChanged", (accounts) => {
    for (const address of accounts) {
      if (typeof address === "string" && address.startsWith("0x")) addConnection(address, "evm", name, "listener");
    }
  });
}

/**
 * Notice wallets and addresses without asking for anything: we read properties
 * and listen to events, and never call a wallet method that could open a dialog.
 */
export function initWalletListener() {
  if (typeof window === "undefined" || listening) return;
  listening = true;
  const { ethereum, solana, phantom } = globalThis as {
    ethereum?: EvmProvider;
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
  };

  if (solana?.isConnected) readSolanaAddress(solana, "solana", "pre-connected");
  if (phantom?.solana?.isConnected) readSolanaAddress(phantom.solana, "Phantom", "pre-connected");
  if (typeof ethereum?.selectedAddress === "string" && ethereum.selectedAddress.startsWith("0x")) {
    addConnection(ethereum.selectedAddress, "evm", "ethereum", "pre-connected");
  }

  follow(ethereum, "ethereum");
  solana?.on?.("connect", () => readSolanaAddress(solana, "solana", "listener"));
  window.addEventListener("eip6963:announceProvider", (event) => {
    const { info, provider } = (event as CustomEvent<{ info?: { name?: string }; provider?: EvmProvider }>).detail ?? {};
    if (info?.name) announced.add(info.name);
    follow(provider, info?.name ?? "unknown");
  });
}

export function announcedWallets(): string[] {
  return [...announced];
}

export function getDiscoveredAddresses(): string[] {
  return [...connections.keys()];
}

/**
 * Explicitly request a wallet connection. This is the ONLY function
 * that calls RPC methods (eth_requestAccounts, solana.connect, etc.)
 * and should only be called in response to a user action.
 */
export async function requestWalletConnection(wallet?: string): Promise<string | null> {
  const g = globalThis as Record<string, unknown>;
  const target = wallet?.toLowerCase();

  // Solana wallets
  if (target === "phantom") {
    const phantom = g["phantom"] as { solana?: { connect: () => Promise<{ publicKey: { toBase58: () => string } }> } } | undefined;
    if (!phantom?.solana?.connect) return null;
    try {
      const resp = await phantom.solana.connect();
      const addr = resp.publicKey.toBase58();
      if (addr) { addConnection(addr, "solana", "Phantom", "manual"); return normalizeAddress(addr); }
    } catch { /* user rejected */ }
    return null;
  }

  if (target === "solflare") {
    const solflare = g["solflare"] as { connect: () => Promise<void>; publicKey?: { toBase58: () => string } } | undefined;
    if (!solflare?.connect) return null;
    try {
      await solflare.connect();
      const addr = solflare.publicKey?.toBase58();
      if (addr) { addConnection(addr, "solana", "Solflare", "manual"); return normalizeAddress(addr); }
    } catch { /* user rejected */ }
    return null;
  }

  // Aptos wallets
  if (target === "martian") {
    const martian = g["martian"] as { connect: () => Promise<{ address: string }> } | undefined;
    if (!martian?.connect) return null;
    try {
      const resp = await martian.connect();
      if (resp.address) { addConnection(resp.address, "solana", "Martian", "manual"); return normalizeAddress(resp.address); }
    } catch { /* user rejected */ }
    return null;
  }

  if (target === "petra") {
    const petra = g["petra"] as { connect: () => Promise<{ address: string }> } | undefined;
    if (!petra?.connect) return null;
    try {
      const resp = await petra.connect();
      if (resp.address) { addConnection(resp.address, "solana", "Petra", "manual"); return normalizeAddress(resp.address); }
    } catch { /* user rejected */ }
    return null;
  }

  // EVM wallets (default)
  const ethereum = g["ethereum"] as { request?: (args: { method: string }) => Promise<string[]> } | undefined;
  if (!ethereum?.request) return null;
  try {
    const accounts = await ethereum.request({ method: "eth_requestAccounts" });
    if (Array.isArray(accounts) && accounts[0]) {
      addConnection(accounts[0], "evm", "ethereum", "manual");
      return normalizeAddress(accounts[0]);
    }
  } catch { /* user rejected */ }
  return null;
}
