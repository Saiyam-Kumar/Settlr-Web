/**
 * FILE: client/src/pages/Settlements.jsx
 *
 * WHAT:  Everything YOU still have to pay or receive, across ALL your trips, in one place:
 *          - "You need to pay" and "You will receive", each payment with a button to mark it done
 *          - a history of payments already made, with Undo
 *
 * HOW IT WORKS:
 *   - GET /api/trips already contains, per trip, myTransfers: the fewest payments that involve
 *     YOU (computed on the server by the same code as the trip page, so the numbers match).
 *   - "I paid" / "I received" records a payment with POST /api/trips/:id/settlements. The server
 *     recalculates, so the row disappears and every friend's balance updates.
 *   - The history needs each trip's payments, so after the list loads we also fetch the details
 *     of up to 20 trips (in parallel; one failing trip does not break the page).
 *   - `latestLoad` guards against an old, slow answer overwriting a newer one (same idea as the
 *     personal expenses page).
 *
 * CONNECTS TO: api.js -> server/routes/trips.js; links to pages/TripDetail.jsx.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import CountUp from '../components/CountUp.jsx';
import { useToast } from '../components/Toast.jsx';
import { formatINR } from '../lib/money.js';

const MAX_TRIPS_FOR_HISTORY = 20;
const MAX_HISTORY_ROWS = 30;
const formatDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Settlements() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(''); // the row being saved, so it cannot be tapped twice
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestLoad.current;
    try {
      const data = await api('/trips');
      if (requestId !== latestLoad.current) return;
      setList(data);
      setError('');

      const details = await Promise.allSettled(data.trips.slice(0, MAX_TRIPS_FOR_HISTORY).map((t) => api(`/trips/${t.id}`)));
      if (requestId !== latestLoad.current) return;
      const rows = details
        .filter((d) => d.status === 'fulfilled')
        .flatMap(({ value }) => {
          const name = (memberId) => value.members.find((m) => m.id === memberId)?.name ?? 'Someone';
          return value.settlements.map((s) => ({
            id: s.id, tripId: value.trip.id, tripName: value.trip.name, me: value.trip.me,
            fromId: s.fromMemberId, toId: s.toMemberId, fromName: name(s.fromMemberId), toName: name(s.toMemberId),
            amountPaise: s.amountPaise, settledAt: s.settledAt, canDelete: s.canDelete,
          }));
        })
        .sort((a, b) => new Date(b.settledAt) - new Date(a.settledAt))
        .slice(0, MAX_HISTORY_ROWS);
      setHistory(rows);
    } catch (e) {
      if (requestId === latestLoad.current) setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function markPaid(trip, t) {
    setBusy(`${trip.id}-${t.fromId}-${t.toId}`);
    try {
      const next = await api(`/trips/${trip.id}/settlements`, { method: 'POST', body: { fromMemberId: t.fromId, toMemberId: t.toId, amountPaise: t.paise } });
      const created = next.settlements[0]; // newest first
      toast(`Recorded ${formatINR(t.paise)} · ${t.fromName} → ${t.toName}`, {
        kind: 'success',
        actionLabel: 'Undo',
        onAction: () => api(`/trips/${trip.id}/settlements/${created.id}`, { method: 'DELETE' }).then(load).catch((e) => toast(e.message, { kind: 'error' })),
      });
      await load();
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy('');
    }
  }

  async function undo(row) {
    try {
      await api(`/trips/${row.tripId}/settlements/${row.id}`, { method: 'DELETE' });
      toast('Payment removed', { kind: 'success' });
      await load();
    } catch (e) {
      toast(e.message, { kind: 'error' });
    }
  }

  // Flatten "my transfers" from every trip into one list, remembering which trip each belongs to
  const rows = (list?.trips ?? []).flatMap((trip) => trip.myTransfers.map((t) => ({ trip, t })));
  const toPay = rows.filter(({ t }) => t.mine === 'pay');
  const toReceive = rows.filter(({ t }) => t.mine === 'receive');
  const sum = (items) => items.reduce((s, { t }) => s + t.paise, 0);

  // A plain function (not a component) so rows keep their identity between renders
  function renderRow(trip, t) {
    const key = `${trip.id}-${t.fromId}-${t.toId}`;
    const paying = t.mine === 'pay';
    const other = paying ? t.toName : t.fromName;
    return (
      <div className="transfer-row" key={key}>
        <div className="transfer-who">
          <Avatar name={other} size={32} />
          <span>
            {paying ? <>You pay <strong>{other}</strong></> : <><strong>{other}</strong> pays you</>}
            <br />
            <Link to={`/app/trips/${trip.id}`} className="trip-tag">{trip.name}</Link>
          </span>
        </div>
        <span className={`amount ${paying ? 'neg' : 'pos'}`}>{formatINR(t.paise)}</span>
        <button className={paying ? 'btn-primary btn-small' : 'btn-secondary btn-small'} disabled={busy === key} onClick={() => markPaid(trip, t)}>
          {busy === key ? 'Saving…' : paying ? 'I paid' : 'I received'}
        </button>
      </div>
    );
  }

  const allClear = list && list.trips.length > 0 && rows.length === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Settlements</h1>
          <p className="muted">See who owes whom and mark payments as done.</p>
        </div>
        <div className="head-actions">
          <Link className="btn-secondary btn-link" to="/app/trips">My trips</Link>
        </div>
      </div>

      <div className="settle-summary">
        <div className="card settle-card">
          <span className="stat-label">You need to pay</span>
          <span className="stat-value neg"><CountUp to={sum(toPay)} format={formatINR} /></span>
          <span className="muted small">{toPay.length} payment{toPay.length === 1 ? '' : 's'}</span>
        </div>
        <div className="card settle-card">
          <span className="stat-label">You will receive</span>
          <span className="stat-value pos"><CountUp to={sum(toReceive)} format={formatINR} /></span>
          <span className="muted small">{toReceive.length} payment{toReceive.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted center">Loading…</p>}

      {list && list.trips.length === 0 && (
        <div className="empty-state">
          <strong>Nothing to settle yet.</strong>
          <p style={{ marginTop: 6 }}>Settlements appear once you share expenses in a trip. <Link to="/app/trips?new=1">Start a trip</Link>.</p>
        </div>
      )}

      {allClear && (
        <div className="card all-settled">
          <span className="big">🎉</span>
          <strong>You are all settled up</strong>
          <span className="muted small">Nobody owes you and you owe nobody.</span>
        </div>
      )}

      {toPay.length > 0 && (
        <section className="card settle-group">
          <h2>You need to pay</h2>
          {toPay.map(({ trip, t }) => renderRow(trip, t))}
        </section>
      )}

      {toReceive.length > 0 && (
        <section className="card settle-group">
          <h2>You will receive</h2>
          {toReceive.map(({ trip, t }) => renderRow(trip, t))}
        </section>
      )}

      {history.length > 0 && (
        <section className="card settle-group">
          <h2>Payment history</h2>
          {history.map((h) => (
            <div className="history-row" key={h.id}>
              <div className="transfer-who">
                <Avatar name={h.fromName} size={28} />
                <span>
                  <strong>{h.fromId === h.me ? 'You' : h.fromName}</strong> paid <strong>{h.toId === h.me ? 'you' : h.toName}</strong>
                  <br />
                  <Link to={`/app/trips/${h.tripId}`} className="trip-tag">{h.tripName}</Link>
                </span>
              </div>
              <span className="muted small">{formatDate(h.settledAt)}</span>
              <span className="amount">{formatINR(h.amountPaise)}</span>
              {h.canDelete && <button className="btn-secondary btn-small" onClick={() => undo(h)}>Undo</button>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
