/**
 * FILE: client/src/pages/Login.jsx   (REDESIGNED)
 *
 * WHAT:  The sign-in page. Left: a large brand panel with a live-looking product preview.
 *        Right: a smaller, focused form with Google sign-in and email + password.
 *
 * WHAT CHANGED:
 *   - Login no longer uses AuthLayout (Register still does, so Register is untouched).
 *   - The layout is ~60 : 40 instead of 50 : 50, with the larger side on the brand panel.
 *   - All new styles live in ../login.css and are scoped with the "lx-" prefix, so they
 *     cannot affect any other page.
 *   - The sign-in logic (login, loginWithGoogle, redirect to `from`) is the same as before.
 *
 * GOOGLE:  If VITE_GOOGLE_CLIENT_ID is set in client/.env, the official Google button is
 *          shown. If it is not set, a styled Google button is still shown and, when clicked,
 *          explains what to add. Nothing breaks either way.
 */
import { useCallback, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import Logo from '../components/Logo.jsx';
import '../login.css';

const GOOGLE_ENABLED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

const FEATURES = [
  { icon: 'trip', title: 'Trips with friends', text: 'Share an invite code, everyone adds what they paid.' },
  { icon: 'split', title: 'Four ways to split', text: 'Equal, exact, percentage or shares.' },
  { icon: 'budget', title: 'Budgets & recurring', text: 'Category limits and bills that add themselves.' },
  { icon: 'chart', title: 'Investments & net worth', text: 'Funds, stocks, FDs and gold in one place.' },
];

const TRUST = ['Bcrypt-hashed passwords', 'httpOnly cookie sessions', 'Exact to the paisa'];

/* Small inline icons so we need no extra packages */
function Icon({ name }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'trip':
      return (<svg {...common}><path d="M2 16l20-8-6 14-4-6-6-0z" /><path d="M12 16l-1 5" /></svg>);
    case 'split':
      return (<svg {...common}><path d="M12 3v18" /><path d="M5 8h14" /><path d="M5 8l-2.5 6a3 3 0 0 0 5 0L5 8z" /><path d="M19 8l-2.5 6a3 3 0 0 0 5 0L19 8z" /></svg>);
    case 'budget':
      return (<svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 3v2M21 12h-2" /></svg>);
    case 'chart':
      return (<svg {...common}><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>);
    case 'mail':
      return (<svg {...common}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 8l9 6 9-6" /></svg>);
    case 'lock':
      return (<svg {...common}><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>);
    case 'eye':
      return (<svg {...common}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>);
    case 'eyeoff':
      return (<svg {...common}><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.5 6.5A16.5 16.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4-.9" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>);
    case 'check':
      return (<svg {...common} strokeWidth={2.4}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
    default:
      return null;
  }
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/* The product preview: a sample trip, clearly labelled as sample data */
function TripPreview() {
  const rows = [
    { name: 'Saiyam', tone: 'a', paid: '₹22,350', net: '+₹6,350', up: true },
    { name: 'Stuti', tone: 'b', paid: '₹12,850', net: '−₹3,150', up: false },
    { name: 'Krish', tone: 'c', paid: '₹12,800', net: '−₹3,200', up: false },
  ];
  return (
    <div className="lx-preview" aria-hidden="true">
      <div className="lx-card lx-trip">
        <div className="lx-trip-head">
          <div>
            <div className="lx-trip-title">Goa Trip</div>
            <div className="lx-trip-sub">3 friends · ₹48,000 total</div>
          </div>
          <span className="lx-tag">Sample</span>
        </div>
        <ul className="lx-rows">
          {rows.map((r) => (
            <li key={r.name}>
              <span className={`lx-avatar lx-tone-${r.tone}`}>{r.name[0]}</span>
              <span className="lx-row-name">
                {r.name}
                <small>paid {r.paid}</small>
              </span>
              <span className={r.up ? 'lx-net lx-up' : 'lx-net lx-down'}>{r.net}</span>
            </li>
          ))}
        </ul>
        <div className="lx-settle">
          <Icon name="check" />
          <span>Settle up: just <b>2 payments</b> clear everyone</span>
        </div>
      </div>

      <div className="lx-card lx-budget">
        <div className="lx-budget-top">
          <span>Food budget</span>
          <b>72%</b>
        </div>
        <div className="lx-bar"><i style={{ width: '72%' }} /></div>
        <div className="lx-budget-sub">₹7,200 of ₹10,000 this month</div>
      </div>
    </div>
  );
}

export default function Login() {
  const { user, login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/app'; // where to go after login: the page they wanted, or the dashboard

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onGoogle = useCallback(
    async (credential) => {
      setError('');
      try {
        await loginWithGoogle(credential);
        navigate(from, { replace: true });
      } catch (e) {
        setError(e.message);
      }
    },
    [loginWithGoogle, navigate, from],
  );

  if (user) return <Navigate to={from} replace />;

  async function submit(e) {
    e.preventDefault(); // do not reload the page
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lx-page">
      {/* ---------------- LEFT: brand panel (larger) ---------------- */}
      <aside className="lx-brand">
        <div className="lx-orb lx-orb-1" />
        <div className="lx-orb lx-orb-2" />
        <div className="lx-orb lx-orb-3" />
        <div className="lx-grid" />

        <div className="lx-brand-inner">
          <div className="lx-brand-row">
            <Logo />
            <div>
              <div className="lx-brand-name">Settlr</div>
              <div className="lx-brand-caption">EXPENSE MANAGER</div>
            </div>
          </div>

          <div className="lx-hero">
            <div className="lx-copy">
              <span className="lx-pill"><i /> Built for friends, trips and everyday money</span>
              <h2>
                Split bills. Settle up.
                <br />
                <span>Stay friends.</span>
              </h2>
              <p>
                Track your spending, split trips equally, by amount, by percentage or by shares, and see exactly who owes
                whom, from any device.
              </p>
            </div>
            <TripPreview />
          </div>

          <ul className="lx-features">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="lx-feat-icon"><Icon name={f.icon} /></span>
                <div>
                  <b>{f.title}</b>
                  <span>{f.text}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="lx-trust">
            {TRUST.map((t) => (
              <span key={t}><Icon name="check" />{t}</span>
            ))}
          </div>
        </div>
      </aside>

      {/* ---------------- RIGHT: sign-in form (smaller) ---------------- */}
      <main className="lx-panel">
        <div className="lx-form-wrap">
          <div className="lx-mobile-brand">
            <Logo size={38} />
            <span>Settlr</span>
          </div>

          <Link to="/" className="lx-back">← Back to home</Link>

          <div className="lx-head">
            <h1>Welcome back</h1>
            <p>Sign in to see your expenses, trips and balances.</p>
          </div>

          {GOOGLE_ENABLED ? (
            <div className="lx-google-official">
              <GoogleButton onCredential={onGoogle} onError={setError} />
            </div>
          ) : (
            <button
              type="button"
              className="lx-google"
              onClick={() => setError('Google sign-in is not set up yet. Add VITE_GOOGLE_CLIENT_ID to client/.env and restart the dev server.')}
            >
              <GoogleLogo />
              Continue with Google
            </button>
          )}

          <div className="lx-or"><span>or sign in with email</span></div>

          <form onSubmit={submit} noValidate className="lx-form">
            <label className="lx-field">
              <span className="lx-label">Email</span>
              <span className="lx-input">
                <Icon name="mail" />
                <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </span>
            </label>

            <label className="lx-field">
              <span className="lx-label">Password</span>
              <span className="lx-input">
                <Icon name="lock" />
                <input
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                />
                <button
                  type="button"
                  className="lx-eye"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showPw ? 'eyeoff' : 'eye'} />
                </button>
              </span>
            </label>

            {error && <p className="lx-error" role="alert">{error}</p>}

            <button className="lx-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>

          <p className="lx-foot">
            New to Settlr? <Link to="/register">Create an account</Link>
          </p>
        </div>
      </main>
    </div>
  );
}