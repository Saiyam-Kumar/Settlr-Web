/**
 * FILE: client/src/components/MonthBars.jsx
 *
 * WHAT:  A bar chart of spending per month, drawn with plain HTML and CSS. No chart
 *        library, so it is tiny, fast and scales to any screen.
 *
 * HOW:   `data` is [{ month: '2026-12', paise: 1050000 }, ...]. The tallest month is
 *        100% high and the others are scaled against it. The CSS animation "grow" makes
 *        the bars rise when the chart appears. Hovering a bar shows the exact amount (title).
 */
import { monthLabel } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';

export default function MonthBars({ data }) {
  const max = Math.max(1, ...data.map((d) => d.paise));
  return (
    <div className="bars" role="img" aria-label="Spending per month">
      {data.map((d, i) => (
        <div className="bar-col" key={d.month} title={`${monthLabel(d.month)}: ${formatINR(d.paise)}`}>
          <span className="bar-value">{d.paise ? formatINR(d.paise).replace(/\.00$/, '') : ''}</span>
          <div className="bar" style={{ height: `${Math.max(d.paise ? 4 : 0, (d.paise / max) * 100)}%`, animationDelay: `${i * 70}ms` }} />
          <span className="bar-label">{monthLabel(d.month).split(' ')[0]}</span>
        </div>
      ))}
    </div>
  );
}
