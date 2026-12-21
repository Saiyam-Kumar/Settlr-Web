/**
 * FILE: client/src/components/NetWorthPanel.jsx
 *
 * WHAT:  The "Net worth" tab: what you OWN minus what you OWE.
 *        - the big number, split into assets and liabilities
 *        - a history line (one point per month you opened this tab)
 *        - what you own, grouped by kind; and what you owe, which you can add, update and remove
 *
 * ABOUT THE HISTORY: Settlr saves this month's figure each time you look, so the line builds up as you
 *   use it. It cannot know what you were worth before you started, and months you never opened are gaps.
 * WHAT YOU OWN: the total value of your holdings (a "Cash / bank" holding counts too).
 *
 * CONNECTS TO: api.js -> server/routes/networth.js; LineChart, LiabilityForm, Modal, ConfirmModal.
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ConfirmModal from './ConfirmModal.jsx';
import CountUp from './CountUp.jsx';
import LiabilityForm from './LiabilityForm.jsx';
import LineChart from './LineChart.jsx';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { formatINR } from '../lib/money.js';
import { gainClass, typeColor, typeLabel } from '../lib/wealth.js';

export default function NetWorthPanel() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    api('/networth').then(setData).catch((e) => setError(e.message));
  }, []);

  async function save(payload) {
    const l = dialog.liability;
    setData(await api(l ? `/networth/liabilities/${l.id}` : '/networth/liabilities', { method: l ? 'PUT' : 'POST', body: payload }));
    setDialog(null);
    toast(l ? 'Changes saved' : 'Liability added', { kind: 'success' });
  }
  async function remove(l) {
    setData(await api(`/networth/liabilities/${l.id}`, { method: 'DELETE' }));
    setDialog(null);
    toast('Removed', { kind: 'success' });
  }

  return (
    <div className="panel-stack">
      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p className="muted center">Loading…</p>}

      {data && (
        <>
          <section className="card networth-hero">
            <span className="stat-label">Your net worth</span>
            <span className={`big ${gainClass(data.netWorthPaise)}`}>
              {data.netWorthPaise < 0 ? '-' : ''}<CountUp to={Math.abs(data.netWorthPaise)} format={formatINR} />
            </span>
            <div className="nw-split">
              <div><span className="muted small">You own</span><strong className="pos">{formatINR(data.assetsPaise)}</strong></div>
              <div><span className="muted small">You owe</span><strong className="neg">{formatINR(data.liabilitiesPaise)}</strong></div>
            </div>
          </section>

          <section className="card">
            <h2 className="section-title">Over time</h2>
            <LineChart points={data.history.map((h) => ({ month: h.month, value: h.netWorthPaise }))} label="Net worth by month" />
            {data.history.length < 2 && <p className="hint" style={{ marginTop: 8 }}>Your history builds up as you open this page each month. Settlr cannot know what you were worth before you started using it.</p>}
          </section>

          <div className="analytics-grid">
            <section className="card">
              <h2 className="section-title">What you own</h2>
              {data.assets.length === 0 && <p className="muted">Nothing yet. Add holdings on the Portfolio tab (a bank balance counts too).</p>}
              <div className="legend">
                {data.assets.map((a) => (
                  <div className="legend-row" key={a.type}>
                    <span className="legend-dot" style={{ background: typeColor(a.type) }} />
                    <span>{typeLabel(a.type)}<span className="pct">{a.percent}%</span></span>
                    <strong className="num">{formatINR(a.valuePaise)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <h2 className="section-title">What you owe</h2>
                <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'edit', liability: null })}>＋ Add</button>
              </div>
              {data.liabilities.length === 0 && <p className="muted">Nothing owed. Add a loan or card balance if you have one.</p>}
              {data.liabilities.map((l) => (
                <div className="liab-row" key={l.id}>
                  <div className="income-main">
                    <strong>{l.name}</strong>
                    <span className="muted small">{l.type}</span>
                  </div>
                  <span className="neg amount">{formatINR(l.outstandingPaise)}</span>
                  <div className="rule-actions">
                    <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'edit', liability: l })}>Update</button>
                    <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'delete', liability: l })}>Remove</button>
                  </div>
                </div>
              ))}
            </section>
          </div>
        </>
      )}

      {dialog?.type === 'edit' && (
        <Modal title={dialog.liability ? 'Update liability' : 'Add a liability'} onClose={() => setDialog(null)}>
          <LiabilityForm initial={dialog.liability} onSubmit={save} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'delete' && (
        <ConfirmModal title={`Remove “${dialog.liability.name}”?`} message="It will no longer be subtracted from your net worth." confirmLabel="Remove" onConfirm={() => remove(dialog.liability)} onCancel={() => setDialog(null)} />
      )}
    </div>
  );
}
