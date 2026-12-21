/**
 * FILE: client/src/components/DonutChart.jsx
 *
 * WHAT:  A ring chart of spending by category, with the total in the middle.
 *
 * HOW:   One SVG circle per category, all drawn on top of each other. A circle whose radius is
 *        100 / (2 * PI) has a circumference of exactly 100, so a stroke-dasharray of "30 70"
 *        draws a 30% arc. stroke-dashoffset moves each arc to start where the last one ended.
 *        The ring is turned -90 degrees so it starts at the top.
 *
 * PROPS: data   [{ category, paise }] already sorted (for other kinds of slices, pass `getKey`/`getValue`)
 *        total  total paise (the shares are worked out from the real amounts, not rounded percents)
 *        label  the text under the total, e.g. "spent"
 *        getColor (item) => colour. Defaults to the expense-category colour; the portfolio passes its own
 *        getKey / getValue  how to read the slice name and amount from an item (defaults: category, paise)
 *        (Do not name a prop valueOf or toString: every object already has those, so a default would never apply.)
 */
import { CATEGORY_COLORS } from '../lib/categories.js';
import { formatINR } from '../lib/money.js';

const RADIUS = 100 / (2 * Math.PI);

export default function DonutChart({ data, total, label = 'spent', getColor, getKey = (d) => d.category, getValue = (d) => d.paise }) {
  let used = 0;
  return (
    <div className="ring">
      <svg viewBox="0 0 42 42" role="img" aria-label="Spending by category">
        <circle cx="21" cy="21" r={RADIUS} fill="none" stroke="var(--chip)" strokeWidth="5" />
        {data.map((d) => {
          const share = total ? (getValue(d) / total) * 100 : 0;
          const arc = (
            <circle
              key={getKey(d)}
              cx="21"
              cy="21"
              r={RADIUS}
              fill="none"
              stroke={(getColor ? getColor(d) : CATEGORY_COLORS[d.category]) || '#64748B'}
              strokeWidth="5"
              strokeDasharray={`${Math.max(share - 0.4, 0)} ${100 - Math.max(share - 0.4, 0)}`}
              strokeDashoffset={-used}
              transform="rotate(-90 21 21)"
            />
          );
          used += share;
          return arc;
        })}
      </svg>
      <div className="ring-center">
        <strong>{formatINR(total).replace(/\.00$/, '')}</strong>
        <span className="muted small">{label}</span>
      </div>
    </div>
  );
}
