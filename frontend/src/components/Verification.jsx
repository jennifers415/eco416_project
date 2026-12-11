import { deployment, eth, roleOf, sameAddress, shortAddress } from "../lib/contract.js";

function status(t) {
  if (!t.isSold) return "Available";
  if (t.isListed) return `Listed · ${eth(t.resalePrice)}`;
  return "Owned";
}

/** Collapsible technical details: contract, network and the full ticket ledger. */
export default function Verification({ state, account }) {
  const { tickets, organizer, maxResalePercent, blockNumber } = state;

  return (
    <details className="ledger verification">
      <summary>
        <span className="verification-title">On-chain verification</span>
        <span className="verification-sub">Contract, network and full ticket ledger</span>
      </summary>

      <dl className="tech-grid">
        <div><dt>Contract</dt><dd><code className="break">{deployment.address}</code></dd></div>
        <div><dt>Network</dt><dd>Hardhat Local · chain {deployment.chainId}</dd></div>
        <div><dt>RPC endpoint</dt><dd><code>{deployment.rpcUrl}</code></dd></div>
        <div><dt>Latest block read</dt><dd>#{blockNumber}</dd></div>
        <div><dt>Organizer</dt><dd><code className="break">{organizer}</code></dd></div>
        <div><dt>Resale rule</dt><dd><code>MAX_RESALE_PERCENT = {maxResalePercent.toString()}</code></dd></div>
      </dl>

      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>ID</th><th>Original price</th><th>Owner</th><th>Status</th></tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id} className={sameAddress(t.owner, account) ? "row-mine" : ""}>
                <td>#{t.id.toString()}</td>
                <td>{eth(t.originalPrice)}</td>
                <td>
                  <code title={t.owner}>{shortAddress(t.owner)}</code>
                  {roleOf(t.owner) && <span className="muted"> ({roleOf(t.owner)})</span>}
                  {sameAddress(t.owner, account) && <span className="you-label"> · you</span>}
                </td>
                <td>{status(t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
