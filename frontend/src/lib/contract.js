// Everything the UI needs to talk to the TicketResale contract.
//
// Reads go straight to the local Hardhat node (JSON-RPC), so the dashboard
// shows on-chain data even before a wallet is connected.
// Writes are signed by the user's MetaMask account.

import { BrowserProvider, Contract, JsonRpcProvider, formatEther } from "ethers";
import deployment from "../contracts/TicketResale.json";

export { deployment };
export const EXPECTED_CHAIN_ID = deployment.chainId; // 31337
export const EXPECTED_CHAIN_HEX = "0x" + EXPECTED_CHAIN_ID.toString(16);

// cacheTimeout -1: always ask the node, never show cached (stale) values.
export const readProvider = new JsonRpcProvider(
  deployment.rpcUrl,
  EXPECTED_CHAIN_ID,
  { staticNetwork: true, cacheTimeout: -1 },
);

export const readContract = new Contract(
  deployment.address,
  deployment.abi,
  readProvider,
);

/**
 * Contract instance that signs as `account` (for transactions).
 * Created fresh for every transaction, and bound explicitly to the account the
 * page shows, so it can never sign with a stale or different account.
 * Throws if MetaMask has not authorized `account` for this site.
 */
export async function getSignerContract(account) {
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner(account);
  return new Contract(deployment.address, deployment.abi, signer);
}

/** Load the full dashboard state from the blockchain. */
export async function loadChainState(account) {
  const code = await readProvider.getCode(deployment.address);
  if (code === "0x") {
    throw new Error(
      `No contract at ${deployment.address}. Run "npm run deploy:local" in the blockchain folder.`,
    );
  }

  const [eventName, organizer, maxTickets, maxResalePercent, rawTickets] =
    await Promise.all([
      readContract.eventName(),
      readContract.organizer(),
      readContract.maxTickets(),
      readContract.MAX_RESALE_PERCENT(),
      readContract.getAllTickets(),
    ]);

  // Max resale price comes from the contract itself (same integer maths).
  const caps = await Promise.all(
    rawTickets.map((t) => readContract.maxResalePrice(t.id)),
  );

  const tickets = rawTickets.map((t, i) => ({
    id: t.id,
    originalPrice: t.originalPrice,
    owner: t.owner,
    isSold: t.isSold,
    isListed: t.isListed,
    resalePrice: t.resalePrice,
    maxResalePrice: caps[i],
  }));

  const credit = account ? await readContract.pendingWithdrawals(account) : 0n;

  return {
    eventName,
    organizer,
    maxTickets,
    maxResalePercent,
    tickets,
    credit,
    account: account ?? null, // which account `credit` belongs to
    blockNumber: await readProvider.getBlockNumber(),
  };
}

// ------------------------------------------------------------------
// Formatting helpers
// ------------------------------------------------------------------

export const eth = (wei) => `${formatEther(wei)} ETH`;

export const shortAddress = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export const sameAddress = (a, b) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

const ROLE_LABELS = {
  organizer: "Organizer",
  buyer: "Buyer",
  secondBuyer: "Second buyer",
  unauthorized: "Unauthorized user",
};

/** Demo role for an address (from the deployment export), if any. */
export function roleOf(address) {
  for (const [key, addr] of Object.entries(deployment.demoAccounts ?? {})) {
    if (sameAddress(addr, address)) return ROLE_LABELS[key];
  }
  return null;
}

// ------------------------------------------------------------------
// Turning errors into explanations for the audience
// ------------------------------------------------------------------

