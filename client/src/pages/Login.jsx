/**
 * FILE: client/src/pages/Login.jsx
 *
 * WHAT:  The sign-in page: Google button, then an email + password form.
 *
 * HOW IT'S BUILT:
 *   - Controlled inputs: each <input> shows a state value (value={email}) and updates it
 *     on every keystroke (onChange). React is the single source of truth for the form.
 *   - submit(): stops the browser's default page reload (e.preventDefault), calls
 *     login() from AuthContext, and on success navigates to where the user was heading.
 *   - Errors from the server (like "Invalid email or password.") arrive as error.message
 *     thanks to api.js, and we show them in red.
 *   - If a user who is ALREADY signed in opens /login, <Navigate> sends them onward.
 *   - location.state.from: when a signed-out user opens a private page, App.jsx sends
 *     them here and remembers that page, so after login they land on it.
 *
 * CONNECTS TO: AuthContext (login, loginWithGoogle), GoogleButton, AuthLayout.
 *              Calls POST /api/auth/login and /api/auth/google on the server.
 */
import { useCallback, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import AuthLayout from './AuthLayout.jsx';

export default function Login() {
  const { user, login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/app'; // where to go after login: the page they wanted, or the dashboard

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to see your expenses, trips and balances."
      footer={
        <>
          New to Settlr? <Link to="/register">Create an account</Link>
        </>
      }
    >
      <GoogleButton onCredential={onGoogle} onError={setError} />
      <div className="divider"><span>or</span></div>

      <form onSubmit={submit} noValidate>
        <label>
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </AuthLayout>
  );
}
