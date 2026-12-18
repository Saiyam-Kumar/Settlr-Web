/**
 * FILE: client/src/pages/Trips.jsx
 *
 * WHAT:  "My Trips": every trip you are in, as cards showing the total spent and YOUR balance
 *        (what you are owed, or what you owe). Two buttons: start a new trip, or join a
 *        friend's trip with an invite code.
 *
 * HOW IT WORKS:
 *   - One request (GET /api/trips) returns the trips AND the totals for the four stat cards.
 *   - NEW TRIP: a one-field dialog; on success we jump straight into the new trip.
 *   - JOIN: two steps. (1) you type the 8-character code and we PREVIEW the trip (its name,
 *     how many people). (2) if a friend already added you by name ("Kabir"), you may pick that
 *     name so you keep your history, or join as a new person. Then POST /trips/join.
 *   - INVITE LINKS: /app/trips?join=K7MPX2QA opens the join dialog with the code filled in and
 *     previewed. (App.jsx keeps the ?join=... part through the sign-in screen.)
 *
 * CONNECTS TO: api.js -> server/routes/trips.js; Modal, Avatar, Toast; opens pages/TripDetail.jsx.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import CountUp from '../components/CountUp.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { formatINR } from '../lib/money.js';

/** What to show for "my balance in this trip" */
function BalancePill({ paise }) {
  if (paise > 0) return <span className="balance-pill owed">You’re owed {formatINR(paise)}</span>;
  if (paise < 0) return <span className="balance-pill owes">You owe {formatINR(-paise)}</span>;
  return <span className="balance-pill even">All settled</span>;
}

