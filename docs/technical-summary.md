# TicketChain – Technical Summary

TicketChain is a proof of concept for **price-capped ticket resale**. One fictional
event, *Summer Music Festival*, sells five tickets at 0.10 ETH. Owners may resell a
ticket, but the smart contract rejects any price above **120% of the ticket's
original price**, on the first resale and on every later one.

This document covers the architecture, the contract's functions, the main
implementation decisions, the security restrictions, what was found during
development and testing, and the system's limits. Implemented functionality and
future work are kept separate (sections 8 and 9).

---

## 1. Architecture

```mermaid
flowchart LR
    subgraph Browser["User's browser"]
        UI["React frontend<br/>(Vite build)"]
        MM["MetaMask<br/>(holds keys, signs)"]
    end

    subgraph Local["Local machine"]
        Node["Hardhat node<br/>127.0.0.1:8545 · chain 31337"]
        SC[("TicketResale<br/>smart contract")]
        Deploy["scripts/deploy.ts"]
        Export["frontend/src/contracts/<br/>TicketResale.json<br/>(address, ABI, chain ID)"]
    end

    UI -- "reads: eth_call via JSON-RPC<br/>(every 3 s and after each tx)" --> Node
    UI -- "writes: transaction request" --> MM
    MM -- "signed transaction" --> Node
    Node --- SC
    Deploy -- "deploys + seeds 5 tickets" --> Node
    Deploy -- "writes" --> Export
    Export -- "imported at build time" --> UI
```

| Component | Responsibility |
|---|---|
| `blockchain/contracts/TicketResale.sol` | Holds all tickets, ownership, listings and credited payments; enforces every rule |
| `blockchain/scripts/deploy.ts` | Deploys the contract from account #0 (organizer), creates 5 × 0.10 ETH tickets, verifies the 120% cap, exports address/ABI/chain ID, takes a reset snapshot |
| `blockchain/scripts/reset-demo.ts` | Reverts the local chain to the post-deployment snapshot (`evm_revert`) |
| `frontend/src/lib/contract.js` | Read provider, contract instances, loading chain state, translating errors into explanations |
| `frontend/src/hooks/useWallet.js` | MetaMask connection, account and network changes, network switching |
| `frontend/src/App.jsx` | Layout, polling, the transaction flow (`runTx`) |
| `frontend/src/components/*` | One component per page section |

**Data flow.** The frontend holds no business state of its own. Ticket ownership,
prices, listings and credits are read from the contract. Reads go directly to the
Hardhat node, so the page works before a wallet is connected. Every write is a
real transaction signed in MetaMask.

**Transaction flow in the UI (`runTx`).**

1. Confirm MetaMask is still on the account the page shows (if not, switch the page and stop).
2. Simulate the call with `eth_call` against the current chain state. If the contract would revert, show its reason and stop; nothing is signed and no gas is spent.
3. Ask MetaMask to sign, with the signer explicitly bound to the displayed account.
4. Wait for the transaction to be mined, then reload chain data.

---

## 2. Ticket lifecycle

```mermaid
stateDiagram-v2
    [*] --> Available: createTicket(price)<br/>organizer only, max 5
    Available --> Owned: buyTicket(id)<br/>pay exactly face value<br/>organizer credited
    Owned --> Listed: listForResale(id, price)<br/>owner only, 0 < price ≤ 120% of face value
    Listed --> Listed: listForResale(id, newPrice)<br/>owner updates price (same cap)
    Listed --> Owned: cancelListing(id)<br/>owner only
    Listed --> Owned: buyResaleTicket(id)<br/>new owner, pay exactly resale price<br/>seller credited, listing cleared
    note right of Listed
        The cap is always computed from the
        ORIGINAL price, so it cannot creep up
        across successive resales.
    end note
```

Payments are never pushed to sellers during a purchase. They are **credited**
to `pendingWithdrawals` and collected later with `withdraw()` (pull-payment
pattern).

---

## 3. Smart contract

`TicketResale.sol`, Solidity 0.8.39. All amounts are integers in wei.

### State

| Item | Meaning |
|---|---|
| `struct Ticket { id, originalPrice, owner, isSold, isListed, resalePrice }` | One ticket |
| `organizer` (immutable) | Deployer; creates tickets, receives original-sale proceeds |
| `eventName`, `maxTickets` (immutable), `ticketCount` | Event data; IDs run from 1 to `ticketCount` |
| `MAX_RESALE_PERCENT = 120` | Resale cap |
| `pendingWithdrawals[address]` | ETH credited to each account, waiting to be withdrawn |
| `locked` | Reentrancy lock |

