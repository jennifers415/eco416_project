# TicketChain – Test Results

Automated and manual results are reported separately. Automated results were
produced by running the commands below on 2026-11-30 and re-run after the final
repository cleanup on 2026-12-09 (Node.js 24.6.0, Hardhat
3.23.0, solc 0.8.39, Vite 8.4, Vitest 5.1). Manual results were reported by the
project author after testing with real MetaMask.

---

## Part A – Automated tests

### A1. Summary

| Suite | Command | Result |
|---|---|---|
| Contract tests: `TicketResale` | `cd blockchain && npm test` | **33 / 33 passed** |
| Contract tests: presentation scenario and frontend bypass | (included in `npm test`) | **6 / 6 passed** |
| All Hardhat tests (template `Counter` samples removed in the final cleanup) | `cd blockchain && npx hardhat test` | **39 passed**, 0 failed |
| TypeScript type check (tests, scripts) | `cd blockchain && npx tsc --noEmit` | No errors |
| Frontend regression tests | `cd frontend && npm test` | **10 / 10 passed** |
| Frontend lint | `cd frontend && npm run lint` | No errors |
| Frontend production build | `cd frontend && npm run build` | Succeeds (one warning: JS bundle 512 kB > 500 kB, mostly ethers.js) |
| Deployment and reset workflow (2026-12-09) | Fresh `npm run chain` → `npm run deploy:local` → buy ticket #1 → `npm run reset:local` | Contract at `0x5FbD…0aa3`; 5 tickets seeded; ticket #1 sold, then unsold and owned by the organizer again after reset; exported frontend config contains no private keys |

### A2. Contract tests (`blockchain/test/TicketResale.ts`)

Prices: original 1 ETH, cap 1.2 ETH. Accounts: organizer, buyer, second buyer, unauthorized user.

| # | Scenario | Result |
|---|---|---|
| 1 | Organizer creates a ticket (event and all fields checked) | Pass |
| 2 | Unauthorized user cannot create tickets | Pass |
| – | Organizer cannot exceed the ticket limit | Pass |
| 3 | Buyer purchases an original ticket (ownership, ETH movement, organizer credit) | Pass |
| 4 | Purchased ticket cannot be bought again as original | Pass |
| – | Non-existent ticket cannot be bought | Pass |
| 5 | Listing below original price | Pass |
| 6 | Listing at +10% | Pass |
| 7 | Listing at exactly +20% | Pass |
| 8 | Listing one wei above the cap is rejected | Pass |
| – | Unsold ticket cannot be listed; zero price rejected | Pass |
| 9 | Non-owner cannot list, cancel, or change someone else's listing | Pass (3 tests) |
| 10 | Secondary buyer purchases a listed ticket | Pass |
| 11 | Ownership transfers and listing is cleared | Pass |
| 12 | Previous owner cannot resell or cancel; old listing not purchasable | Pass |
| – | Owner cannot buy own listing | Pass |
| 13 | Incorrect payments: under, over, zero, outdated price, plain ETH transfer | Pass (4 tests) |
| 14 | Seller credited and withdraws; organizer withdraws; no-credit withdrawal rejected | Pass (3 tests) |
| 15 | Cancelled listing cannot be bought; cannot cancel an unlisted ticket | Pass (2 tests) |
| 16 | Second resale still capped at 120% of the original price | Pass |
| 17 | No transfer/approve functions; ownership changes only via paid sale; reentrant `withdraw()` cannot drain funds | Pass (3 tests) |
| – | Read functions (`getAllTickets`, invalid IDs) | Pass (2 tests) |

### A3. Presentation scenario and bypass tests (`blockchain/test/PresentationScenario.ts`)

Summer Music Festival, 5 tickets at 0.10 ETH.

| Test | Result |
|---|---|
| Full demonstration flow: buy → 0.30 ETH rejected → 0.12 ETH listed → Account 2 buys → Account 1 loses control → seller withdraws 0.12 ETH → Account 2 cannot list at 0.144 or 0.30 ETH | Pass |
| Raw hand-encoded transaction (fixed gas, no simulation, no ABI wrapper) listing at 0.30 ETH is rejected | Pass |
| Raw transaction at 0.12 ETH + 1 wei rejected; 0.12 ETH accepted through the same raw path | Pass |
| Account 2 cannot raise the cap with raw transactions (0.12 + 1 wei, 0.144, 0.30 ETH) | Pass |
| Raw transaction cannot buy a listing for less than the listed price | Pass |
| Previous owner cannot relist via raw transaction | Pass |

### A4. Mutation checks (one-off, not part of the suite)

