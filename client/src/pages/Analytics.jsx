/**
 * FILE: client/src/pages/Analytics.jsx
 *
 * WHAT:  "Where does my money go?": for the last 1, 3, 6 or 12 months you see the total, the
 *        monthly average, how it compares with the same number of months before, a ring chart of
 *        spending by category, a month-by-month bar chart and your five biggest expenses.
 *
 * HOW IT WORKS:
 *   - One request (GET /api/analytics?months=6&includeTrips=0); all the maths is done by the
 *     server, so these numbers always match what Budgets and the expense list show.
 *   - "Include my share of trips" adds only YOUR part of shared trip expenses (what a trip cost
 *     you), never the whole group's bill, and never payments between friends.
 *   - `latest` makes sure a slow old answer cannot replace a newer one when you click quickly.
 *   - Spending MORE than before is shown in red and LESS in green, because for a spending
 *     tracker "up" is the thing to notice.
 *
 * CONNECTS TO: api.js -> server/routes/analytics.js; DonutChart, MonthBars, CategoryChip, CountUp.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import CategoryChip from '../components/CategoryChip.jsx';
import CountUp from '../components/CountUp.jsx';
import DonutChart from '../components/DonutChart.jsx';
import MonthBars from '../components/MonthBars.jsx';
import { CATEGORY_COLORS } from '../lib/categories.js';
import { prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';

const RANGES = [
  { months: 1, label: 'This month' },
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months' },
];

function ChangeText({ percent, months }) {
  if (percent === null) return <span className="muted small">No earlier spending to compare with</span>;
  const period = months === 1 ? 'last month' : `the previous ${months} months`;
  if (percent === 0) return <span className="muted small">Same as {period}</span>;
  return (
    <span className={`change ${percent > 0 ? 'up' : 'down'}`}>
      {percent > 0 ? '↑' : '↓'} {Math.abs(percent)}% <span className="muted small" style={{ fontWeight: 500 }}>vs {period}</span>
    </span>
  );
}

export default function Analytics() {
  const [months, setMonths] = useState(6);
  const [includeTrips, setIncludeTrips] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    api(`/analytics?months=${months}&includeTrips=${includeTrips ? 1 : 0}`)
      .then((d) => { if (id === latest.current) { setData(d); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); })
      .finally(() => { if (id === latest.current) setLoading(false); });
  }, [months, includeTrips]);

  const empty = data && data.totalPaise === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="muted">See where your money goes.</p>
        </div>
      </div>

      <div className="range-row">
        <div className="seg" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.months} aria-pressed={months === r.months} onClick={() => setMonths(r.months)}>{r.label}</button>
          ))}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={includeTrips} onChange={(e) => setIncludeTrips(e.target.checked)} />
          Include my share of trips
        </label>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && loading && <p className="muted center">Loading…</p>}

      {data && (
        <div style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 0.2s', display: 'grid', gap: 16 }}>
          <div className="stat-grid">
            <div className="card stat-card" style={{ '--tint': '#6366f1' }}>
              <span className="stat-icon">₹</span>
              <span className="stat-label">Total spent</span>
              <span className="stat-value"><CountUp to={data.totalPaise} format={formatINR} /></span>
              <ChangeText percent={data.changePercent} months={data.months} />
            </div>
            <div className="card stat-card" style={{ '--tint': '#0ea5e9' }}>
              <span className="stat-icon">∅</span>
              <span className="stat-label">Average per month</span>
              <span className="stat-value"><CountUp to={data.averagePerMonthPaise} format={formatINR} /></span>
              <span className="muted small">Over {data.months} month{data.months === 1 ? '' : 's'}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': CATEGORY_COLORS[data.biggestCategory] || '#64748b' }}>
              <span className="stat-icon">★</span>
              <span className="stat-label">Biggest category</span>
              <span className="stat-value" style={{ fontSize: 22 }}>{data.biggestCategory ?? '—'}</span>
              <span className="muted small">{data.byCategory[0] ? `${data.byCategory[0].percent}% of your spending` : 'Nothing spent yet'}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': '#10b981' }}>
              <span className="stat-icon">#</span>
              <span className="stat-label">Expenses</span>
              <span className="stat-value"><CountUp to={data.count} format={(n) => String(Math.round(n))} /></span>
              <span className="muted small">{includeTrips ? 'Personal and trip shares' : 'Personal expenses'}</span>
            </div>
          </div>

          {empty && (
            <div className="empty-state">
              <strong>No spending in this period.</strong>
              <p style={{ marginTop: 6 }}>Add some expenses, or choose a longer period{includeTrips ? '' : ', or include your share of trips'}.</p>
            </div>
          )}

          {!empty && (
            <>
              <div className="analytics-grid">
                <section className="card">
                  <h2 className="section-title">By category</h2>
                  <div className="ring-wrap">
                    <DonutChart data={data.byCategory} total={data.totalPaise} />
                    <div className="legend">
                      {data.byCategory.map((c) => (
                        <div className="legend-row" key={c.category}>
                          <span className="legend-dot" style={{ background: CATEGORY_COLORS[c.category] }} />
                          <span>{c.category}<span className="pct">{c.percent}%</span></span>
                          <strong className="num">{formatINR(c.paise)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="card">
                  <h2 className="section-title">Month by month</h2>
                  <MonthBars data={data.byMonth} />
                </section>
              </div>

              <section className="card">
                <h2 className="section-title">Biggest expenses</h2>
                {data.topExpenses.map((e, i) => (
                  <div className="top-row" key={`${e.date}-${e.name}-${i}`}>
                    <span className="top-rank">{i + 1}</span>
                    <div className="top-main">
                      <span className="expense-title" style={{ fontWeight: 600 }}>{e.name}</span>
                      <div className="row-meta">
                        <CategoryChip category={e.category} />
                        {e.source === 'trip' && <span className="chip chip-brand">Trip: {e.tripName}</span>}
                        <span className="muted small">{prettyDate(e.date)}</span>
                      </div>
                    </div>
                    <span className="amount">{formatINR(e.paise)}</span>
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