### Functions

| Function | Caller | Checks (revert message) | Effect | Event |
|---|---|---|---|---|
| `constructor(name, maxTickets)` | deployer | `maxTickets > 0` | Sets organizer, name, limit | – |
| `createTicket(price)` | organizer | "Only organizer", "All tickets created", "Price must be > 0" | New ticket owned by organizer | `TicketCreated` |
| `buyTicket(id)` payable | anyone but organizer | "Ticket does not exist", "Ticket already sold", "Organizer cannot buy", "Incorrect payment" | Buyer becomes owner; organizer credited | `TicketPurchased` |
| `listForResale(id, price)` | current owner | "Not ticket owner", "Ticket not purchased yet", "Price must be > 0", **"Price above 120% cap"** | Listed (or price updated) | `TicketListed` |
| `cancelListing(id)` | current owner | "Not ticket owner", "Ticket not listed" | Listing removed, price reset to 0 | `ListingCancelled` |
| `buyResaleTicket(id)` payable | anyone but owner | "Ticket not listed", "Already the owner", "Incorrect payment" | Ownership moves; listing cleared; seller credited | `TicketResold` |
| `withdraw()` | anyone | "Nothing to withdraw", "Reentrant call", "Transfer failed" | Sends the caller's full credit | `Withdrawal` |
| `getTicket(id)` | view | "Ticket does not exist" | One ticket | – |
| `getAllTickets()` | view | – | All tickets | – |
| `maxResalePrice(id)` | view | "Ticket does not exist" | `originalPrice * 120 / 100` | – |
| `remainingTicketsToCreate()` | view | – | `maxTickets - ticketCount` | – |

---

## 4. Implementation decisions

| Decision | Reason |
|---|---|
| **Custom ownership record instead of ERC-721** | A standard NFT has `transfer`/`approve`, which would allow off-market transfers that bypass the cap. Here ownership only changes through `buyTicket` and `buyResaleTicket`. |
| **Cap based on the original price** | Prevents a chain of resales from compounding (0.10 → 0.12 → 0.144 …). |
| **Exact payment required** | Rejects overpayment and underpayment, and stops a buyer from accidentally paying a price that changed after they loaded the page. |
| **Pull payments (`withdraw`)** | A purchase never sends ETH to a third party, so a seller whose address cannot receive ETH cannot block sales, and reentrancy during purchases is impossible. |
| **Checks-Effects-Interactions plus a `nonReentrant` lock in `withdraw`** | Defence in depth: the balance is zeroed before ETH is sent, and re-entry is blocked. |
| **No `receive`/`fallback` function** | ETH can only enter through a purchase, so the contract balance always equals credited funds. |
| **Organizer cannot buy own tickets** | Avoids self-dealing in the demo. |
| **`require` with text messages** | Easy to explain and shown directly in the UI. |
| **Ticket IDs start at 1** | ID 0 is never valid, which makes "does not exist" checks simple. |
| **Simulation (`eth_call`) before signing** | Invalid actions are explained with the contract's own reason before MetaMask opens, at no gas cost. |
| **Reads directly from the node, writes through MetaMask** | On-chain data is visible without a wallet and is never served from MetaMask's cache. |
| **Signer bound to the displayed account** | Guarantees the account shown on screen is the one that signs (see findings). |
| **3-second polling plus wallet re-checks** | Simple and reliable for a demo; picks up changes made by other accounts, and account switches even if a MetaMask event is missed. |
| **Snapshot-based reset** | Hardhat 3 no longer supports `hardhat_reset`; `evm_snapshot`/`evm_revert` restores the seeded state without changing the contract address. |
| **Hero image bundled locally** | The demo works offline and makes no external requests. |

---

## 5. Security restrictions

| Threat | Protection | Verified by |
|---|---|---|
| Scalping above the cap | `price <= originalPrice * 120 / 100` on every listing | Contract tests 5–8, 16; raw-transaction tests; mutation test (removing the check makes 4 tests fail) |
| Bypassing the website | Rules live only in the contract; the UI cannot relax them | Raw hand-encoded transactions with fixed gas, no ABI helper and no simulation, are still rejected |
| Unauthorized creation, listing or cancelling | `onlyOrganizer`, `onlyTicketOwner` | Tests 2, 9a, 9b, 12 |
| Unauthorized transfer | No transfer/approve functions; ownership changes only through paid purchases | Tests 17a, 17b |
| Double purchase / stale listing | `isSold` flag; listing cleared on resale and cancel | Tests 4, 11, 12, 15 |
| Incorrect payment | Exact `msg.value` match; plain ETH transfers rejected | Tests 13a–13d |
| Reentrancy in withdrawal | Checks-Effects-Interactions plus lock | Test 17c with an attacker contract; mutation test (removing both defences makes it fail) |
| Signing with the wrong account (frontend) | Signer bound to the displayed account; account re-checked before signing | Frontend regression tests; browser test |

