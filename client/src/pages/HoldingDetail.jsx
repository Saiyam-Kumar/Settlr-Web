/**
 * FILE: client/src/pages/HoldingDetail.jsx
 *
 * WHAT:  One holding in detail:
 *   - its figures: value, invested, withdrawn, gain, yearly return
 *   - UPDATE VALUE ("it is worth ₹X today": copy it from your broker or bank app)
 *   - INVEST MORE / WITHDRAW: record money going in or out
 *   - SIP PLANS: a repeating purchase that Settlr records by itself
 *   - every transaction, with delete; rename; delete the whole holding
 *
 * HOW IT WORKS: every change answers with the holding's whole picture, so the page replaces `data` and all
 *   numbers move together. The server is the single source of truth for value and gains.
 *   The page asks you to update the value when it is more than 30 days old, because gains are only as
 *   fresh as the value you last typed.
 *
 * CONNECTS TO: api.js -> server/routes/investments.js; TransactionForm, SipForm, HoldingForm, Modal.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmModal from '../components/ConfirmModal.jsx';
import HoldingForm from '../components/HoldingForm.jsx';
import Modal from '../components/Modal.jsx';
import { STALE_DAYS } from '../components/PortfolioPanel.jsx';
import SipForm from '../components/SipForm.jsx';
import { useToast } from '../components/Toast.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';
import { describeRule } from '../lib/recurring.js';
import { gainClass, rupeesToPaise, signedINR, signedPercent, typeColor, typeLabel } from '../lib/wealth.js';

function ValueModal({ holding, onSave, onClose }) {
  const [value, setValue] = useState((holding.valuePaise / 100).toFixed(2));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const valuePaise = rupeesToPaise(value, { allowZero: true });
    if (valuePaise === null) return setError('Enter what it is worth, like 52000 or 0');
    setBusy(true);
    setError('');
    try { await onSave(valuePaise); } catch (err) { setError(err.fields?.valuePaise?.[0] || err.message); setBusy(false); }
  }
  return (
    <Modal title="Update value" onClose={onClose}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <label>
          What is it worth today? (₹)
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" />
        </label>
        <p className="hint">Copy this from your broker, fund house or bank app. Settlr will show your gain against what you invested. Anything you already recorded as invested or withdrawn today is assumed to be inside this value.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save value'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function HoldingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    api(`/investments/holdings/${id}`).then((d) => !cancelled && setData(d)).catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [id]);

  /** Run a request that answers with the holding's new full picture. */
  const run = useCallback(async (path, options, message) => {
    const next = await api(`/investments${path}`, options);
    setData(next);
    if (message) toast(message, { kind: 'success' });
    return next;
  }, [toast]);

  if (error) {
    return (
      <div className="empty-state">
        <strong>{error}</strong>
        <p style={{ marginTop: 8 }}><Link to="/app/investments">← Back to investments</Link></p>
      </div>
    );
  }
  if (!data) return <p className="muted center">Loading…</p>;

  const { holding: h, transactions, sips } = data;
  const guard = (promise) => promise.catch((e) => toast(e.message, { kind: 'error' }));

  async function saveRenamed(payload) {
    await api(`/investments/holdings/${id}`, { method: 'PUT', body: payload });
    setData(await api(`/investments/holdings/${id}`));
    setDialog(null);
    toast('Changes saved', { kind: 'success' });
  }

  async function addTransaction(payload) {
    await run(`/holdings/${id}/transactions`, { method: 'POST', body: payload }, payload.kind === 'BUY' ? 'Investment recorded' : 'Withdrawal recorded');
    setDialog(null);
  }

  async function saveSip(payload) {
    const editing = dialog.sip;
    const res = await run(editing ? `/sips/${editing.id}` : `/holdings/${id}/sips`, { method: editing ? 'PUT' : 'POST', body: payload });
    setDialog(null);
    if (!editing) toast(res.createdNow ? `SIP added. ${res.createdNow} past instalment${res.createdNow === 1 ? '' : 's'} recorded. Update the value if it has changed.` : 'SIP added', { kind: 'success' });
    else toast('Changes saved', { kind: 'success' });
  }

  function toggleSip(s) {
    guard(run(`/sips/${s.id}`, { method: 'PUT', body: { amountPaise: s.amountPaise, endDate: s.endDate, active: !s.active } }, s.active ? 'Paused' : 'Resumed. Missed instalments are skipped.'));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/app/investments" className="back-link">← Investments</Link>
          <h1 className="page-title" style={{ overflowWrap: 'anywhere' }}>{h.name}</h1>
          <p className="muted"><span className="type-dot" style={{ background: typeColor(h.type) }} /> {typeLabel(h.type)}</p>
        </div>
        <div className="head-actions">
          <button className="btn-secondary" onClick={() => setDialog({ type: 'edit' })}>✎ Rename</button>
          <button className="btn-secondary" onClick={() => setDialog({ type: 'withdraw' })}>Withdraw</button>
          <button className="btn-secondary" onClick={() => setDialog({ type: 'invest' })}>Invest more</button>
          <button className="btn-primary" onClick={() => setDialog({ type: 'value' })}>Update value</button>
        </div>
      </div>

      {h.staleDays > STALE_DAYS && (
        <p className="info-note"><strong>The value is {h.staleDays} days old.</strong> Gains are only as fresh as the value you last entered. <button className="link-btn" onClick={() => setDialog({ type: 'value' })}>Update it now</button>.</p>
      )}

      <div className="fig-grid">
        <div className="card fig-card"><span className="stat-label">Worth now</span><strong>{formatINR(h.valuePaise)}</strong><span className="muted small">As of {prettyDate(h.valueDate)}</span></div>
        <div className="card fig-card"><span className="stat-label">Invested</span><strong>{formatINR(h.investedPaise)}</strong><span className="muted small">{h.firstDate ? `Since ${prettyDate(h.firstDate)}` : 'No purchases recorded'}</span></div>
        <div className="card fig-card"><span className="stat-label">Taken out</span><strong>{formatINR(h.withdrawnPaise)}</strong><span className="muted small">Withdrawals</span></div>
        <div className="card fig-card">
          <span className="stat-label">Gain / loss</span>
          <strong className={gainClass(h.gainPaise ?? 0)}>{h.gainPaise === null ? '—' : signedINR(h.gainPaise, formatINR)}</strong>
          <span className={`small ${gainClass(h.gainPercent ?? 0)}`}>{h.gainPercent === null ? 'Record what you invested to see this' : signedPercent(h.gainPercent)}</span>
        </div>
        <div className="card fig-card">
          <span className="stat-label">Return per year</span>
          <strong className={gainClass(h.annualReturnPercent ?? 0)}>{h.annualReturnPercent === null ? '—' : signedPercent(h.annualReturnPercent)}</strong>
          <span className="muted small">{h.annualReturnPercent === null ? 'Needs 30+ days of history' : 'Annualised (XIRR)'}</span>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="section-title">SIP plans</h2>
          <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'sip', sip: null })}>＋ Add SIP</button>
        </div>
        {sips.length === 0 && <p className="muted">No SIP plans. If you invest a fixed amount regularly, add it here and Settlr records each instalment for you.</p>}
        {sips.map((s) => (
          <div className={`rule-row ${s.active ? '' : 'inactive'}`} key={s.id}>
            <div className="rule-main">
              <span className="rule-title">{formatINR(s.amountPaise)} · {describeRule(s)}</span>
              <span className="muted small">
                {s.status === 'ACTIVE' ? `Next: ${prettyDate(s.nextDate)}` : s.lastRunDate ? `Last recorded: ${prettyDate(s.lastRunDate)}` : 'Nothing recorded yet'}
                {s.endDate && ` · ends ${prettyDate(s.endDate)}`}
                {s.status === 'PAUSED' && ' · Paused'}
                {s.status === 'ENDED' && ' · Ended'}
              </span>
            </div>
            <div className="rule-actions">
              <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'sip', sip: s })}>Edit</button>
              {s.status !== 'ENDED' && <button className="btn-secondary btn-small" onClick={() => toggleSip(s)}>{s.active ? 'Pause' : 'Resume'}</button>}
              <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'deleteSip', sip: s })}>Delete</button>
            </div>
          </div>
        ))}
        {sips.length > 0 && <p className="hint" style={{ marginTop: 10 }}>Settlr only records these. The real SIP runs with your fund house or broker.</p>}
      </section>

      <section className="card">
        <h2 className="section-title">Transactions</h2>
        {transactions.length === 0 && <p className="muted">Nothing recorded. Use “Invest more” to add what you put in.</p>}
        {transactions.map((t) => (
          <div className="tx-row" key={t.id}>
            <div className="tx-main">
              <span style={{ fontWeight: 600 }}>{t.kind === 'BUY' ? (t.sip ? 'SIP instalment' : 'Invested') : 'Withdrawn'}</span>
              <span className="muted small">{prettyDate(t.date)}{t.note && t.note !== 'SIP' ? ` · ${t.note}` : ''}</span>
            </div>
            <span className={`tx-amount ${t.kind === 'BUY' ? 'in' : 'out'}`}>{t.kind === 'BUY' ? '' : '-'}{formatINR(t.amountPaise)}</span>
            <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'deleteTx', tx: t })}>Delete</button>
          </div>
        ))}
      </section>

      <button className="btn-danger" onClick={() => setDialog({ type: 'deleteHolding' })}>Delete this holding</button>

      {dialog?.type === 'value' && <ValueModal holding={h} onSave={async (valuePaise) => { await run(`/holdings/${id}/value`, { method: 'POST', body: { valuePaise } }, 'Value updated'); setDialog(null); }} onClose={() => setDialog(null)} />}
      {(dialog?.type === 'invest' || dialog?.type === 'withdraw') && (
        <Modal title={dialog.type === 'invest' ? 'Invest more' : 'Withdraw'} onClose={() => setDialog(null)}>
          <TransactionForm kind={dialog.type === 'invest' ? 'BUY' : 'SELL'} valueDate={h.valueDate} onSubmit={addTransaction} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'edit' && (
        <Modal title="Rename holding" onClose={() => setDialog(null)}>
          <HoldingForm initial={h} onSubmit={saveRenamed} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'sip' && (
        <Modal title={dialog.sip ? 'Edit SIP' : 'Add a SIP'} onClose={() => setDialog(null)}>
          <SipForm initial={dialog.sip} onSubmit={saveSip} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'deleteSip' && (
        <ConfirmModal title="Delete this SIP plan?" message="It stops recording instalments. The instalments it already recorded stay in your transactions." confirmLabel="Delete SIP" onConfirm={async () => { await run(`/sips/${dialog.sip.id}`, { method: 'DELETE' }, 'SIP deleted'); setDialog(null); }} onCancel={() => setDialog(null)} />
      )}
      {dialog?.type === 'deleteTx' && (
        <ConfirmModal title="Delete this transaction?" message="Your invested total, gain and return will be recalculated." confirmLabel="Delete" onConfirm={async () => { await run(`/holdings/${id}/transactions/${dialog.tx.id}`, { method: 'DELETE' }, 'Transaction deleted'); setDialog(null); }} onCancel={() => setDialog(null)} />
      )}
      {dialog?.type === 'deleteHolding' && (
        <ConfirmModal title={`Delete “${h.name}”?`} message="This deletes the holding with all its transactions and SIP plans. It also leaves any goal it was linked to. This cannot be undone." confirmLabel="Delete holding" onConfirm={async () => { await api(`/investments/holdings/${id}`, { method: 'DELETE' }); toast('Holding deleted', { kind: 'success' }); navigate('/app/investments'); }} onCancel={() => setDialog(null)} />
      )}
    </>
  );
}
