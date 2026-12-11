/** Static explanation of the resale rule (the rule itself lives in the contract). */
export default function PriceProtection({ maxResalePercent }) {
  const markup = Number(maxResalePercent) - 100;
  return (
    <section className="panel panel-side panel-protect" aria-labelledby="protect-heading">
      <p className="kicker">Price protection</p>
      <h2 id="protect-heading">How resale is capped</h2>
      <ol className="steps">
        <li>Tickets are first sold by the organizer at face value.</li>
        <li>
          Owners may resell for at most {maxResalePercent.toString()}% of face value (+{markup}%), on
          every resale, not just the first.
        </li>
        <li>
          The smart contract rejects any higher price. This website cannot override it.
        </li>
      </ol>
    </section>
  );
}
