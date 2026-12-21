/**
 * FILE: client/src/components/PairBars.jsx
 *
 * WHAT:  A grouped bar chart: for each month two bars side by side, INCOME (green) and SPENT (indigo).
 *
 * HOW:   Plain divs. Each bar's height is its amount as a share of the biggest value shown, so the two
 *        series are drawn to the same scale. A month with no money at all shows only its label.
 *
 * PROPS: data  [{ month: "2026-12", incomePaise, spentPaise }] oldest first
 */
import { formatCompactINR } from '../lib/wealth.js';

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function PairBars({ data }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.incomePaise, d.spentPaise]));
  return (
    <div>
      <div className="pair-legend">
        <span><i className="dot income" /> Income</span>
        <span><i className="dot spent" /> Spent</span>
      </div>
      <div className="pair-bars" role="img" aria-label="Income and spending by month">
        {data.map((d) => (
          <div className="pair-col" key={d.month}>
            <div className="pair-pair">
              <div className="pair-bar income" style={{ height: `${(d.incomePaise / max) * 100}%` }} title={`Income ${formatCompactINR(d.incomePaise)}`} />
              <div className="pair-bar spent" style={{ height: `${(d.spentPaise / max) * 100}%` }} title={`Spent ${formatCompactINR(d.spentPaise)}`} />
            </div>
            <span className="muted small">{SHORT[Number(d.month.slice(5)) - 1]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
