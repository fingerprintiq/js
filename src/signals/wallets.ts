import type { WalletSignal } from "../types";
import { announcedWallets } from "./wallet-connect";

type Injected = Record<string, any>;

/** Wallets that also say `isMetaMask`, so that old sites work with them. */
const METAMASK_LOOKALIKES = ["isBraveWallet", "isRabby", "isOkxWallet", "isOKExWallet", "isCoinbaseWallet", "isRainbow", "isTrust", "isPhantom"];

/** What wallets put on the page. Reading it opens no dialog and calls no wallet method. */
const INJECTED: Array<[name: string, isThere: (page: Injected) => unknown]> = [
  ["MetaMask", ({ ethereum }) => ethereum?.isMetaMask && !METAMASK_LOOKALIKES.some((flag) => ethereum[flag])],
  ["Coinbase Wallet", ({ ethereum, coinbaseWalletExtension }) => ethereum?.isCoinbaseWallet || coinbaseWalletExtension],
  ["Rainbow", ({ ethereum }) => ethereum?.isRainbow],
  ["Brave Wallet", ({ ethereum }) => ethereum?.isBraveWallet],
  ["OKX Wallet", ({ okxwallet }) => okxwallet],
  ["XDEFI", ({ xfi }) => xfi],
  ["Phantom", ({ solana, phantom }) => solana?.isPhantom || phantom?.solana],
  ["Solflare", ({ solana }) => solana?.isSolflare],
  ["Backpack", ({ solana }) => solana?.isBackpack],
  ["Keplr", ({ keplr }) => keplr],
  ["UniSat", ({ unisat }) => unisat],
];
const SOLANA = /phantom|solflare|backpack|solana/i;

export function collectWallets(): WalletSignal {
  // EIP-6963: wallets answer this event before dispatchEvent returns.
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const injected = INJECTED.filter(([, isThere]) => isThere(window)).map(([name]) => name);
  const detected = [...new Set([...announcedWallets(), ...injected])];
  return {
    detected,
    count: detected.length,
    evmProviders: detected.filter((name) => !SOLANA.test(name)),
    solanaProviders: detected.filter((name) => SOLANA.test(name)),
    multipleWallets: detected.length > 1,
  };
}
