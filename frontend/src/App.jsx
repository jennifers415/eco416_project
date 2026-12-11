import { useCallback, useEffect, useState } from "react";
import "./App.css";
import { useWallet } from "./hooks/useWallet.js";
import {
  deployment,
  eth,
  explainError,
  getSignerContract,
  loadChainState,
  readContract,
  sameAddress,
  shortAddress,
} from "./lib/contract.js";
import Header from "./components/Header.jsx";
import EventOverview from "./components/EventOverview.jsx";
import AvailableTickets from "./components/AvailableTickets.jsx";
import MyTickets from "./components/MyTickets.jsx";
import Marketplace from "./components/Marketplace.jsx";
import Credits from "./components/Credits.jsx";
import TxFeedback from "./components/TxFeedback.jsx";
import PriceProtection from "./components/PriceProtection.jsx";
import Verification from "./components/Verification.jsx";

const REFRESH_MS = 3000; // re-read the chain so changes by other accounts appear

export default function App() {
  const wallet = useWallet();
  const { account, hasMetaMask, isCorrectNetwork } = wallet;

  const [chain, setChain] = useState(null); // data read from the contract
  const [chainError, setChainError] = useState(null);
  const [txs, setTxs] = useState([]);
  const [busy, setBusy] = useState(false);

  // ---------------- Read everything from the blockchain ----------------
  // `isCurrent` guards against a slow read for a previous account
  // overwriting newer data after the user switched accounts.
  const refresh = useCallback(
    (isCurrent = () => true) =>
      loadChainState(account).then(
        (state) => {
          if (!isCurrent()) return;
          setChain(state);
          setChainError(null);
        },
        (err) => {
          if (!isCurrent()) return;
          setChainError(
            err.message?.startsWith("No contract")
              ? err.message
              : `Cannot read the local blockchain at ${deployment.rpcUrl}. Is "npm run chain" running?`,
          );
        },
      ),
    [account],
  );

  // Load now, then poll. Because `refresh` depends on `account`, switching
  // accounts in MetaMask immediately reloads "My tickets" and credits.
  useEffect(() => {
    let active = true;
    const isCurrent = () => active;
    refresh(isCurrent);
    const timer = setInterval(() => refresh(isCurrent), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refresh]);

  // ---------------- Send a transaction with clear feedback ----------------
  const updateTx = (id, patch) =>
    setTxs((list) => list.map((tx) => (tx.id === id ? { ...tx, ...patch } : tx)));

  /**
   * 1. Check the call against the blockchain (eth_call), so a contract
   *    rejection is explained before MetaMask asks for a signature.
   * 2. Ask MetaMask to sign and send.
   * 3. Wait for the transaction to be mined, then reload chain data.
   */
  // `meta` is display-only (e.g. requested price and cap for the notification).
  async function runTx(label, method, args, value, meta) {
    const id = crypto.randomUUID();
    setTxs((list) => [{ id, label, status: "checking", meta }, ...list].slice(0, 5));
    setBusy(true);

    const overrides = value === undefined ? {} : { value };
    try {
      // Make sure MetaMask is still on the account this page shows. If it
      // switched (and the page missed it), update the page instead of signing.
      const current = await wallet.syncAccount();
      if (!sameAddress(current, account)) {
        updateTx(id, {
          status: "failed",
          title: "MetaMask account changed",
          message: current
            ? `MetaMask is now using ${shortAddress(current)}. The page has switched to that account; check the details and try again.`
            : "No MetaMask account is connected. Connect your wallet and try again.",
        });
        return false;
      }

      try {
        await readContract[method].staticCall(...args, { ...overrides, from: account });
      } catch (err) {
        const info = explainError(err);
        updateTx(id, {
          status: info.kind,
          title: info.title,
          message: `${info.message} (Checked on-chain before sending; no transaction was submitted.)`,
        });
        return false;
      }

      updateTx(id, { status: "signing" });
      const contract = await getSignerContract(account); // signs as the shown account
      const tx = await contract[method](...args, overrides);

      updateTx(id, { status: "pending", hash: tx.hash, message: "Waiting for the transaction to be mined…" });
      const receipt = await tx.wait();

      updateTx(id, { status: "success", block: receipt.blockNumber, message: null });
      return true;
    } catch (err) {
      console.error(`${label} failed:`, err); // full details for debugging (browser console)
      const info = explainError(err);
      updateTx(id, { status: info.kind, title: info.title, message: info.message });
      return false;
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  // Every price comes from the latest on-chain data held in `chain`.
  const actions = {
    onBuy: (t) =>
      runTx(`Buy ticket #${t.id} for ${eth(t.originalPrice)}`, "buyTicket", [t.id], t.originalPrice),
    onList: (t, price) =>
      runTx(`List ticket #${t.id} for ${eth(price)}`, "listForResale", [t.id, price], undefined, {
        price,
        cap: t.maxResalePrice,
      }),
    onCancel: (t) => runTx(`Cancel listing of ticket #${t.id}`, "cancelListing", [t.id]),
    onBuyResale: (t) =>
      runTx(
        `Buy resale ticket #${t.id} for ${eth(t.resalePrice)}`,
        "buyResaleTicket",
        [t.id],
        t.resalePrice,
      ),
    onWithdraw: () => runTx(`Withdraw ${eth(credit)}`, "withdraw", []),
  };

  const canTransact = hasMetaMask && !!account && isCorrectNetwork && !chainError;

  // Credits are per account: only show them once loaded for the CURRENT
  // account, never the previous account's value during a switch.
  const credit =
    chain && (chain.account ?? "").toLowerCase() === (account ?? "").toLowerCase()
      ? chain.credit
      : null;

  // ---------------- Render ----------------
  return (
    <>
      <Header wallet={wallet} />

      <div className="notices">
        {!hasMetaMask && (
          <div className="banner banner-warn">
            MetaMask was not detected. You can view on-chain data, but you need MetaMask to buy
            or list tickets.
          </div>
        )}
        {hasMetaMask && account && !isCorrectNetwork && (
          <div className="banner banner-warn">
            MetaMask is on the wrong network. Switch to Hardhat Local (chain ID{" "}
            {deployment.chainId}) to send transactions.
          </div>
        )}
        {wallet.error && <div className="banner banner-bad">{wallet.error}</div>}
        {chainError && <div className="banner banner-bad">{chainError}</div>}
      </div>

      <EventOverview state={chain} />

      <main className="page">
        {!chain ? (
          !chainError && <p className="loading">Loading on-chain data…</p>
        ) : (
          <>
            <div className="layout">
              <div className="layout-main">
                <AvailableTickets
                  tickets={chain.tickets}
                  organizer={chain.organizer}
                  account={account}
                  canTransact={canTransact}
                  busy={busy}
                  onBuy={actions.onBuy}
                />

                <MyTickets
                  tickets={chain.tickets}
                  account={account}
                  organizer={chain.organizer}
                  eventName={chain.eventName}
                  canTransact={canTransact}
                  busy={busy}
                  onList={actions.onList}
                  onCancel={actions.onCancel}
                />

                <Marketplace
                  tickets={chain.tickets}
                  account={account}
                  canTransact={canTransact}
                  busy={busy}
                  onBuyResale={actions.onBuyResale}
                />
              </div>

              <aside className="layout-side">
                <Credits
                  account={account}
                  credit={credit}
                  canTransact={canTransact}
                  busy={busy}
                  onWithdraw={actions.onWithdraw}
                />
                <PriceProtection maxResalePercent={chain.maxResalePercent} />
              </aside>
            </div>

            <Verification state={chain} account={account} />
          </>
        )}
      </main>

      <TxFeedback txs={txs} onDismiss={(id) => setTxs((l) => l.filter((t) => t.id !== id))} />

      <footer className="footer">
        <span className="wordmark wordmark-small">Ticket<span>Chain</span></span>
        <span>Academic demonstration · local Hardhat network · test ETH only, no real funds</span>
      </footer>
    </>
  );
}
