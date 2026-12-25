/**
 * FILE: client/src/pages/TripDetail.jsx
 *
 * WHAT:  One trip, everything in one place:
 *          - the invite code (copy / share link / WhatsApp), renew it if it leaks (owner)
 *          - members with live balances; add a friend by name; remove one (owner)
 *          - SETTLE UP: the fewest payments that clear everyone, "Mark as paid" on each,
 *            or record any custom payment; payment history with undo
 *          - the expenses: add, edit, delete (with Undo), and download the CSV report
 *
 * HOW IT WORKS:
 *   - `data` is the server's full picture of the trip (GET /api/trips/:id). EVERY change
 *     (add expense, record payment...) answers with the same full picture, so we just replace
 *     `data` and all balances on screen update together. We never calculate balances in the
 *     browser: the server is the single source of truth, so every friend sees the same numbers.
 *   - run(action) wraps each request: it shows an error toast if the server says no.
 *   - Buttons only appear when you are allowed to use them (the server sends canEdit,
 *     canRemove, canDelete, isOwner), and the SERVER still checks every request.
 *   - Positive balance = should receive (green); negative = owes (red).
 *
 * CONNECTS TO: api.js -> server/routes/trips.js; TripExpenseForm, ConfirmModal, Modal, Avatar.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import CategoryChip from '../components/CategoryChip.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import TripExpenseForm from '../components/TripExpenseForm.jsx';
import { prettyDate } from '../lib/dates.js';
import { formatINR, parseRupeesToPaise } from '../lib/money.js';

const MODE_LABEL = { EQUAL: 'Equal', EXACT: 'Exact', PERCENT: 'Percent', SHARES: 'Shares' };
const formatCode = (code) => `${code.slice(0, 4)} ${code.slice(4)}`;

/** Copy text to the clipboard; returns true if it worked (older browsers and http pages may refuse). */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
function PaymentModal({ members, meId, suggestion, onSave, onClose }) {
  const [from, setFrom] = useState(suggestion?.fromId ?? meId ?? members[0].id);
  const [to, setTo] = useState(suggestion?.toId ?? members.find((m) => m.id !== (suggestion?.fromId ?? meId))?.id ?? members[0].id);
  const [amount, setAmount] = useState(suggestion ? (suggestion.paise / 100).toFixed(2) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    if (from === to) return setError('Choose two different people.');
    if (amountPaise === null) return setError('Enter an amount like 250 or 250.50.');
    setBusy(true);
    setError('');
    try {
      await onSave({ fromMemberId: from, toMemberId: to, amountPaise });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Record a payment" onClose={onClose}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <p className="muted small">Settlr does not move money. Pay each other the usual way (UPI, cash), then record it here so everyone’s balance updates.</p>
        <div className="form-row">
          <label>
            Who paid
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === meId ? ' (you)' : ''}</option>)}
            </select>
          </label>
          <label>
            Paid to
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === meId ? ' (you)' : ''}</option>)}
            </select>
          </label>
        </div>
        <label>
          Amount (₹)
          <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record payment'}</button>
        </div>
      </form>
    </Modal>
  );
}

