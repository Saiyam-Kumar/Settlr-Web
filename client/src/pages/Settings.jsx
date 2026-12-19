/**
 * FILE: client/src/pages/Settings.jsx
 *
 * WHAT:  Your account in one place:
 *   PROFILE      change your name (your email is shown but cannot be changed)
 *   APPEARANCE   light or dark; remembered on THIS device
 *   PASSWORD     change it (needs the current one). Hidden for accounts that only use Google
 *   YOUR DATA    download a full backup (JSON), or just your personal expenses (CSV)
 *
 * HOW IT WORKS:
 *   - The page loads GET /api/account, which also says whether you have a password and/or Google.
 *   - Saving the name updates the signed-in user in AuthContext, so the sidebar changes at once.
 *   - Theme uses theme.js; applyTheme() also announces the change so the sidebar button follows.
 *   - The backup is a plain link to /api/account/export. The browser sends the login cookie and
 *     downloads the file; the server decides what goes in it (only YOUR data).
 *
 * NOT HERE (on purpose): restoring a backup and deleting your account. Both can destroy data,
 * so they will get their own careful screens later rather than a quick button.
 *
 * CONNECTS TO: api.js -> server/routes/account.js; AuthContext (updateUser); theme.js; Toast.
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Avatar from '../components/Avatar.jsx';
import { useToast } from '../components/Toast.jsx';
import { applyTheme, getTheme } from '../theme.js';

export default function Settings() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [account, setAccount] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState(user?.name ?? '');
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [theme, setTheme] = useState(getTheme);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwErrors, setPwErrors] = useState({});
  const [pwMessage, setPwMessage] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    api('/account').then(setAccount).catch((e) => setLoadError(e.message));
  }, []);

  // The sidebar button can change the theme too: keep this page's highlighted choice in step
  useEffect(() => {
    const follow = (e) => setTheme(e.detail);
    window.addEventListener('settlr-theme', follow);
    return () => window.removeEventListener('settlr-theme', follow);
  }, []);

  async function saveName(e) {
    e.preventDefault();
    if (!name.trim()) return setNameError('Enter your name');
    setSavingName(true);
    setNameError('');
    try {
      const res = await api('/account/profile', { method: 'PATCH', body: { name: name.trim() } });
      updateUser(res.user);
      setName(res.user.name);
      toast('Name updated', { kind: 'success' });
    } catch (err) {
      setNameError(err.fields?.name?.[0] || err.message);
    } finally {
      setSavingName(false);
    }
  }

  function chooseTheme(value) {
    setTheme(value);
    applyTheme(value);
  }

  async function savePassword(e) {
    e.preventDefault();
    const errors = {};
    if (!current) errors.currentPassword = 'Enter your current password';
    if (next.length < 8) errors.newPassword = 'Use at least 8 characters';
    else if (next !== confirm) errors.confirm = 'The two passwords do not match';
    setPwErrors(errors);
    setPwMessage('');
    if (Object.keys(errors).length) return;

    setSavingPw(true);
    try {
      await api('/account/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setCurrent(''); setNext(''); setConfirm('');
      toast('Password changed', { kind: 'success' });
    } catch (err) {
      setPwErrors({ currentPassword: err.fields?.currentPassword?.[0], newPassword: err.fields?.newPassword?.[0] });
      setPwMessage(err.fields && Object.keys(err.fields).length ? '' : err.message);
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="muted">Your profile, appearance and data.</p>
        </div>
      </div>

      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      <div className="settings-stack">
        <section className="card settings-card">
          <h2>Profile</h2>
          <div className="profile-line">
            <Avatar name={user?.name ?? '?'} size={56} />
            <div>
              <strong>{user?.name}</strong>
              <div className="muted small">{user?.email}</div>
              {account && <div className="muted small">Signs in with {[account.hasPassword && 'email and password', account.hasGoogle && 'Google'].filter(Boolean).join(' and ')}</div>}
            </div>
          </div>
          <form className="form-grid" onSubmit={saveName} noValidate>
            <label>
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
              {nameError && <span className="field-error">{nameError}</span>}
            </label>
            <div className="form-actions">
              <button className="btn-primary" disabled={savingName || name.trim() === user?.name}>{savingName ? 'Saving…' : 'Save name'}</button>
            </div>
          </form>
          <p className="muted small">Friends see this name in shared trips that you join. Names already shown inside existing trips stay as they were.</p>
        </section>

        <section className="card settings-card">
          <h2>Appearance</h2>
          <div className="theme-choices">
            {['light', 'dark'].map((t) => (
              <button key={t} className="theme-choice" aria-pressed={theme === t} onClick={() => chooseTheme(t)}>
                <span className={`theme-swatch ${t}`} />
                {t === 'light' ? '☀ Light' : '☾ Dark'}
              </button>
            ))}
          </div>
          <p className="muted small">Remembered on this device.</p>
        </section>

        <section className="card settings-card">
          <h2>Password</h2>
          {account && !account.hasPassword && (
            <p className="muted">You sign in with Google, so there is no Settlr password to change.</p>
          )}
          {account?.hasPassword && (
            <form className="form-grid" onSubmit={savePassword} noValidate>
              <label>
                Current password
                <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
                {pwErrors.currentPassword && <span className="field-error">{pwErrors.currentPassword}</span>}
              </label>
              <div className="form-row">
                <label>
                  New password
                  <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
                  {pwErrors.newPassword && <span className="field-error">{pwErrors.newPassword}</span>}
                </label>
                <label>
                  Repeat new password
                  <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
                  {pwErrors.confirm && <span className="field-error">{pwErrors.confirm}</span>}
                </label>
              </div>
              {pwMessage && <p className="form-error" role="alert">{pwMessage}</p>}
              <div className="form-actions">
                <button className="btn-primary" disabled={savingPw}>{savingPw ? 'Saving…' : 'Change password'}</button>
              </div>
              <p className="muted small">Use at least 8 characters. Devices that are already signed in stay signed in until they expire.</p>
            </form>
          )}
        </section>

        <section className="card settings-card">
          <h2>Your data</h2>
          <p className="muted">
            Download everything Settlr holds about you: personal expenses, budgets, recurring rules and your trips with who paid what. It is a readable file you can keep as a backup. Amounts are in paise (100 paise = ₹1).
          </p>
          <div className="data-actions">
            <a className="btn-primary btn-link" href="/api/account/export" download>⇩ Download full backup (JSON)</a>
            <a className="btn-secondary btn-link" href="/api/personal-expenses/export.csv" download>⇩ Personal expenses (CSV)</a>
          </div>
          <p className="muted small">The backup only contains your own data. Other people appear only by the names you already see in your trips.</p>
        </section>
      </div>
    </>
  );
}
