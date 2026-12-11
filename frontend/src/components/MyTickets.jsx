import { useState } from "react";
import { formatEther, parseEther } from "ethers";
import { eth, sameAddress, shortAddress } from "../lib/contract.js";

// Preset prices make it quick to demo valid and invalid listings.
// All maths is integer wei, like in the contract.
const PRESETS = [
  { label: "−20%", valid: true, price: (t) => (t.originalPrice * 80n) / 100n },
  { label: "+10%", valid: true, price: (t) => (t.originalPrice * 110n) / 100n },
  { label: "+20% (cap)", valid: true, price: (t) => t.maxResalePrice },
  { label: "cap + 1 wei", valid: false, price: (t) => t.maxResalePrice + 1n },
  { label: "+50%", valid: false, price: (t) => (t.originalPrice * 150n) / 100n },
];

function parsePrice(text) {
  if (!text || !text.trim()) return { wei: null, error: null };
  try {
    return { wei: parseEther(text.trim()), error: null };
  } catch {
    return { wei: null, error: "Enter a number in ETH, e.g. 0.11" };
  }
}

function TicketRow({ t, account, eventName, canTransact, busy, onList, onCancel }) {
  const [input, setInput] = useState("");
  const { wei, error } = parsePrice(input);
  const aboveCap = wei !== null && wei > t.maxResalePrice;

  return (
    <li className={`eticket my-ticket ${t.isListed ? "is-listed" : ""}`}>
      {/* Left stub, like a printed ticket */}
      <div className="eticket-stub">
        <span className="eticket-brand">TicketChain</span>
        <span className="eticket-event">{eventName}</span>
        <span className="ticket-id">Ticket #{t.id.toString()}</span>
        <span className="eticket-type">Face-value ticket</span>
      </div>

      <div className="eticket-body">
        <div className="eticket-top">
          <div className="eticket-owner">
            <span className="field-label">Owner · verified on-chain</span>
            <span className="eticket-owner-value">
              You <code title={account}>{shortAddress(account)}</code>
            </span>
          </div>
          {t.isListed ? (
            <span className="status status-listed">Listed at {eth(t.resalePrice)}</span>
          ) : (
            <span className="status status-idle">Not listed</span>
          )}
        </div>

        <dl className="facts">
          <div><dt>Original price</dt><dd>{eth(t.originalPrice)}</dd></div>
          <div><dt>Maximum resale price</dt><dd>{eth(t.maxResalePrice)}</dd></div>
        </dl>

        <div className="resale">
          <div className="resale-head">
            <span className="field-label">{t.isListed ? "Change your listing" : "Resell this ticket"}</span>
            <div className="presets" role="group" aria-label="Quick prices">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`preset ${p.valid ? "" : "preset-invalid"}`}
                  onClick={() => setInput(formatEther(p.price(t)))}
                  title={p.valid ? "Allowed by the cap" : "Exceeds the cap: the contract will reject it"}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <form
            className="list-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (wei !== null && (await onList(t, wei))) setInput("");
            }}
          >
            <label className={`input-wrap ${aboveCap ? "input-over" : ""}`}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Resale price"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label={`Resale price for ticket ${t.id}`}
              />
              <span className="unit">ETH</span>
            </label>
            <button className="btn btn-primary" disabled={!canTransact || busy || wei === null}>
              {t.isListed ? "Update listing" : "List for resale"}
            </button>
            {t.isListed && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!canTransact || busy}
                onClick={() => onCancel(t)}
              >
                Cancel listing
              </button>
            )}
          </form>

          {error && <p className="hint hint-bad">{error}</p>}
          {aboveCap && (
            <p className="hint hint-warn">
              {eth(wei)} is above the cap of {eth(t.maxResalePrice)}. You can still submit it: the
              smart contract will reject the listing.
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

export default function MyTickets({ tickets, account, organizer, eventName, ...actions }) {
  const head = (
    <div className="panel-head">
      <div>
        <p className="kicker">Your wallet</p>
        <h2 id="my-tickets-heading">My tickets</h2>
      </div>
      <p className="panel-note">Tickets owned by the connected account.</p>
    </div>
  );

  if (!account) {
    return (
      <section className="panel" aria-labelledby="my-tickets-heading">
        {head}
        <p className="empty">Connect your wallet to see the tickets you own.</p>
      </section>
    );
  }

  const mine = tickets.filter((t) => t.isSold && sameAddress(t.owner, account));

  return (
    <section className="panel" aria-labelledby="my-tickets-heading">
      {head}
      {mine.length === 0 ? (
        <p className="empty">
          {sameAddress(account, organizer)
            ? "The organizer's unsold tickets are shown under Available tickets."
            : "You don't own any tickets yet."}
        </p>
      ) : (
        <ul className="etickets">
          {mine.map((t) => (
            <TicketRow key={t.id} t={t} account={account} eventName={eventName} {...actions} />
          ))}
        </ul>
      )}
    </section>
  );
}
