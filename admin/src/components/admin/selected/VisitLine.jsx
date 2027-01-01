"use client";

/**
 * Selected · Haarlem 30: visits to the business's personal page (client, 1 Jan 2027). Total, first and last visit over all its
 * links; visits through test links are shown apart. Counted once the page is on screen; reloads in the same tab within 30
 * minutes are one visit.
 */
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export function VisitLine({ visits, testId = "selected-visits" }) {
  const real = visits?.real;
  const test = visits?.test;
  if (!real?.count && !test?.count) return <p className="text-xs text-muted-fg" data-testid={testId}>Not visited yet</p>;
  return (
    <div className="text-xs text-muted-fg" data-testid={testId}>
      {real?.count > 0 && (
        <p>
          <span>Visits:</span> <span className="font-medium text-charcoal" data-testid={`${testId}-count`}>{real.count}</span>{" "}
          <span>· first</span> {fmt(real.first_at)} <span>· last</span> {fmt(real.last_at)}
        </p>
      )}
      {test?.count > 0 && <p className="text-amber-800"><span>Test visits:</span> {test.count} <span>· last</span> {fmt(test.last_at)}</p>}
    </div>
  );
}
