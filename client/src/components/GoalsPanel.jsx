/**
 * FILE: client/src/components/GoalsPanel.jsx
 *
 * WHAT:  The "Goals" tab: things you are saving for. Each goal shows a progress bar, how much is saved,
 *        what is left, and (if it has a date) how much per month would get you there.
 *
 * HOW IT WORKS:
 *   - SAVED is the current value of the holdings you LINK to the goal ("Link holdings"). A holding counts
 *     for one goal; linking it to another goal moves it.
 *   - "Per month needed" is what is left divided by the months left. It assumes NO growth, so it is a plain
 *     savings figure, not a forecast, and the card says so.
 *   - Status: Achieved (saved reaches the target), Overdue (date passed, not reached), otherwise active.
 *   - Deleting a goal only unlinks its holdings; the holdings stay.
 *
 * CONNECTS TO: api.js -> server/routes/goals.js; GoalForm, ProgressBar, Modal, ConfirmModal.
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ConfirmModal from './ConfirmModal.jsx';
import GoalForm from './GoalForm.jsx';
import Modal from './Modal.jsx';
import ProgressBar from './ProgressBar.jsx';
import { useToast } from './Toast.jsx';
import { prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';
import { typeColor } from '../lib/wealth.js';

function LinkModal({ goal, holdings, onSave, onClose }) {
  const [picked, setPicked] = useState(() => new Set(goal.holdings.map((h) => h.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = (id) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  async function save() {
    setBusy(true);
    setError('');
    try { await onSave([...picked]); } catch (e) { setError(e.message); setBusy(false); }
  }
  const total = holdings.filter((h) => picked.has(h.id)).reduce((s, h) => s + h.valuePaise, 0);

  return (
    <Modal title={`Link holdings to “${goal.name}”`} onClose={onClose}>
      <div className="form-grid">
        {holdings.length === 0 ? (
          <p className="muted">You have no holdings yet. Add one on the Portfolio tab first.</p>
        ) : (
          <div className="pick-list">
            {holdings.map((h) => {
              const elsewhere = h.goalId && h.goalId !== goal.id;
              return (
                <label className="pick-row" key={h.id}>
                  <input type="checkbox" checked={picked.has(h.id)} onChange={() => toggle(h.id)} />
                  <span className="type-dot" style={{ background: typeColor(h.type) }} />
                  <span className="grow">{h.name}{elsewhere && <span className="hint"> · counts for another goal now, linking moves it</span>}</span>
                  <strong className="num">{formatINR(h.valuePaise)}</strong>
                </label>
              );
            })}
          </div>
        )}
        <p className="hint">Saved so far would be <strong>{formatINR(total)}</strong>.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save links'}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function GoalsPanel() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    api('/goals').then(setData).catch((e) => setError(e.message));
  }, []);

  async function saveGoal(payload) {
    const goal = dialog.goal;
    setData(await api(goal ? `/goals/${goal.id}` : '/goals', { method: goal ? 'PUT' : 'POST', body: payload }));
    setDialog(null);
    toast(goal ? 'Changes saved' : 'Goal added. Link some holdings to start tracking it.', { kind: 'success' });
  }
  async function saveLinks(ids) {
    setData(await api(`/goals/${dialog.goal.id}/holdings`, { method: 'PUT', body: { holdingIds: ids } }));
    setDialog(null);
    toast('Links saved', { kind: 'success' });
  }
  async function remove(goal) {
    setData(await api(`/goals/${goal.id}`, { method: 'DELETE' }));
    setDialog(null);
    toast('Goal deleted. Its holdings are kept.', { kind: 'success' });
  }

  return (
    <div className="panel-stack">
      <div className="toolbar">
        <span className="muted small">Progress comes from the holdings you link to each goal.</span>
        <button className="btn-primary" onClick={() => setDialog({ type: 'goal', goal: null })}>＋ New goal</button>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p className="muted center">Loading…</p>}
      {data && data.goals.length === 0 && (
        <div className="empty-state">
          <strong>No goals yet.</strong>
          <p style={{ marginTop: 6 }}>Add something you are saving for, like an emergency fund, then link the holdings that count towards it.</p>
        </div>
      )}

      <section className="goal-grid">
        {data?.goals.map((g) => (
          <article key={g.id} className={`card goal-card ${g.status === 'ACHIEVED' ? 'done' : g.status === 'OVERDUE' ? 'late' : ''}`}>
            <div className="goal-head">
              <h3>{g.name}</h3>
              {g.status === 'ACHIEVED' && <span className="chip chip-green">Achieved 🎉</span>}
              {g.status === 'OVERDUE' && <span className="chip chip-red">Overdue</span>}
            </div>
            <div className="goal-numbers">
              <strong>{formatINR(g.savedPaise)}</strong>
              <span className="muted small">of {formatINR(g.targetPaise)} · {g.percent}%</span>
            </div>
            <ProgressBar percent={g.percent} status={g.status === 'OVERDUE' ? 'over' : 'ok'} label={`${g.name} progress`} tick={false} />
            <div className="hint">
              {g.status === 'ACHIEVED'
                ? 'You have reached this goal.'
                : g.targetDate
                  ? g.status === 'OVERDUE'
                    ? `The target date (${prettyDate(g.targetDate)}) has passed. ${formatINR(g.remainingPaise)} to go.`
                    : `${formatINR(g.remainingPaise)} to go by ${prettyDate(g.targetDate)}: about ${formatINR(g.monthlyNeededPaise)} a month (no growth assumed).`
                  : `${formatINR(g.remainingPaise)} to go.`}
            </div>
            <div className="chip-row">
              {g.holdings.length === 0 ? <span className="hint">No holdings linked yet.</span> : g.holdings.map((h) => <span className="chip" key={h.id}>{h.name}</span>)}
            </div>
            <div className="rule-actions">
              <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'link', goal: g })}>Link holdings</button>
              <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'goal', goal: g })}>Edit</button>
              <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'delete', goal: g })}>Delete</button>
            </div>
          </article>
        ))}
      </section>

      {dialog?.type === 'goal' && (
        <Modal title={dialog.goal ? 'Edit goal' : 'New goal'} onClose={() => setDialog(null)}>
          <GoalForm initial={dialog.goal} onSubmit={saveGoal} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'link' && <LinkModal goal={dialog.goal} holdings={data.holdings} onSave={saveLinks} onClose={() => setDialog(null)} />}
      {dialog?.type === 'delete' && (
        <ConfirmModal title={`Delete “${dialog.goal.name}”?`} message="The holdings linked to it are kept. Only the goal is removed." confirmLabel="Delete goal" onConfirm={() => remove(dialog.goal)} onCancel={() => setDialog(null)} />
      )}
    </div>
  );
}
