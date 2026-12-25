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
import Logo from '../components/Logo.jsx';
import { BrandPanel, GoogleSignIn, Icon } from '../components/AuthShowcase.jsx';
import '../login.css';

export default function Login() {
  const { user, login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/'; // go back to the page you clicked, else the landing page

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
      <BrandPanel />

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

          <GoogleSignIn
            onCredential={onGoogle}
            onError={setError}
          />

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