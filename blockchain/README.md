# Ticket Resale – Smart Contract (local demo)

Proof-of-concept ticket sale and capped resale contract for a university Fintech
course. Everything runs on a **local Hardhat blockchain with test ETH only** –
nothing is deployed to a public network.

- Contract: [`contracts/TicketResale.sol`](contracts/TicketResale.sol)
- Tests: [`test/TicketResale.ts`](test/TicketResale.ts)
- Deploy script: [`scripts/deploy.ts`](scripts/deploy.ts)
- Reset script: [`scripts/reset-demo.ts`](scripts/reset-demo.ts)

Requirements: Node.js 22+ and npm. Tested with Hardhat 3.23.0 and Node.js 24.

## 1. Install (once)

```shell
cd ticket-resale/blockchain
npm install
```

## 2. Run the tests (optional)

```shell
npm test
```

## 3. Start the local blockchain

Terminal 1 (leave it running):

```shell
npm run chain
```

This starts a Hardhat node at `http://127.0.0.1:8545` (chain ID `31337`) with 20
pre-funded test accounts (10,000 test ETH each). It prints their addresses and
**publicly known test private keys** – use them only for this local demo.

## 4. Deploy and seed the demo

Terminal 2:

```shell
npm run deploy:local
```

This:

1. Deploys `TicketResale` from account #0 (the **organizer**).
2. Creates the event **Summer Music Festival** with **5 tickets at 0.10 ETH** each.
3. Checks that the resale cap is 120% (max resale price 0.12 ETH).
4. Writes [`../frontend/src/contracts/TicketResale.json`](../frontend/src/contracts/TicketResale.json)
   for the React frontend.
5. Prints the contract address and the demo accounts.

On a freshly started node the contract address is always
`0x5FbDB2315678afecb367f032d93F642f64180aa3`.

| Role | Account | Address |
|---|---|---|
| Organizer | #0 | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| Buyer | #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Second buyer | #2 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| Unauthorized user | #3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |

### Frontend export format

```json
{
  "contractName": "TicketResale",
  "address": "0x…",
  "chainId": 31337,
  "rpcUrl": "http://127.0.0.1:8545",
  "deploymentBlock": 1,
  "deployedAt": "2026-…",
  "event": { "name": "Summer Music Festival", "ticketCount": 5,
             "ticketPriceWei": "100000000000000000", "maxResalePercent": 120 },
  "demoAccounts": { "organizer": "0x…", "buyer": "0x…", "secondBuyer": "0x…", "unauthorized": "0x…" },
  "abi": [ … ]
}
```

Wei amounts are strings because JSON cannot store `bigint`. In the frontend use
`BigInt(cfg.event.ticketPriceWei)`. The file contains **no private keys**; the
frontend signs transactions through the user's wallet (e.g. MetaMask).

## 5. Reset the demo

**Quick reset** (node keeps running, same contract address):

```shell
npm run reset:local
```

This reverts the chain to the moment right after seeding: all 5 tickets unsold,
no listings, no credits, original test ETH balances.

**Full reset** (start from block 0):

1. Stop the node in Terminal 1 with `Ctrl+C`.
2. `npm run chain`
3. In Terminal 2: `npm run deploy:local`

Use the full reset if `reset:local` says it cannot reset (for example after the
node was restarted, which clears its snapshots).

> **MetaMask after a reset:** the chain history changed, so MetaMask may show
> "nonce too high" errors. Fix: MetaMask → Settings → Advanced →
> **Clear activity tab data**.

## Commands summary

| Command | What it does |
|---|---|
| `npm test` | Run the contract tests |
| `npm run chain` | Start the local blockchain (keep running) |
| `npm run deploy:local` | Deploy, seed 5 tickets, export frontend config |
| `npm run reset:local` | Restore the freshly seeded demo state |
