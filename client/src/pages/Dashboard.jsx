/**
 * FILE: client/src/pages/Dashboard.jsx   (REPLACES the Stage 5 placeholder)
 *
 * WHAT:  The home page after sign-in, now with REAL numbers from your account:
 *        a gradient greeting card with this month's spending, four stat cards, a 6-month
 *        chart, your five latest expenses, and "coming next" cards for trips and investing.
 *
 * HOW IT'S BUILT:
 *   - On load, one effect calls GET /api/personal-expenses/summary (server/routes/personal.js)
 *     and stores the answer in `data`. Until it arrives, the numbers show 0.
 *   - <CountUp> makes the money numbers count up smoothly when the data arrives.
 *   - The "Trip expenses" and "To be settled" cards use REAL trip numbers from GET /api/trips
 *     (totals across all your trips). That request is separate: if it fails, only those two
 *     cards fall back to zero; the personal-expense cards still work.
 *
 * CONNECTS TO: api.js, AuthContext (name), components CountUp / MonthBars / CategoryChip,
 *              pages/Trips.jsx and pages/Settlements.jsx (the cards link there).
 *   - NET WORTH and SAVED THIS MONTH (Drop 4) come from GET /api/networth and GET /api/income; each is
 *     fetched separately, so a failure in one never breaks the page.
 *   - BUDGET ALERTS: a card appears only when a budget this month is at 80% or more (or over).
 *     It comes from GET /api/budgets; like trips, a failure there never breaks the page.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import CategoryChip from '../components/CategoryChip.jsx';
import CountUp from '../components/CountUp.jsx';
import MonthBars from '../components/MonthBars.jsx';
import { prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [trips, setTrips] = useState(null); // { totals } from GET /api/trips
  const [alerts, setAlerts] = useState([]); // budgets at 80%+ this month (from GET /api/budgets)
  const [wealth, setWealth] = useState(null); // { netWorthPaise } from GET /api/networth
  const [income, setIncome] = useState(null); // this month's picture from GET /api/income
  const [error, setError] = useState('');

  useEffect(() => {
    api('/personal-expenses/summary')
      .then(setData)
      .catch((e) => setError(e.message));
    api('/trips')
      .then(setTrips)
      .catch(() => {}); // trips are optional on this page: the two trip cards just stay at zero
    api('/networth')
      .then(setWealth)
      .catch(() => {}); // like trips: a failure only leaves the card at zero
    api('/income')
      .then(setIncome)
      .catch(() => {});
    api('/budgets')
      .then((b) => setAlerts(b.budgets.filter((x) => x.status !== 'ok')))
      .catch(() => {}); // budget warnings are a bonus: if they fail the page is unaffected
  }, []);

  const totals = trips?.totals;
  const net = (totals?.youAreOwedPaise ?? 0) - (totals?.youOwePaise ?? 0); // + friends owe you, - you owe friends

  const firstName = user.name.split(' ')[0];

  return (
    <>
      <section className="hero-card">
        <div>
          <h1>Hi, {firstName}</h1>
          <p>Here is your money at a glance.</p>
        </div>
        <div className="hero-month">
          <div className="small" style={{ opacity: 0.85 }}>Spent this month</div>
          <div className="big"><CountUp to={data?.thisMonthPaise ?? 0} format={formatINR} /></div>
          <Link className="btn-light btn-link" style={{ marginTop: 10, display: 'inline-flex' }} to="/app/personal?new=1">＋ Add expense</Link>
        </div>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="stat-grid">
        <div className="card stat-card" style={{ '--tint': '#6366f1' }}>
          <span className="stat-icon">₹</span>
          <span className="stat-label">This month</span>
          <span className="stat-value"><CountUp to={data?.thisMonthPaise ?? 0} format={formatINR} /></span>
          <span className="muted small">Personal spending</span>
        </div>
        <div className="card stat-card" style={{ '--tint': '#0ea5e9' }}>
          <span className="stat-icon">Σ</span>
          <span className="stat-label">All-time personal</span>
          <span className="stat-value"><CountUp to={data?.allTimePaise ?? 0} format={formatINR} /></span>
          <span className="muted small">Every expense logged</span>
        </div>
        <Link to="/app/trips" className="card stat-card" style={{ '--tint': '#f59e0b', color: 'inherit' }}>
          <span className="stat-icon">✈</span>
          <span className="stat-label">Trip expenses</span>
          <span className="stat-value"><CountUp to={totals?.totalSpentPaise ?? 0} format={formatINR} /></span>
          <span className="muted small">{totals?.tripCount ? `Shared across ${totals.tripCount} trip${totals.tripCount === 1 ? '' : 's'}` : 'Shared with friends'}</span>
        </Link>
        <Link to="/app/settlements" className="card stat-card" style={{ '--tint': '#10b981', color: 'inherit' }}>
          <span className="stat-icon">⇄</span>
          <span className="stat-label">To be settled</span>
          <span className={`stat-value ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}`}><CountUp to={Math.abs(net)} format={formatINR} /></span>
          <span className="muted small">{net > 0 ? 'Friends owe you' : net < 0 ? 'You owe friends' : totals?.tripCount ? 'All settled up' : 'Who owes whom'}</span>
        </Link>
        <Link to="/app/investments?tab=networth" className="card stat-card" style={{ '--tint': '#8b5cf6', color: 'inherit' }}>
          <span className="stat-icon">◆</span>
          <span className="stat-label">Net worth</span>
          <span className={`stat-value ${(wealth?.netWorthPaise ?? 0) < 0 ? 'neg' : ''}`}>
            {(wealth?.netWorthPaise ?? 0) < 0 ? '-' : ''}<CountUp to={Math.abs(wealth?.netWorthPaise ?? 0)} format={formatINR} />
          </span>
          <span className="muted small">{wealth && (wealth.assetsPaise > 0 || wealth.liabilitiesPaise > 0) ? 'What you own minus what you owe' : 'Add your investments'}</span>
        </Link>
        <Link to="/app/income" className="card stat-card" style={{ '--tint': '#14b8a6', color: 'inherit' }}>
          <span className="stat-icon">⇩</span>
          <span className="stat-label">Saved this month</span>
          <span className={`stat-value ${(income?.savedPaise ?? 0) < 0 ? 'neg' : income?.totalPaise ? 'pos' : ''}`}>
            {(income?.savedPaise ?? 0) < 0 ? '-' : ''}<CountUp to={Math.abs(income?.savedPaise ?? 0)} format={formatINR} />
          </span>
          <span className="muted small">{income?.savingsRate === null || income === null ? 'Add your income' : `${income.savingsRate}% of your income`}</span>
        </Link>
      </div>

      {alerts.length > 0 && (
        <section className="card alert-card">
          <div className="card-head" style={{ marginBottom: 0 }}>
            <h2 className="section-title" style={{ margin: 0 }}>Budget alerts</h2>
            <Link to="/app/budgets" className="link-btn small">Manage budgets</Link>
          </div>
          {alerts.map((b) => (
            <div className="alert-row" key={b.key}>
              <span className={`alert-dot ${b.status}`} />
              <strong>{b.key}</strong>
              <span>
                {b.status === 'over'
                  ? `is over budget by ${formatINR(-b.remainingPaise)}`
                  : b.remainingPaise === 0 ? 'has reached its limit' : `is ${b.percent}% used, ${formatINR(b.remainingPaise)} left`}
              </span>
            </div>
          ))}
        </section>
      )}

      <div className="dash-grid">
        <section className="card">
          <h2 className="section-title">Spending: last 6 months</h2>
          {data ? <MonthBars data={data.byMonth} /> : <p className="muted">Loading…</p>}
        </section>

        <section className="card">
          <h2 className="section-title">Recent expenses</h2>
          {data && data.recent.length === 0 && (
            <p className="muted">
              No expenses yet. <Link to="/app/personal?new=1">Add your first one</Link>.
            </p>
          )}
          {data?.recent.map((e) => (
            <div className="recent-row" key={e.id}>
              <div>
                <strong>{e.name}</strong>
                <div className="row-meta">
                  <CategoryChip category={e.category} />
                  <span className="muted small">{prettyDate(e.date)}</span>
                </div>
              </div>
              <span className="amount">{formatINR(e.amountPaise)}</span>
            </div>
          ))}
        </section>
      </div>

      <div className="coming-grid">
        <Link to="/app/trips" className="card coming-card">
          <span className="stat-icon" style={{ '--tint': '#f59e0b' }}>✈</span>
          <strong>Trips with friends <span className="chip chip-green">Live</span></strong>
          <span className="muted small">Invite friends, add shared expenses and see who owes whom.</span>
        </Link>
        <Link to="/app/investments" className="card coming-card">
          <span className="stat-icon" style={{ '--tint': '#8b5cf6' }}>↗</span>
          <strong>Investments <span className="chip chip-green">Live</span></strong>
          <span className="muted small">Track funds, stocks, FDs and gold, with goals and net worth.</span>
        </Link>
      </div>
    </>
  );
}
