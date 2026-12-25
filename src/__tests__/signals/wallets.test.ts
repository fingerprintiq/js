import { afterEach, describe, expect, it, vi } from "vitest";
import { getDiscoveredAddresses, initWalletListener, onWalletAddress } from "../../signals/wallet-connect";
import { collectWallets } from "../../signals/wallets";

afterEach(() => vi.unstubAllGlobals());

const wallet = () => ({ on: vi.fn() });
function announce(name: string, provider: object) {
  const answer = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { name }, provider } }));
  window.addEventListener("eip6963:requestProvider", answer);
  return () => window.removeEventListener("eip6963:requestProvider", answer);
}

describe("wallets", () => {
  it("finds none in a plain browser", () => {
    expect(collectWallets()).toMatchObject({ detected: [], count: 0, evmProviders: [], solanaProviders: [], multipleWallets: false });
  });

  it("counts a wallet that imitates MetaMask once, under its own name", () => {
    vi.stubGlobal("ethereum", { isMetaMask: true, isBraveWallet: true });
    expect(collectWallets().detected).toEqual(["Brave Wallet"]);
    vi.stubGlobal("ethereum", { isMetaMask: true });
    expect(collectWallets().detected).toEqual(["MetaMask"]);
  });

  it("lists announced wallets and listens to each only once", () => {
    initWalletListener();
    const provider = wallet();
    const stop = announce("Rabby Wallet", provider);
    collectWallets();
    collectWallets();
    expect(collectWallets()).toMatchObject({ detected: ["Rabby Wallet"], evmProviders: ["Rabby Wallet"] });
    expect(provider.on).toHaveBeenCalledTimes(1);
    stop();
  });

  it("reports a new address once", () => {
    const seen: string[] = [];
    onWalletAddress((address) => seen.push(address));
    const provider = wallet();
    const stop = announce("Some Wallet", provider);
    collectWallets();
    const accountsChanged = provider.on.mock.calls[0]![1] as (accounts: string[]) => void;
    accountsChanged(["0xABCDEF0000000000000000000000000000000001"]);
    accountsChanged(["0xabcdef0000000000000000000000000000000001"]);
    expect(seen).toEqual(["0xabcdef0000000000000000000000000000000001"]);
    expect(getDiscoveredAddresses()).toEqual(seen);
    stop();
  });
});
