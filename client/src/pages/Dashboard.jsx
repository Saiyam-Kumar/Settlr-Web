/**
 * FILE: client/src/pages/Dashboard.jsx
 *
 * WHAT:  The home page after sign-in. For now: a greeting, four empty stat cards and a
 *        "what is coming" roadmap list. In Stage 7 the cards fill with real numbers and
 *        a spending chart appears.
 *
 * HOW IT'S BUILT:
 *   - useAuth() gives us the signed-in user, so we can greet them by first name.
 *   - STATS is an array we loop over, to avoid repeating the same card four times.
 *   - The roadmap shows plainly what each future page will do.
 *
 * CONNECTS TO: AuthContext. Shown inside AppLayout's <Outlet />.
 */
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

const STATS = [
  { label: 'This month', note: 'Personal spending' },
  { label: 'All-time personal', note: 'Every expense logged' },
  { label: 'Trip expenses', note: 'Across all trips' },
  { label: 'To be settled', note: 'Who owes whom' },
];

const ROADMAP = [
  { to: '/personal', title: 'Personal Expenses', text: 'Add, search, filter and export what you spend.' },
  { to: '/trips', title: 'My Trips', text: 'Create trips, invite friends and share expenses.' },
  { to: '/settlements', title: 'Settlements', text: 'See who owes whom and mark payments as done.' },
  { to: '/budgets', title: 'Budgets', text: 'Monthly limits and expenses that repeat automatically.' },
];

export default function Dashboard() {
  const { user } = useAuth();
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Hi, {user.name.split(' ')[0]}</h1>
          <p className="muted">Your money, at a glance.</p>
        </div>
      </div>

      <div className="stat-grid">
        {STATS.map((s) => (
          <div className="card stat-card" key={s.label}>
            <span className="stat-label">{s.label}</span>
            <span className="stat-value">₹0.00</span>
            <span className="muted small">{s.note}</span>
          </div>
        ))}
      </div>

      <section className="card">
        <h2 className="section-title">What you can do in Settlr</h2>
        <div className="roadmap">
          {ROADMAP.map((r) => (
            <Link to={r.to} className="roadmap-item" key={r.to}>
              <strong>{r.title}</strong>
              <span className="muted small">{r.text}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}