// ---------------------------------------------------------------------------
function NewTripModal({ onClose }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return setError('Enter a trip name');
    setBusy(true);
    setError('');
    try {
      const { trip } = await api('/trips', { method: 'POST', body: { name: name.trim() } });
      toast('Trip created. Share the invite code with your friends.', { kind: 'success' });
      navigate(`/app/trips/${trip.id}`);
    } catch (err) {
      setError(err.fields?.name?.[0] || err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="New trip" onClose={onClose}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <label>
          Trip name
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Goa 2026, Flat expenses" maxLength={60} />
        </label>
        <p className="muted small">You will get an invite code to share with your friends. You can also add friends by name, even if they do not have an account yet.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create trip'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
function JoinModal({ initialCode, onClose }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState(null);
  const [claim, setClaim] = useState(''); // '' = join as a new person
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const find = useCallback(async (text) => {
    setBusy(true);
    setError('');
    try {
      setPreview(await api('/trips/preview', { method: 'POST', body: { code: text } }));
    } catch (err) {
      setPreview(null);
      setError(err.fields?.code?.[0] || err.message);
    } finally {
      setBusy(false);
    }
  }, []);

  // Arrived through an invite link: look the trip up straight away
  useEffect(() => {
    if (initialCode.replace(/[^A-Za-z0-9]/g, '').length === 8) find(initialCode.toUpperCase());
  }, [initialCode, find]);

  async function join() {
    setBusy(true);
    setError('');
    try {
      const body = { code: cleanCode, ...(claim ? { claimMemberId: claim } : {}) };
      const res = await api('/trips/join', { method: 'POST', body });
      toast(res.alreadyMember ? 'You are already in this trip.' : `You joined ${res.trip.name}`, { kind: 'success' });
      navigate(`/app/trips/${res.trip.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Join a trip" onClose={onClose}>
      <div className="form-grid">
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); find(cleanCode); }} noValidate>
          <label>
            Invite code
            <input
              className="code-input"
              autoFocus
              value={code}
              onChange={(e) => { setCode(e.target.value); setPreview(null); setError(''); }}
              placeholder="K7MP X2QA"
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
          {!preview && (
            <button className="btn-primary" disabled={busy || cleanCode.length !== 8}>{busy ? 'Looking…' : 'Find trip'}</button>
          )}
        </form>

        {preview && (
          <>
            <div className="found-trip">
              <strong>{preview.name}</strong>
              <span className="muted small">{preview.memberCount} {preview.memberCount === 1 ? 'person' : 'people'} so far</span>
            </div>

            {preview.alreadyMember ? (
              <p className="muted">You are already part of this trip.</p>
            ) : (
              preview.unclaimed.length > 0 && (
                <div className="claim-list" role="radiogroup" aria-label="Who are you?">
                  <span className="stat-label">Did a friend already add you?</span>
                  <label className="claim-option">
                    <input type="radio" name="claim" checked={claim === ''} onChange={() => setClaim('')} />
                    No, I’m new here
                  </label>
                  {preview.unclaimed.map((m) => (
                    <label className="claim-option" key={m.id}>
                      <input type="radio" name="claim" checked={claim === m.id} onChange={() => setClaim(m.id)} />
                      <Avatar name={m.name} size={24} /> I’m {m.name}
                    </label>
                  ))}
                </div>
              )
            )}
            <button className="btn-primary" onClick={join} disabled={busy}>
              {busy ? 'Joining…' : preview.alreadyMember ? 'Open trip' : 'Join trip'}
            </button>
          </>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
export default function Trips() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // null | 'new' | 'join'
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    api('/trips')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  // ?new=1 opens "New trip"; ?join=CODE opens "Join" with the code filled in
  useEffect(() => {
    if (searchParams.get('new')) setDialog('new');
    const code = searchParams.get('join');
    if (code) {
      setJoinCode(code);
      setDialog('join');
    }
    if (searchParams.get('new') || code) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const totals = data?.totals;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">My Trips</h1>
          <p className="muted">Share expenses with friends and settle up in the fewest payments.</p>
        </div>
        <div className="head-actions">
          <button className="btn-secondary" onClick={() => { setJoinCode(''); setDialog('join'); }}>Join with code</button>
          <button className="btn-primary" onClick={() => setDialog('new')}>＋ New trip</button>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card stat-card" style={{ '--tint': '#f59e0b' }}>
          <span className="stat-icon">✈</span>
          <span className="stat-label">Trips</span>
          <span className="stat-value"><CountUp to={totals?.tripCount ?? 0} format={(n) => String(Math.round(n))} /></span>
          <span className="muted small">You are part of</span>
        </div>
        <div className="card stat-card" style={{ '--tint': '#6366f1' }}>
          <span className="stat-icon">Σ</span>
          <span className="stat-label">Total spent together</span>
          <span className="stat-value"><CountUp to={totals?.totalSpentPaise ?? 0} format={formatINR} /></span>
          <span className="muted small">Across all trips</span>
        </div>
        <div className="card stat-card" style={{ '--tint': '#10b981' }}>
          <span className="stat-icon">↓</span>
          <span className="stat-label">You are owed</span>
          <span className="stat-value pos"><CountUp to={totals?.youAreOwedPaise ?? 0} format={formatINR} /></span>
          <span className="muted small">From friends</span>
        </div>
        <div className="card stat-card" style={{ '--tint': '#ef4444' }}>
          <span className="stat-icon">↑</span>
          <span className="stat-label">You owe</span>
          <span className="stat-value neg"><CountUp to={totals?.youOwePaise ?? 0} format={formatINR} /></span>
          <span className="muted small">To friends</span>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p className="muted center">Loading…</p>}

      {data && data.trips.length === 0 && (
        <div className="empty-state">
          <strong>No trips yet.</strong>
          <p style={{ marginTop: 6 }}>Start one and invite your friends, or join a friend’s trip with their code.</p>
        </div>
      )}

      <section className="trip-grid">
        {data?.trips.map((t) => (
          <Link key={t.id} to={`/app/trips/${t.id}`} className="card trip-card">
            <div className="trip-card-head">
              <div>
                <h3>{t.name}</h3>
                <span className="muted small">{t.memberCount} {t.memberCount === 1 ? 'person' : 'people'} · {t.expenseCount} expense{t.expenseCount === 1 ? '' : 's'}</span>
              </div>
              {t.isOwner && <span className="chip chip-brand">Owner</span>}
            </div>
            <div className="avatar-stack" aria-label="Members">
              {t.members.slice(0, 5).map((m) => <Avatar key={m.id} name={m.name} />)}
              {t.memberCount > 5 && <span className="avatar avatar-more" style={{ '--size': '34px' }}>+{t.memberCount - 5}</span>}
            </div>
            <div className="trip-card-foot">
              <div className="trip-total">
                <span className="muted small">Total spent</span>
                <strong>{formatINR(t.totalPaise)}</strong>
              </div>
              <BalancePill paise={t.myBalancePaise} />
            </div>
          </Link>
        ))}
      </section>

      {dialog === 'new' && <NewTripModal onClose={() => setDialog(null)} />}
      {dialog === 'join' && <JoinModal initialCode={joinCode} onClose={() => setDialog(null)} />}
    </>
  );
}