To show the tests detect real defects, protections were temporarily removed from
the contract, the tests run, and the contract restored.

| Deliberate defect | Suite run | Outcome |
|---|---|---|
| Remove the 120% cap check | `PresentationScenario.ts` | 4 of 6 fail (all cap-related, incl. all 3 raw-transaction cap tests) |
| Change the cap check from `<=` to `<` | `TicketResale.ts` | 15 fail |
| Remove both reentrancy defences | `TicketResale.ts` | Reentrancy test 17c fails |
| Do not clear the listing after a resale | `TicketResale.ts` | Test 12 fails |
| Remove the owner check on listing | `TicketResale.ts` | Tests 9 and 17 fail |
| Remove only the lock, or only the effects-before-interaction ordering | `TicketResale.ts` | All pass (expected: either defence alone stops the attack) |

### A5. Frontend regression tests (`frontend/src/test/accountSwitching.test.jsx`)

They use a fake MetaMask provider (selected account listed first, `accountsChanged`
events, records the signing address) with stubbed chain data.

| Test | Result |
|---|---|
| Account updates on MetaMask `accountsChanged` | Pass |
| Listeners removed on unmount | Pass |
| Missed event: account picked up on window focus | Pass |
| Missed event: account picked up by periodic re-check | Pass |
| Signer uses the requested account, not MetaMask's first-listed one | Pass |
| Signer refuses an account MetaMask has not authorized | Pass |
| Switching updates address, role, owned tickets, credits and marketplace actions | Pass |
| Previous account's credit never shown while the new account loads | Pass |
| Next transaction is signed by the newly selected account | Pass |
| Nothing is signed with a stale account if MetaMask switched without an event | Pass |

7 of these 10 failed before the account-switching fix, confirming they detect the original defects.

### A6. Browser end-to-end checks (ad-hoc, not committed)

Run in headless Chrome against the production build and a real local Hardhat
node. MetaMask cannot run headless, so a **stand-in wallet** forwarded requests
to the node's unlocked test accounts. These checks therefore do **not** cover
MetaMask's own popups or signing. The scripts are not part of the repository.

| Run | Build | Result |
|---|---|---|
| Full demo flow, wallet states, cap rejection, account changes, rejection by user, stale-listing race, polling, network change, responsive layout at 1440 / 1000 / 390 px | Redesigned UI (before the coral colour change and "Buy" labels), isolated node on port 8546 | **52 / 52 checks passed** |
| Visual check of the final coral design (screenshot of the production build, no wallet) | Final UI | Rendered as intended |
| Account switching: UI updates, signer matches selected account, missed-event recovery, stale-account guard | Pre-redesign UI | **18 / 18 checks passed** |

A raw 0.30 ETH listing transaction sent directly to the live demo node was
rejected with `Price above 120% cap`.

---

## Part B – Manual tests with real MetaMask

Performed by the project author with MetaMask and the local Hardhat blockchain,
using the Organizer, Original Buyer and Resale Buyer accounts. Reported on 2026-11-30.

| Area | Result |
|---|---|
| Wallet connection and network switching | Passed |
| Transaction confirmation and rejection in MetaMask | Passed |
| Original ticket purchase | Passed |
| Excessive resale price rejection | Passed |
| Valid resale listing | Passed |
| Switching between Organizer, Original Buyer and Resale Buyer | Passed, after authorizing all three accounts (see below) |
| Secondary purchase and ownership transfer | Passed |
| Seller and organizer payment withdrawals | Passed |
| State persistence | Passed |
| Resale cap enforcement on subsequent resales | Passed |

**Observation:** the Organizer account initially did not update in the page,
because it was not connected to the site in MetaMask's permissions. MetaMask only
tells a website about connected accounts. Authorizing all three accounts resolved
it. The README and demo script now include this setup step.

### Not yet manually verified

The final visual redesign, and later the coral colour scheme and the shorter
**Buy** button labels, were completed after the manual session. They pass the
automated checks above (A1, A5, A6), but a manual pass with real MetaMask on the
**final interface** should be repeated before presenting:

- [ ] Connect, switch network, and switch between all three accounts
- [ ] Buy, list (0.30 ETH rejected, 0.12 ETH accepted), resale purchase, withdraw
- [ ] Confirm the account shown in MetaMask's confirmation popup matches the page header
- [ ] Reject a transaction in MetaMask and check the amber "Rejected" notification
- [ ] With the MetaMask side panel open, check the layout and the notifications
- [ ] **Buy** buttons (Available tickets and Resale marketplace) work and open MetaMask with the right price
- [ ] Coral ticket stub on owned tickets; crimson card when listing at 0.30 ETH
