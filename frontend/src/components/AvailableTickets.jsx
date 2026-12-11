import { eth, sameAddress } from "../lib/contract.js";

export default function AvailableTickets({ tickets, organizer, account, canTransact, busy, onBuy }) {
  const available = tickets.filter((t) => !t.isSold);
  const isOrganizer = sameAddress(account, organizer);

  return (
    <section className="panel" aria-labelledby="available-heading">
      <div className="panel-head">
        <div>
          <p className="kicker">Original sale</p>
          <h2 id="available-heading">Available tickets</h2>
        </div>
        <p className="panel-note">Sold directly by the organizer at face value.</p>
      </div>

      {isOrganizer && (
        <p className="notice notice-warn">
          You are connected as the organizer. The contract does not allow the organizer to buy
          tickets; try it to see the rejection.
        </p>
      )}

      {available.length === 0 ? (
        <p className="empty">All tickets have been sold. Check the resale marketplace.</p>
      ) : (
        <ul className="listings">
          {available.map((t) => (
            <li key={t.id} className="listing">
              <div className="listing-info">
                <span className="listing-type">Face-value ticket</span>
                <span className="listing-meta">Ticket #{t.id.toString()} · Sold by organizer</span>
              </div>
              <div className="listing-price">
                <span className="price">{eth(t.originalPrice)}</span>
              </div>
              <button
                className="btn btn-primary"
                disabled={!canTransact || busy}
                onClick={() => onBuy(t)}
                aria-label={`Buy ticket #${t.id} for ${eth(t.originalPrice)}`}
              >
                Buy
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
