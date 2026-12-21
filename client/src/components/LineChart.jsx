/**
 * FILE: client/src/components/LineChart.jsx
 *
 * WHAT:  A simple line chart over months, used for the net worth history.
 *
 * HOW:   One SVG. Points are spread evenly across the width (months you never opened are simply not
 *        there). The vertical scale runs from the lowest to the highest value (and includes zero, so a
 *        negative net worth is visible). A soft area under the line and a dot per month.
 *        With a single point only the dot is drawn, and the page explains the history builds up over time.
 *
 * PROPS: points [{ month: "2026-12", value }] oldest first   label  text for screen readers
 */
import { formatCompactINR } from '../lib/wealth.js';

const W = 600;
const H = 220;
const PAD = { top: 18, right: 34, bottom: 28, left: 64 }; // right is wide enough for the last month label (it is centred on the last point)
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (m) => `${SHORT[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;

export default function LineChart({ points, label = 'History' }) {
  if (points.length === 0) return null;
  const values = points.map((p) => p.value);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v) => PAD.top + innerH - ((v - lo) / span) * innerH;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const ticks = [hi, (hi + lo) / 2, lo];

  return (
    <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray="3 4" />
          <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className="axis-text">{formatCompactINR(t)}</text>
        </g>
      ))}
      {lo < 0 && <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="var(--muted)" strokeWidth="1" />}
      {points.length > 1 && <path d={area} fill="var(--primary)" opacity="0.1" />}
      {points.length > 1 && <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
      {points.map((p, i) => (
        <g key={p.month}>
          <circle cx={x(i)} cy={y(p.value)} r="4.5" fill="var(--primary)" stroke="var(--card-solid)" strokeWidth="2">
            <title>{`${monthLabel(p.month)}: ${formatCompactINR(p.value)}`}</title>
          </circle>
          {(points.length <= 8 || i % Math.ceil(points.length / 8) === 0 || i === points.length - 1) && (
            <text x={x(i)} y={H - 8} textAnchor="middle" className="axis-text">{monthLabel(p.month)}</text>
          )}
        </g>
      ))}
    </svg>
  );
}
