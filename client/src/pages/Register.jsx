/**
 * FILE: client/src/pages/Register.jsx   (REDESIGNED to match the new Login page)
 *
 * WHAT:  The create-account page (name, email, password, or Google).
 *
 * WHAT CHANGED: only the look. It no longer uses AuthLayout; it shares BrandPanel and
 *   GoogleSignIn with Login (components/AuthShowcase.jsx) and the styles in ../login.css.
 *   The logic is the same as before: register(), loginWithGoogle(), per-field server errors,
 *   and a redirect to the app (/app) after success.
 *
 * CONNECTS TO: AuthContext.register -> POST /api/auth/register (server/routes/auth.js).
 */
import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Logo from '../components/Logo.jsx';
import { BrandPanel, GoogleSignIn, Icon } from '../components/AuthShowcase.jsx';
import '../login.css';

function UserIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

export default function Register() {
  const { user, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({}); // per-field messages from the server
  const [busy, setBusy] = useState(false);

  const onGoogle = useCallback(
    async (credential) => {
      setError('');
      try {
        await loginWithGoogle(credential);
        navigate('/app', { replace: true });
      } catch (e) {
        setError(e.message);
      }
    },
    [loginWithGoogle, navigate],
  );

  if (user) return <Navigate to="/app" replace />;

  async function submit(e) {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      await register(name, email, password);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  // Small helper: the first error message for a field, shown in red
  const fieldError = (key) => fields[key]?.[0] && <span className="field-error">{fields[key][0]}</span>;

  return (
    <div className="lx-page">
      <BrandPanel />

      <main className="lx-panel">
        <div className="lx-form-wrap">
          <div className="lx-mobile-brand">
            <Logo size={38} />
            <span>Settlr</span>
          </div>

          <Link to="/" className="lx-back">← Back to home</Link>

          <div className="lx-head">
            <h1>Create your account</h1>
            <p>It takes less than a minute.</p>
          </div>

          <GoogleSignIn onCredential={onGoogle} onError={setError} />

          <div className="lx-or"><span>or sign up with email</span></div>

          <form onSubmit={submit} noValidate className="lx-form">
            <label className="lx-field">
              <span className="lx-label">Name</span>
              <span className="lx-input">
                <UserIcon />
                <input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </span>
              {fieldError('name')}
            </label>

            <label className="lx-field">
              <span className="lx-label">Email</span>
              <span className="lx-input">
                <Icon name="mail" />
                <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </span>
              {fieldError('email')}
            </label>

            <label className="lx-field">
              <span className="lx-label">Password</span>
              <span className="lx-input">
                <Icon name="lock" />
                <input
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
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
              {fieldError('password')}
            </label>

            {error && !Object.keys(fields).length && <p className="lx-error" role="alert">{error}</p>}

            <button className="lx-submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
          </form>

          <p className="lx-foot">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}