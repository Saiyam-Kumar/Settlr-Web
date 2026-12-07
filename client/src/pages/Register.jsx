/**
 * FILE: client/src/pages/Register.jsx
 *
 * WHAT:  The create-account page (name, email, password, or Google).
 *
 * HOW IT'S BUILT: same pattern as Login.jsx, plus FIELD ERRORS.
 *   When the server rejects the form (400) it sends { message, fields }, e.g.
 *   fields.password = ['Use at least 8 characters']. api.js puts that on error.fields,
 *   and fieldError('password') shows it right under the matching input, in red.
 *   A general message (like "An account with this email already exists.") shows
 *   below the form instead.
 *
 * CONNECTS TO: AuthContext.register -> POST /api/auth/register (server/routes/auth.js).
 *              After success the server has already set the login cookie, so we go
 *              straight to the dashboard.
 */
import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import AuthLayout from './AuthLayout.jsx';

export default function Register() {
  const { user, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <AuthLayout
      title="Create your account"
      subtitle="It takes less than a minute."
      footer={
        <>
          Already have an account? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <GoogleButton onCredential={onGoogle} onError={setError} />
      <div className="divider"><span>or</span></div>

      <form onSubmit={submit} noValidate>
        <label>
          Name
          <input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          {fieldError('name')}
        </label>
        <label>
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          {fieldError('email')}
        </label>
        <label>
          Password
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
          {fieldError('password')}
        </label>
        {error && !Object.keys(fields).length && <p className="form-error" role="alert">{error}</p>}
        <button className="btn-primary btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  );
}