---

## 6. Findings during development and testing

| # | Finding | Resolution |
|---|---|---|
| 1 | The first reentrancy test passed even against a deliberately vulnerable contract, because the contract held too little ETH for a second payout. | Test strengthened so a second payout is affordable; it now fails against the vulnerable version. |
| 2 | Hardhat 3 does not support `hardhat_reset`. | Reset implemented with `evm_snapshot` / `evm_revert`. |
| 3 | `localhost` can resolve to IPv6 while the Hardhat node listens on IPv4 only. | `localhost` network pinned to `127.0.0.1`. |
| 4 | Generic MetaMask errors were shown as "Cannot reach the local blockchain", hiding the real cause. | Error classification narrowed; the real MetaMask message is shown; stale-chain and RPC-paused cases get specific advice. |
| 5 | After restarting the node, MetaMask paused requests ("RPC endpoint returned too many errors") and kept stale nonces and block numbers. | Documented recovery: clear activity data; delete, re-add and restart if needed. |
| 6 | Transactions were signed by MetaMask's first listed account rather than the account displayed. | Signer bound explicitly to the displayed account; account re-checked before signing; regression tests added. |
| 7 | After an account switch, the previous account's credit was briefly shown and withdrawable. | Credit shown only once loaded for the current account. |
| 8 | During manual testing the Organizer account did not update when selected. MetaMask only exposes accounts connected to the site. | Not a code defect. Setup instructions require connecting all demo accounts. |
| 9 | The first browser test's stand-in wallet overwrote the sender address, which hid finding 6. | Stand-in now honours the requested sender and rejects mismatches. |

---

## 7. Limitations

- **Local proof of concept only.** Not deployed to any public network, not audited, not formally verified.
- **Side payments cannot be prevented.** A buyer and seller can agree on extra payment outside the contract; the cap only governs on-chain prices.
- **Single event, single ticket type.** No dates, venues, seating or ticket categories are stored on-chain.
- **`getAllTickets()` returns every ticket.** Fine for 5 tickets; a large event would need pagination or an indexer.
- **The organizer sets prices freely** at creation; there is no governance over face value.
- **Contract accounts that cannot receive ETH** cannot withdraw their credit (the funds stay safe but locked).
- **Invalid actions never reach MetaMask.** Because the UI simulates first, a cap violation is shown in the page, not as a failed transaction in the wallet. The raw-transaction tests prove the contract would reject it anyway.
- **Polling** (3 s) instead of event subscriptions; changes by others appear with a short delay.
- **MetaMask maintenance after resets** (clearing activity data) is required, because MetaMask caches chain state.
- **Frontend bundle** is about 512 kB (mostly ethers.js), which triggers a size warning from Vite; harmless locally.
- **On narrow screens**, open transaction notifications cover part of the page until dismissed.
- **Browser end-to-end tests** were run with ad-hoc scripts and a stand-in wallet; they are not part of the repository, and real MetaMask was tested manually only.

---

## 8. Implemented functionality

- One event with a fixed ticket limit; organizer-only ticket creation
- Original purchase at exact face value; organizer credited
- Owner-only listing, price update and cancellation
- Resale purchase with ownership transfer; seller credited
- 120% resale cap based on the original price, enforced on every resale
- Pull-payment withdrawals with reentrancy protection
- Events for creation, purchase, listing, cancellation, resale and withdrawal
- Public read functions for the frontend
- Reproducible local deployment, seeding, export and snapshot reset
- React frontend: wallet connection, network switching, account switching, original sales, digital tickets, resale listing with cap feedback, resale marketplace, payment credits, transaction status, collapsible on-chain verification
- Automated contract tests (39) and frontend regression tests (10)

## 9. Future work (not implemented)

- Ticket check-in or QR validation at the venue
- Event metadata on-chain (date, venue, ticket categories, seating)
- An ERC-721-compatible token whose transfers are restricted to capped sales
- Organizer or artist royalties on resales
- Deployment to a public test network, with contract verification
- Event subscriptions or an indexer instead of polling; pagination for large events
- Committed browser end-to-end tests (e.g. Playwright) and fuzz/invariant testing
- Independent security audit before any real-value use
