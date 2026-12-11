import { eth, roleOf, shortAddress } from "../lib/contract.js";

export default function Credits({ account, credit, canTransact, busy, onWithdraw }) {
  const role = roleOf(account);

  return (
    <section className="panel panel-side" aria-labelledby="credits-heading">
      <p className="kicker">Your account</p>
      <h2 id="credits-heading">Payment credits</h2>

      {!account ? (
        <p className="empty">Connect your wallet to see your credited ETH.</p>
      ) : (
        <div className="proceeds">
          <span className="field-label">
            Withdrawable proceeds for {role ?? "this account"} · <code>{shortAddress(account)}</code>
          </span>
          {/* credit is null while this account's balance is still loading */}
          <span className="proceeds-amount">{credit === null ? "…" : eth(credit)}</span>
          <button
            className="btn btn-primary btn-block"
            disabled={!canTransact || busy || credit === null}
            onClick={onWithdraw}
          >
            Withdraw
          </button>
        </div>
      )}

      <p className="side-note">
        Ticket sales are credited here and held by the contract until you withdraw them. This
        is separate from your MetaMask wallet balance. Original sales credit the organizer;
        resales credit the seller.
      </p>
    </section>
  );
}