// Every `require(...)` message in TicketResale.sol, with a plain explanation.
const CONTRACT_ERRORS = {
  "Price above 120% cap":
    "Resale restriction: the price is above 120% of the ticket's ORIGINAL price. The contract enforces this cap on every resale.",
  "Price must be > 0": "The resale price must be greater than zero.",
  "Ticket not purchased yet":
    "Only tickets bought from the organizer can be resold.",
  "Not ticket owner":
    "Only the current owner of this ticket can list it or cancel its listing.",
  "Ticket not listed":
    "This ticket is not listed for resale (the listing was cancelled or already bought).",
  "Already the owner": "You cannot buy your own listing.",
  "Ticket already sold":
    "This ticket was already sold by the organizer. Look for it in the resale marketplace instead.",
  "Organizer cannot buy": "The organizer cannot buy their own tickets.",
  "Incorrect payment":
    "The ETH sent does not exactly match the on-chain price. The price may have just changed; data has been refreshed.",
  "Nothing to withdraw": "This account has no credited ETH to withdraw.",
  "Ticket does not exist": "There is no ticket with this ID.",
  "Only organizer": "Only the event organizer can do this.",
  "All tickets created": "The event's ticket limit has been reached.",
  "Reentrant call": "Blocked by the contract's reentrancy protection.",
  "Transfer failed": "The ETH transfer to your account failed.",
};

/** Collect every message string nested anywhere inside an error object. */
function collectMessages(err, out = [], depth = 0) {
  if (!err || depth > 5) return out;
  if (typeof err === "string") {
    out.push(err);
    return out;
  }
  if (typeof err !== "object") return out;
  for (const key of ["reason", "shortMessage", "message", "data"]) {
    if (typeof err[key] === "string") out.push(err[key]);
  }
  for (const key of ["info", "error", "data", "cause", "payload"]) {
    if (err[key] && typeof err[key] === "object") {
      collectMessages(err[key], out, depth + 1);
    }
  }
  return out;
}

/**
 * The most specific message in a wrapped error. MetaMask/ethers often wrap the
 * real cause in generic text like "Internal JSON-RPC error" or
 * "could not coalesce error", so skip those.
 */
function innermostMessage(err) {
  const generic = /internal json-rpc error|could not coalesce error|^0x[0-9a-f]*$/i;
  const specific = collectMessages(err).filter((m) => m && !generic.test(m));
  return specific.at(-1) ?? err?.shortMessage ?? err?.message ?? String(err);
}

/**
 * Classify an error from ethers / MetaMask.
 * Returns { kind: "rejected" | "reverted" | "failed", title, message }.
 */
export function explainError(err) {
  const code = err?.code ?? err?.info?.error?.code ?? err?.error?.code;
  if (code === "ACTION_REJECTED" || code === 4001) {
    return {
      kind: "rejected",
      title: "Rejected in MetaMask",
      message: "You declined the request in MetaMask. Nothing was sent.",
    };
  }

  const text = collectMessages(err).join(" | ");

  for (const [reason, explanation] of Object.entries(CONTRACT_ERRORS)) {
    if (text.includes(reason)) {
      return {
        kind: "reverted",
        title: `Rejected by the smart contract: "${reason}"`,
        message: explanation,
      };
    }
  }

  if (/insufficient funds/i.test(text)) {
    return {
      kind: "failed",
      title: "Insufficient funds",
      message: "This account does not have enough test ETH for the price plus gas.",
    };
  }
  // MetaMask's own circuit breaker after repeated failed RPC requests.
  if (/too many errors|circuit/i.test(text)) {
    return {
      kind: "failed",
      title: "MetaMask paused its connection to Hardhat Local",
      message:
        "MetaMask saw repeated errors from the local network (usually after the chain was restarted) and is temporarily refusing requests. " +
        "In MetaMask, delete the Hardhat Local network, then click \"Switch to Hardhat Local\" here to add it again, and clear activity tab data. " +
        "If it persists, fully quit and reopen the browser.",
    };
  }

  // MetaMask still holds data from a previous run of the local chain.
  if (/nonce|block tag|block number|blockhash/i.test(text)) {
    return {
      kind: "failed",
      title: "MetaMask has stale data from an earlier local chain",
      message:
        "The local blockchain was restarted or reset. In MetaMask: Settings → Advanced → Clear activity tab data, then retry. " +
        `(Details: ${innermostMessage(err)})`,
    };
  }
  if (/failed to fetch|ECONNREFUSED|connection refused/i.test(text)) {
    return {
      kind: "failed",
      title: "Cannot reach the local blockchain",
      message: `Is "npm run chain" running at ${deployment.rpcUrl}?`,
    };
  }

  return {
    kind: "failed",
    title: "Transaction failed",
    message: innermostMessage(err),
  };
}
