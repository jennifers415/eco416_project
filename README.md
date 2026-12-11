# TicketChain: fair ticket resale on a local blockchain

TicketChain is a proof-of-concept decentralized ticket resale platform built for a
university Fintech course. A Solidity smart contract sells tickets for one fictional
event (**Summer Music Festival**) and lets owners resell them, but **never for more
than 120% of the original price**. That rule is enforced by the contract itself,
not by the website.

Everything runs locally on a Hardhat blockchain with **test ETH only**. Nothing is
deployed to a public network and no real funds are involved.

| Part | Location | Technology |
|---|---|---|
| Smart contract, tests, deployment | [`blockchain/`](blockchain/) | Solidity 0.8.39, Hardhat 3.23, ethers 6, Mocha |
| Web frontend | [`frontend/`](frontend/) | React 19, Vite 8, ethers 6, plain CSS, MetaMask |
| Documentation | [`docs/`](docs/) | Technical summary, demo script, test results |

Further reading:

- [docs/technical-summary.md](docs/technical-summary.md) – architecture, contract functions, design decisions, security, findings, limitations
- [docs/demo-script.md](docs/demo-script.md) – step-by-step live demonstration
- [docs/test-results.md](docs/test-results.md) – automated and manual test results

---

## 1. Prerequisites

- **Node.js 22 or newer** and npm (tested with Node.js 24.6.0)
- A desktop browser with the **MetaMask** extension (tested with Chrome)
- macOS, Linux or Windows; ports **8545** (blockchain) and **5173** (website) free

## 2. Install (once)

```shell
cd ticket-resale/blockchain
npm install

cd ../frontend
npm install
```

## 3. Start the local blockchain

**Terminal 1** – keep it running for the whole session:

```shell
cd ticket-resale/blockchain
npm run chain
```

This starts a Hardhat node at `http://127.0.0.1:8545` (chain ID `31337`) with 20
test accounts holding 10,000 test ETH each. It prints their addresses and
**publicly known test private keys**. Use them only for this local demo.

## 4. Deploy the contract and seed the event

**Terminal 2**:

```shell
cd ticket-resale/blockchain
npm run deploy:local
```

The script:

1. deploys `TicketResale` from account #0, which becomes the **organizer**;
2. creates **5 tickets at 0.10 ETH** for *Summer Music Festival*;
3. checks the resale cap is 120% (maximum resale price 0.12 ETH);
4. writes `frontend/src/contracts/TicketResale.json` (contract address, ABI, chain
   ID, public demo addresses; **no private keys**);
5. saves a chain snapshot used by `npm run reset:local`.

On a freshly started node the contract address is always
`0x5FbDB2315678afecb367f032d93F642f64180aa3`.

## 5. Start the website

**Terminal 2** (or a third terminal):

```shell
cd ticket-resale/frontend
npm run dev
```

Open <http://localhost:5173>.

## 6. Set up MetaMask (once)

1. **Add the network.** Connect your wallet on the site and click **Switch to
   Hardhat Local**; MetaMask adds it automatically. Manual settings:
   RPC URL `http://127.0.0.1:8545`, chain ID `31337`, currency `ETH`.
2. **Import the demo accounts.** MetaMask → account menu → *Add account* →
   *Import account*, using the private keys printed by `npm run chain`:

   | Role | Hardhat account | Address |
   |---|---|---|
   | Organizer | #0 | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
   | Original buyer ("Buyer") | #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
   | Resale buyer ("Second buyer") | #2 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
   | Unauthorized user (optional) | #3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |

3. **Connect every demo account to the site.** Tick all imported accounts when
   MetaMask asks to connect, or later via MetaMask → *Connected sites* /
   *All permissions* → `localhost:5173`. MetaMask only tells a website about
   connected accounts. If you switch to an account that is not connected, the
   page stays on the previous account. This was observed during testing.

## 7. Run the demonstration

Follow [docs/demo-script.md](docs/demo-script.md). In short: Buyer buys a ticket,
fails to list it at 0.30 ETH, lists it at 0.12 ETH, Second buyer buys it, the
seller withdraws the proceeds, and Second buyer cannot exceed the cap either.

## 8. Reset the demo

| Situation | Command | Then |
|---|---|---|
| Undo all demo actions, keep the node running | `npm run reset:local` (in `blockchain/`) | MetaMask: *Clear activity tab data* for each demo account |
| Start completely fresh | `Ctrl+C` in Terminal 1, `npm run chain`, then `npm run deploy:local` | Same as above. If MetaMask reports *"RPC endpoint returned too many errors"*, delete the Hardhat Local network in MetaMask, fully quit and reopen the browser, and add it again with **Switch to Hardhat Local** |

The quick reset reverts the chain to the snapshot taken right after deployment
(5 unsold tickets, no listings, no credits, original balances). The contract
address stays the same. Clearing MetaMask's activity is needed because MetaMask
caches transaction counts (nonces) and block numbers from before the reset.

## 9. Automated tests and build

```shell
cd ticket-resale/blockchain
npm test                 # 39 contract tests (TicketResale + presentation scenario)
npx tsc --noEmit         # TypeScript check of tests and scripts

cd ../frontend
npm test                 # 10 frontend regression tests (account switching / signer)
npm run lint
npm run build            # production build in frontend/dist
```

Results are recorded in [docs/test-results.md](docs/test-results.md).

## 10. Command reference

| Folder | Command | Purpose |
|---|---|---|
| `blockchain/` | `npm run chain` | Start the local blockchain (keep running) |
| `blockchain/` | `npm run deploy:local` | Deploy, seed 5 tickets, export frontend config |
| `blockchain/` | `npm run reset:local` | Restore the freshly seeded demo state |
| `blockchain/` | `npm test` | Contract tests |
| `frontend/` | `npm run dev` | Development server on port 5173 |
| `frontend/` | `npm test` / `npm run lint` / `npm run build` | Frontend tests, lint, production build |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Page says it cannot read the local blockchain | Node not running | `npm run chain`, then `npm run deploy:local` |
| "No contract at 0x…" | Node restarted without redeploying | `npm run deploy:local` |
| "MetaMask has stale data…" / nonce errors | Chain was reset or restarted | MetaMask → Settings → Advanced → *Clear activity tab data* |
| "MetaMask paused its connection…" / "RPC endpoint returned too many errors" | MetaMask's protection after repeated failed requests (usually after a restart) | Delete and re-add the Hardhat Local network, fully restart the browser |
| Switching accounts in MetaMask does not change the page | The account is not connected to `localhost:5173` | Connect it in MetaMask's site permissions |
| "Wrong network" in the header | MetaMask is on another chain | Click **Switch to Hardhat Local** |

## Credits

Hero photo: Unsplash (photo ID `1470229722913-7c0e2dbbafd3`), used under the
[Unsplash License](https://unsplash.com/license), bundled locally in
`frontend/src/assets/festival-hero.jpg`. The event, prices and accounts are
fictional.