function RenameModal({ name, onSave, onClose }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!value.trim()) return setError('Enter a trip name');
    setBusy(true);
    try {
      await onSave(value.trim());
    } catch (err) {
      setError(err.fields?.name?.[0] || err.message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Rename trip" onClose={onClose}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <label>Trip name<input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
export default function TripDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { type: 'expense', expense } | { type: 'payment', suggestion } | 'rename' | { type: 'confirm', ... }
  const [friend, setFriend] = useState('');

  useEffect(() => {
    let cancelled = false;
    setData(null); // opening a different trip: do not show the previous one while loading
    setError('');
    api(`/trips/${id}`)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [id]);

  /** Run a request that answers with the new full picture of the trip. */
  const run = useCallback(
    async (path, options, successMessage) => {
      const next = await api(`/trips/${id}${path}`, options);
      setData(next);
      if (successMessage) toast(successMessage, { kind: 'success' });
      return next;
    },
    [id, toast],
  );

  if (error) {
    return (
      <div className="empty-state">
        <strong>{error}</strong>
        <p style={{ marginTop: 8 }}><Link to="/app/trips">← Back to my trips</Link></p>
      </div>
    );
  }
  if (!data) return <p className="muted center">Loading…</p>;

  const { trip, members, expenses, settlements, balances, transfers, totalPaise } = data;
  const byId = new Map(members.map((m) => [m.id, m]));
  const nameOf = (memberId) => byId.get(memberId)?.name ?? 'Someone';
  const balanceOf = new Map(balances.map((b) => [b.memberId, b]));
  const biggest = Math.max(1, ...balances.map((b) => Math.abs(b.paise)));
  const inviteLink = `${window.location.origin}/app/trips?join=${trip.inviteCode}`;
  const myBalance = balanceOf.get(trip.me)?.paise ?? 0;
  const settled = expenses.length > 0 && transfers.length === 0;

  // ---- actions ----------------------------------------------------------------
  const guard = (promise, successMessage) =>
    promise.then(() => successMessage && toast(successMessage, { kind: 'success' })).catch((e) => toast(e.message, { kind: 'error' }));

  async function saveExpense(payload) {
    const editing = dialog.expense;
    await run(editing ? `/expenses/${editing.id}` : '/expenses', { method: editing ? 'PUT' : 'POST', body: payload }, editing ? 'Changes saved' : 'Expense added');
    setDialog(null);
  }

  async function deleteExpense(expense) {
    try {
      await run(`/expenses/${expense.id}`, { method: 'DELETE' });
    } catch (e) {
      return toast(e.message, { kind: 'error' });
    }
    toast(`Deleted "${expense.name}"`, {
      actionLabel: 'Undo',
      onAction: () =>
        guard(
          run('/expenses', {
            method: 'POST',
            body: {
              name: expense.name, amountPaise: expense.amountPaise, category: expense.category, date: expense.date,
              payerMemberId: expense.payerMemberId, splitMode: expense.splitMode,
              inputs: expense.inputs.length ? expense.inputs : expense.shares.map((s) => ({ memberId: s.memberId })),
            },
          }),
        ),
    });
  }

  async function recordPayment(body, message = 'Payment recorded') {
    const next = await run('/settlements', { method: 'POST', body });
    const created = next.settlements[0]; // newest first
    toast(message, {
      kind: 'success',
      actionLabel: 'Undo',
      onAction: () => guard(run(`/settlements/${created.id}`, { method: 'DELETE' })),
    });
  }

  async function undoPayment(s) {
    guard(run(`/settlements/${s.id}`, { method: 'DELETE' }, 'Payment removed'));
  }

  async function addFriend(e) {
    e.preventDefault();
    if (!friend.trim()) return;
    try {
      await run('/members', { method: 'POST', body: { name: friend.trim() } }, `${friend.trim()} added`);
      setFriend('');
    } catch (err) {
      toast(err.fields?.name?.[0] ? `${err.message} ${err.fields.name[0]}` : err.message, { kind: 'error' });
    }
  }

  async function copy(text, what) {
    const ok = await copyText(text);
    toast(ok ? `${what} copied` : 'Could not copy. Select the text and copy it by hand.', { kind: ok ? 'success' : 'error' });
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Join our trip "${trip.name}" on Settlr: ${inviteLink}\nInvite code: ${trip.inviteCode}`)}`;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/app/trips" className="back-link">← My trips</Link>
          <h1 className="page-title" style={{ overflowWrap: 'anywhere' }}>{trip.name}</h1>
          <p className="muted">{members.filter((m) => !m.left).length} {members.filter((m) => !m.left).length === 1 ? 'person' : 'people'} · {expenses.length} expense{expenses.length === 1 ? '' : 's'}</p>
        </div>
        <div className="head-actions">
          {trip.isOwner && <button className="btn-secondary" onClick={() => setDialog('rename')}>✎ Rename</button>}
          <a className="btn-secondary btn-link" href={`/api/trips/${trip.id}/export.csv`} download>⇩ Export CSV</a>
          <button className="btn-primary" onClick={() => setDialog({ type: 'expense', expense: null })}>＋ Add expense</button>
        </div>
      </div>

      <section className="card trip-hero">
        <div className="trip-hero-stats">
          <div><span className="stat-label">Total spent</span><strong>{formatINR(totalPaise)}</strong></div>
          <div>
            <span className="stat-label">Your balance</span>
            <strong className={myBalance > 0 ? 'pos' : myBalance < 0 ? 'neg' : ''}>
              {myBalance > 0 ? `+${formatINR(myBalance)}` : formatINR(myBalance)}
            </strong>
          </div>
        </div>
        <span className="muted small">
          {myBalance > 0 ? 'Friends owe you this much.' : myBalance < 0 ? 'You owe your friends this much.' : 'You are all settled up.'}
        </span>
      </section>

      <div className="detail-grid">
        {/* ============ left: expenses ============ */}
        <div className="detail-col">
          <section className="card">
            <div className="card-head"><h2 className="section-title">Expenses</h2></div>
            {expenses.length === 0 && (
              <div className="empty-state">No expenses yet. Add the first one, then everyone sees the balances.</div>
            )}
            {expenses.map((e) => {
              const mine = e.shares.find((s) => s.memberId === trip.me);
              return (
                <article className="expense-card" key={e.id}>
                  <div className="row-main">
                    <span className="expense-title">{e.name}</span>
                    <div className="row-meta">
                      <CategoryChip category={e.category} />
                      <span className="chip">{MODE_LABEL[e.splitMode]} · {e.shares.length}</span>
                      <span className="muted small">{prettyDate(e.date)}</span>
                    </div>
                    <span className="muted small">Paid by <strong>{e.payerMemberId === trip.me ? 'you' : nameOf(e.payerMemberId)}</strong></span>
                  </div>
                  <div className="expense-right">
                    <span className="amount">{formatINR(e.amountPaise)}</span>
                    <span className="muted small">{mine ? `Your share ${formatINR(mine.paise)}` : 'You’re not in this one'}</span>
                  </div>
                  {e.canEdit && (
                    <div className="row-actions">
                      <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'expense', expense: e })}>Edit</button>
                      <button className="btn-danger btn-small" onClick={() => deleteExpense(e)}>Delete</button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          {settlements.length > 0 && (
            <section className="card">
              <div className="card-head"><h2 className="section-title">Payments made</h2></div>
              {settlements.map((s) => (
                <div className="history-row" key={s.id}>
                  <div className="transfer-who">
                    <Avatar name={nameOf(s.fromMemberId)} size={28} />
                    <span><strong>{nameOf(s.fromMemberId)}</strong> paid <strong>{nameOf(s.toMemberId)}</strong></span>
                  </div>
                  <span className="muted small">{new Date(s.settledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span className="amount">{formatINR(s.amountPaise)}</span>
                  {s.canDelete && <button className="btn-secondary btn-small" onClick={() => undoPayment(s)}>Undo</button>}
                </div>
              ))}
            </section>
          )}
        </div>

        {/* ============ right: settle up, members, invite ============ */}
        <div className="detail-col">
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Settle up</h2>
              <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'payment', suggestion: null })}>Record a payment</button>
            </div>
            {settled && (
              <div className="all-settled">
                <span className="big">🎉</span>
                <strong>Everyone is settled up</strong>
                <span className="muted small">Nobody owes anything in this trip.</span>
              </div>
            )}
            {!settled && transfers.length === 0 && <p className="muted">Add an expense to see who pays whom.</p>}
            {transfers.map((t) => {
              const mineRow = t.fromId === trip.me || t.toId === trip.me;
              return (
                <div className={`transfer-row ${mineRow ? 'mine' : ''}`} key={`${t.fromId}-${t.toId}`}>
                  <div className="transfer-who">
                    <Avatar name={t.fromName} size={28} />
                    <strong>{t.fromId === trip.me ? 'You' : t.fromName}</strong>
                    <span className="transfer-arrow">→</span>
                    <Avatar name={t.toName} size={28} />
                    <strong>{t.toId === trip.me ? 'You' : t.toName}</strong>
                  </div>
                  <span className="amount">{formatINR(t.paise)}</span>
                  <button
                    className={mineRow ? 'btn-primary btn-small' : 'btn-secondary btn-small'}
                    onClick={() => guard(recordPayment({ fromMemberId: t.fromId, toMemberId: t.toId, amountPaise: t.paise }, `${t.fromName} paid ${t.toName} ${formatINR(t.paise)}`))}
                  >
                    {t.fromId === trip.me ? 'I paid' : t.toId === trip.me ? 'I received' : 'Mark paid'}
                  </button>
                </div>
              );
            })}
            {transfers.length > 0 && (
              <p className="muted small" style={{ marginTop: 10 }}>
                {transfers.length === 1 ? 'One payment clears everyone.' : `${transfers.length} payments clear everyone, the fewest possible.`} Pay outside Settlr, then tap the button.
              </p>
            )}
          </section>

          <section className="card">
            <div className="card-head"><h2 className="section-title">People</h2></div>
            {members.map((m) => {
              const b = balanceOf.get(m.id);
              const paise = b?.paise ?? 0;
              return (
                <div className="member-row" key={m.id}>
                  <Avatar name={m.name} />
                  <div className="member-info">
                    <span className="member-name">
                      {m.name}
                      {m.isYou && <span className="chip chip-brand">You</span>}
                      {m.isOwner && <span className="chip">Owner</span>}
                      {m.left && <span className="chip">Left</span>}
                      {!m.linked && <span className="chip chip-amber" title="Added by name. They can claim this name when they join.">No account</span>}
                    </span>
                    <span className="muted small">Paid {formatINR(b?.paid ?? 0)} · share {formatINR(b?.share ?? 0)}</span>
                    {paise !== 0 && <div className="bal-bar"><i className={paise > 0 ? 'owed' : 'owes'} style={{ width: `${Math.max(4, (Math.abs(paise) / biggest) * 100)}%` }} /></div>}
                  </div>
                  <div className="member-bal">
                    <strong className={paise > 0 ? 'pos' : paise < 0 ? 'neg' : 'muted'}>{paise > 0 ? `+${formatINR(paise)}` : paise < 0 ? formatINR(paise) : '₹0.00'}</strong>
                    <span className="muted small">{paise > 0 ? 'gets back' : paise < 0 ? 'owes' : 'settled'}</span>
                    {m.canRemove && (
                      <button className="link-btn small" onClick={() => setDialog({ type: 'confirm', title: `Remove ${m.name}?`, message: `${m.name} will lose access to this trip. Any past expenses and balance stay here under their name.`, confirmLabel: 'Remove', action: async () => { await run(`/members/${m.id}`, { method: 'DELETE' }, `${m.name} removed`); setDialog(null); } })}>Remove</button>
                    )}
                  </div>
                </div>
              );
            })}
            <form className="add-member" onSubmit={addFriend}>
              <input value={friend} onChange={(e) => setFriend(e.target.value)} placeholder="Add a friend by name" maxLength={60} aria-label="Friend’s name" />
              <button className="btn-secondary" disabled={!friend.trim()}>Add</button>
            </form>
            <p className="muted small" style={{ marginTop: 8 }}>Friends without an account can still be in the split. When they join with the code, they can pick their name.</p>
          </section>

          <section className="card invite-box">
            <div className="card-head" style={{ marginBottom: 0 }}><h2 className="section-title">Invite friends</h2></div>
            <div className="invite-code" aria-label="Invite code">{formatCode(trip.inviteCode)}</div>
            <div className="invite-actions">
              <button className="btn-secondary btn-small" onClick={() => copy(trip.inviteCode, 'Code')}>Copy code</button>
              <button className="btn-secondary btn-small" onClick={() => copy(inviteLink, 'Link')}>Copy link</button>
              <a className="btn-secondary btn-small btn-link" href={whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>
            </div>
            {trip.isOwner && (
              <button
                className="link-btn small"
                style={{ justifySelf: 'start' }}
                onClick={() => setDialog({ type: 'confirm', title: 'Get a new invite code?', message: 'The old code and link stop working right away. Friends already in the trip stay.', confirmLabel: 'New code', danger: false, action: async () => { await run('/invite', { method: 'POST' }, 'New invite code ready'); setDialog(null); } })}
              >
                Code leaked? Get a new one
              </button>
            )}
          </section>

          {(!trip.isOwner || trip.settled) && (
            <button
              className="btn-secondary"
              onClick={() => setDialog({ type: 'confirm', title: trip.settled ? 'Delete from your trips?' : `Leave “${trip.name}”?`, message: trip.settled ? 'It disappears from your list only. Others keep their history.' : 'You still have an unsettled trip. You will lose access, and balances stay for the others.', confirmLabel: trip.settled ? 'Delete for me' : 'Leave trip', action: async () => { await api(`/trips/${trip.id}/leave`, { method: 'POST' }); toast('Removed from your trips', { kind: 'success' }); navigate('/app/trips'); } })}
            >
              {trip.settled ? 'Delete from my trips' : 'Leave trip'}
            </button>
          )}
          {trip.isOwner && (
            <button
              className="btn-danger"
              onClick={() => setDialog({ type: 'confirm', title: `Delete “${trip.name}”?`, message: 'This permanently deletes the trip, all its expenses and payments for everyone. This cannot be undone.', confirmLabel: 'Delete trip', action: async () => { await api(`/trips/${trip.id}`, { method: 'DELETE' }); toast('Trip deleted', { kind: 'success' }); navigate('/app/trips'); } })}
            >
              Delete this trip
            </button>
          )}
        </div>
      </div>

      {dialog?.type === 'expense' && (
        <Modal wide title={dialog.expense ? 'Edit expense' : 'Add expense'} onClose={() => setDialog(null)}>
          <TripExpenseForm
            members={members.filter((m) => !m.left || dialog.expense?.payerMemberId === m.id || dialog.expense?.shares.some((x) => x.memberId === m.id))}
            meId={trip.me}
            initial={dialog.expense}
            submitLabel={dialog.expense ? 'Save changes' : 'Save expense'}
            onSubmit={saveExpense}
            onCancel={() => setDialog(null)}
          />
        </Modal>
      )}
      {dialog?.type === 'payment' && (
        <PaymentModal
          members={members}
          meId={trip.me}
          suggestion={dialog.suggestion}
          onSave={async (body) => { await recordPayment(body); setDialog(null); }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'rename' && (
        <RenameModal name={trip.name} onClose={() => setDialog(null)} onSave={async (name) => { await run('', { method: 'PATCH', body: { name } }, 'Trip renamed'); setDialog(null); }} />
      )}
      {dialog?.type === 'confirm' && (
        <ConfirmModal title={dialog.title} message={dialog.message} confirmLabel={dialog.confirmLabel} danger={dialog.danger !== false} onConfirm={dialog.action} onCancel={() => setDialog(null)} />
      )}
    </>
  );
}
