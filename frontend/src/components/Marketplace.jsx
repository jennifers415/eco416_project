import { eth, roleOf, sameAddress, shortAddress } from "../lib/contract.js";

/** Resale price relative to face value, e.g. "+20%" or "−20%" (one decimal max). */
function markupLabel(resale, original) {
  const bps = ((resale - original) * 10000n) / original; // basis points, integer maths
  const pct = Number(bps) / 100;
  const text = Number.isInteger(pct) ? String(Math.abs(pct)) : Math.abs(pct).toFixed(1);
  if (pct === 0) return "at face value";
  return `${pct > 0 ? "+" : "−"}${text}% vs face value`;
}

export default function Marketplace({ tickets, account, canTransact, busy, onBuyResale }) {
  const listed = tickets.filter((t) => t.isListed);

  return (
    <section className="panel panel-resale" aria-labelledby="resale-heading">
      <div className="panel-head">
        <div>
          <p className="kicker kicker-resale">Secondary market</p>
          <h2 id="resale-heading">Resale marketplace</h2>
        </div>
        <p className="panel-note">
          Fan-to-fan resale. Prices are capped at 120% of face value by the smart contract.
        </p>
      </div>

      {listed.length === 0 ? (
        <p className="empty">No tickets are listed for resale right now.</p>
      ) : (
        <ul className="listings">
          {listed.map((t) => {
            const own = sameAddress(t.owner, account);
            // Share of the cap used, for the protection meter (integer maths).
            const usedPct = Number((t.resalePrice * 100n) / t.maxResalePrice);
            return (
              <li key={t.id} className="listing listing-resale">
                <div className="listing-info">
                  <span className="listing-type">Resale ticket</span>
                  <span className="listing-meta">Ticket #{t.id.toString()}</span>
                </div>

                <div className="listing-seller">
                  <span className="field-label">Seller · verified owner</span>
                  <span>
                    <code title={t.owner}>{shortAddress(t.owner)}</code>
                    {roleOf(t.owner) && <span className="muted"> · {roleOf(t.owner)}</span>}
                    {own && <span className="you-label"> · you</span>}
                  </span>
                </div>

                <div className="listing-price">
                  <span className="price">{eth(t.resalePrice)}</span>
                  <span className="price-note">
                    Face value {eth(t.originalPrice)} · {markupLabel(t.resalePrice, t.originalPrice)}
                  </span>
                  <div className="cap-meter" aria-label={`Uses ${usedPct}% of the maximum allowed price`}>
                    <span style={{ width: `${Math.min(usedPct, 100)}%` }} />
                  </div>
                  <span className="price-note">Max allowed {eth(t.maxResalePrice)}</span>
                </div>

                <button
                  className={`btn ${own ? "btn-secondary" : "btn-primary"}`}
                  disabled={!canTransact || busy}
                  onClick={() => onBuyResale(t)}
                  title={own ? "Your own listing: the contract will reject this" : undefined}
                  aria-label={own ? undefined : `Buy resale ticket #${t.id} for ${eth(t.resalePrice)}`}
                >
                  {own ? "Your listing" : "Buy"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
