// Deploys TicketResale to the LOCAL Hardhat blockchain, seeds the demo tickets,
// and exports address + ABI + chain ID for the React frontend.
//
// Usage (with `npm run chain` running in another terminal):
//   npm run deploy:local

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { network } from "hardhat";

// ---------------- Demo configuration ----------------
const EVENT_NAME = "Summer Music Festival";
const TICKET_COUNT = 5;
const TICKET_PRICE_ETH = "0.10";
const EXPECTED_MAX_RESALE_PERCENT = 120n; // 100% + 20% markup (fixed in the contract)
const LOCAL_CHAIN_ID = 31337n; // Hardhat's local chain ID

// The frontend imports this file. It contains NO private keys.
const here = path.dirname(fileURLToPath(import.meta.url));
const EXPORT_FILE = path.resolve(
  here,
  "../../frontend/src/contracts/TicketResale.json",
);
const SNAPSHOT_FILE = path.resolve(here, "../.demo-snapshot.json");
const ARTIFACT_FILE = path.resolve(
  here,
  "../artifacts/contracts/TicketResale.sol/TicketResale.json",
);

const { ethers } = await network.create();

// ---------------- Safety check: local chain only ----------------
const { chainId } = await ethers.provider.getNetwork();
if (chainId !== LOCAL_CHAIN_ID) {
  throw new Error(
    `Refusing to deploy: chain ID is ${chainId}, expected local Hardhat chain ${LOCAL_CHAIN_ID}.`,
  );
}

const [organizer, buyer, secondBuyer, unauthorized] = await ethers.getSigners();
const ticketPrice = ethers.parseEther(TICKET_PRICE_ETH);

// ---------------- Deploy ----------------
console.log(`Deploying TicketResale for "${EVENT_NAME}"...`);
const tickets = await ethers.deployContract(
  "TicketResale",
  [EVENT_NAME, TICKET_COUNT],
  organizer,
);
await tickets.waitForDeployment();
const address = await tickets.getAddress();
const deploymentBlock = (await tickets.deploymentTransaction()!.wait())!
  .blockNumber;

// The 20% cap is a contract constant; confirm it matches the demo settings.
const maxResalePercent = await tickets.MAX_RESALE_PERCENT();
if (maxResalePercent !== EXPECTED_MAX_RESALE_PERCENT) {
  throw new Error(
    `Contract cap is ${maxResalePercent}%, expected ${EXPECTED_MAX_RESALE_PERCENT}%.`,
  );
}

// ---------------- Seed tickets ----------------
for (let i = 1; i <= TICKET_COUNT; i++) {
  const tx = await tickets.connect(organizer).createTicket(ticketPrice);
  await tx.wait();
  console.log(`  Created ticket #${i} at ${TICKET_PRICE_ETH} ETH`);
}

// ---------------- Export for the frontend ----------------
const artifact = JSON.parse(await readFile(ARTIFACT_FILE, "utf8"));

const exported = {
  contractName: "TicketResale",
  address,
  chainId: Number(chainId),
  rpcUrl: "http://127.0.0.1:8545",
  deploymentBlock,
  deployedAt: new Date().toISOString(),
  event: {
    name: EVENT_NAME,
    ticketCount: TICKET_COUNT,
    ticketPriceWei: ticketPrice.toString(), // string: JSON cannot hold bigint
    maxResalePercent: Number(maxResalePercent),
  },
  // Public addresses only, so the UI can label demo roles. No private keys.
  demoAccounts: {
    organizer: organizer.address,
    buyer: buyer.address,
    secondBuyer: secondBuyer.address,
    unauthorized: unauthorized.address,
  },
  abi: artifact.abi,
};

await mkdir(path.dirname(EXPORT_FILE), { recursive: true });
await writeFile(EXPORT_FILE, JSON.stringify(exported, null, 2) + "\n");

// ---------------- Snapshot for `npm run reset:local` ----------------
// Local-only file (gitignored); holds a node-side snapshot ID, no secrets.
const snapshotId: string = await ethers.provider.send("evm_snapshot", []);
await writeFile(
  SNAPSHOT_FILE,
  JSON.stringify({ snapshotId, address }, null, 2) + "\n",
);

// ---------------- Summary ----------------
const maxResale = await tickets.maxResalePrice(1);
console.log("\n=== Deployment complete (local Hardhat chain) ===");
console.log(`Contract address : ${address}`);
console.log(`Chain ID         : ${chainId}`);
console.log(`RPC URL          : http://127.0.0.1:8545`);
console.log(`Event            : ${await tickets.eventName()}`);
console.log(`Tickets          : ${await tickets.ticketCount()} x ${TICKET_PRICE_ETH} ETH`);
console.log(`Max resale price : ${ethers.formatEther(maxResale)} ETH (${maxResalePercent}% of original)`);
console.log("\nDemo accounts (Hardhat default test accounts, test ETH only):");
console.table({
  "Organizer (#0)": organizer.address,
  "Buyer (#1)": buyer.address,
  "Second buyer (#2)": secondBuyer.address,
  "Unauthorized (#3)": unauthorized.address,
});
console.log(`Frontend config written to: ${path.relative(process.cwd(), EXPORT_FILE)}`);
console.log("Private keys for these accounts are printed by `npm run chain`; never put them in frontend files.");
console.log("Reset demo state at any time with: npm run reset:local");
