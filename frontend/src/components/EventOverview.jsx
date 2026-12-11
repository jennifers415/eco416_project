import heroImage from "../assets/festival-hero.jpg";
import { eth } from "../lib/contract.js";

function uniform(values) {
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0] : null;
}

function priceRange(values) {
  if (values.length === 0) return "—";
  const sorted = [...new Set(values)].sort((a, b) => (a < b ? -1 : 1));
  return sorted.length === 1 ? eth(sorted[0]) : `${eth(sorted[0])} – ${eth(sorted.at(-1))}`;
}

/** Hero banner with the event name and the key on-chain facts. */
export default function EventOverview({ state }) {
  const eventName = state?.eventName ?? "Loading event…";

  return (
    <section className="hero-wrap" id="top">
      <div className="hero">
        <img
          className="hero-img"
          src={heroImage}
          alt="Festival crowd in front of a brightly lit outdoor stage at night"
        />
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-content">
          <p className="hero-eyebrow">Demonstration event · Local test network</p>
          <h1 className="hero-title">{eventName}</h1>
          <p className="hero-sub">
            A fictional festival used to demonstrate fair ticket resale enforced by a smart
            contract. All payments use test ETH.
          </p>
        </div>
      </div>

      {state && <EventFacts state={state} />}
    </section>
  );
}

function EventFacts({ state }) {
  const { tickets, maxTickets, maxResalePercent, blockNumber } = state;
  const available = tickets.filter((t) => !t.isSold).length;
  const markup = Number(maxResalePercent) - 100;
  const cap = uniform(tickets.map((t) => t.maxResalePrice));

  return (
    <div className="facts-bar">
      <div className="fact">
        <span className="fact-label">Original ticket price</span>
        <span className="fact-value">{priceRange(tickets.map((t) => t.originalPrice))}</span>
        <span className="fact-note">Face value, paid to the organizer</span>
      </div>
      <div className="fact">
        <span className="fact-label">Tickets available</span>
        <span className="fact-value">
          {available} <span className="fact-of">of {tickets.length}</span>
        </span>
        <span className="fact-note">
          {tickets.length < Number(maxTickets)
            ? `${Number(maxTickets) - tickets.length} more can still be issued`
            : "All tickets issued"}
        </span>
      </div>
      <div className="fact fact-cap">
        <span className="fact-label">Resale price cap</span>
        <span className="fact-value">+{markup}% max</span>
        <span className="fact-note">
          {cap !== null ? `No resale above ${eth(cap)}` : `${maxResalePercent}% of face value`}
          {" "}· enforced by the contract
        </span>
      </div>
      <p className="facts-source">
        Live from the TicketResale contract · block #{blockNumber}
      </p>
    </div>
  );
}
