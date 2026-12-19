/**
 * FILE: client/src/pages/Budgets.jsx
 *
 * WHAT:  Two tabs:
 *   BUDGETS    a monthly limit per category (and an Overall limit), each with a progress bar for the
 *              month you pick. Green = fine, amber = 80% or more used, red = over.
 *   RECURRING  rules that add expenses by themselves (rent, subscriptions, a yearly premium).
 *
 * HOW IT WORKS:
 *   - A budget is a standing limit: set it once and it applies to every month. How much is SPENT
 *     is added up by the server from your personal expenses each time, so a budget can never
 *     disagree with your expense list. (Shared trip costs are not part of budgets.)
 *   - Every change (set / remove a budget) answers with the full picture for the month, so the
 *     screen just replaces `data`.
 *   - Recurring rules: the server adds the expenses that are due whenever you open a screen that
 *     shows spending. Creating a rule with a start date of today or earlier adds them right away,
 *     and the toast tells you how many. Pause then resume SKIPS the days you missed.
 *   - Deleting a rule keeps the expenses it already added.
 *
 * CONNECTS TO: api.js -> server/routes/budgets.js and recurring.js; ProgressBar, RecurringForm,
 *              Modal, ConfirmModal, Toast.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import CategoryChip from '../components/CategoryChip.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import Modal from '../components/Modal.jsx';
import ProgressBar from '../components/ProgressBar.jsx';
import RecurringForm from '../components/RecurringForm.jsx';
import { useToast } from '../components/Toast.jsx';
import { CATEGORIES } from '../lib/categories.js';
import { monthOptions, prettyDate } from '../lib/dates.js';
import { formatINR, parseRupeesToPaise } from '../lib/money.js';
import { describeRule } from '../lib/recurring.js';

const KEYS = ['Overall', ...CATEGORIES];

/** "On track", "Close to the limit", "Over budget by ₹120.00" */
function statusText(b) {
  if (b.status === 'over') return `Over by ${formatINR(-b.remainingPaise)}`;
  if (b.remainingPaise === 0) return 'At the limit';
  if (b.status === 'warn') return `Close to the limit · ${formatINR(b.remainingPaise)} left`;
  return `${formatINR(b.remainingPaise)} left`;
}

// ---------------------------------------------------------------------------
function BudgetModal({ budgetKey, existing, onSave, onClose }) {
  const [key, setKey] = useState(budgetKey ?? 'Overall');
  const [amount, setAmount] = useState(existing ? (existing.limitPaise / 100).toFixed(2) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const limitPaise = parseRupeesToPaise(amount);
    if (limitPaise === null) return setError('Enter an amount like 5000 or 5000.50');
    setBusy(true);
    setError('');
    try {
      await onSave(key, limitPaise);
    } catch (err) {
      setError(err.fields?.limitPaise?.[0] || err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={existing ? `Change ${key} budget` : 'Set a budget'} onClose={onClose}>
      <form className="form-grid" onSubmit={submit} noValidate>
        {!budgetKey && (
          <label>
            For
            <select value={key} onChange={(e) => setKey(e.target.value)}>
              {KEYS.map((k) => <option key={k} value={k}>{k === 'Overall' ? 'Overall (everything together)' : k}</option>)}
            </select>
          </label>
        )}
        <label>
          Monthly limit (₹)
          <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 5000" inputMode="decimal" />
        </label>
        <p className="muted small">This limit applies to every month. You will see a warning at 80% and again if you go over.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save budget'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
export default function Budgets() {
  const toast = useToast();
  const months = monthOptions(12);
  const [tab, setTab] = useState('budgets');
  const [month, setMonth] = useState(months[0].value);
  const [data, setData] = useState(null);
  const [rules, setRules] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const latest = useRef(0);

  const loadBudgets = useCallback(async () => {
    const id = ++latest.current;
    try {
      const next = await api(`/budgets?month=${month}`);
      if (id === latest.current) { setData(next); setError(''); }
    } catch (e) {
      if (id === latest.current) setError(e.message);
    }
  }, [month]);

  const loadRules = useCallback(() => api('/recurring').then((r) => setRules(r.items)).catch((e) => setError(e.message)), []);

  useEffect(() => { loadBudgets(); }, [loadBudgets]);
  useEffect(() => { loadRules(); }, [loadRules]);

  // ---- budgets
  async function saveBudget(key, limitPaise) {
    setData(await api(`/budgets/${key}?month=${month}`, { method: 'PUT', body: { limitPaise } }));
    setDialog(null);
    toast(`${key} budget saved`, { kind: 'success' });
  }
  async function removeBudget(key) {
    setData(await api(`/budgets/${key}?month=${month}`, { method: 'DELETE' }));
    setDialog(null);
    toast(`${key} budget removed`, { kind: 'success' });
  }

  // ---- recurring
  async function saveRule(payload) {
    const editing = dialog.rule;
    const res = await api(editing ? `/recurring/${editing.id}` : '/recurring', { method: editing ? 'PUT' : 'POST', body: payload });
    setRules(res.items);
    setDialog(null);
    if (!editing) toast(res.createdNow ? `Recurring expense added. ${res.createdNow} expense${res.createdNow === 1 ? '' : 's'} added to your list now.` : 'Recurring expense added', { kind: 'success' });
    else toast('Changes saved', { kind: 'success' });
    loadBudgets(); // new expenses may have changed what is spent
  }
  async function toggleRule(rule) {
    try {
      const res = await api(`/recurring/${rule.id}`, { method: 'PUT', body: { name: rule.name, amountPaise: rule.amountPaise, category: rule.category, endDate: rule.endDate, active: !rule.active } });
      setRules(res.items);
      toast(rule.active ? 'Paused. Nothing will be added until you resume it.' : 'Resumed. Days you missed are skipped.', { kind: 'success' });
      loadBudgets();
    } catch (e) {
      toast(e.message, { kind: 'error' });
    }
  }
  async function deleteRule(rule) {
    const res = await api(`/recurring/${rule.id}`, { method: 'DELETE' });
    setRules(res.items);
    setDialog(null);
    toast('Deleted. Expenses it already added are kept.', { kind: 'success' });
  }

  const overall = data?.budgets.find((b) => b.key === 'Overall');
  const categoryBudgets = data?.budgets.filter((b) => b.key !== 'Overall') ?? [];
  const hasBudget = new Set(data?.budgets.map((b) => b.key));
  const spentWithoutBudget = new Map(data?.unbudgeted.map((u) => [u.category, u.spentPaise]));
  const monthName = months.find((m) => m.value === month)?.label ?? month;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Budgets</h1>
          <p className="muted">Set monthly limits and let regular bills add themselves.</p>
        </div>
        <div className="head-actions">
          {tab === 'budgets' ? (
            <button className="btn-primary" onClick={() => setDialog({ type: 'budget', key: null, existing: null })}>＋ Set a budget</button>
          ) : (
            <button className="btn-primary" onClick={() => setDialog({ type: 'rule', rule: null })}>＋ Recurring expense</button>
          )}
        </div>
      </div>

      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Budgets or recurring">
          <button role="tab" aria-selected={tab === 'budgets'} onClick={() => setTab('budgets')}>Budgets</button>
          <button role="tab" aria-selected={tab === 'recurring'} onClick={() => setTab('recurring')}>Recurring{rules?.length ? ` (${rules.length})` : ''}</button>
        </div>
        {tab === 'budgets' && (
          <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" style={{ width: 'auto' }}>
            {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        )}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {/* =================== BUDGETS =================== */}
      {tab === 'budgets' && (
        <>
          {!data && !error && <p className="muted center">Loading…</p>}

          {data && data.budgets.length === 0 && (
            <div className="empty-state">
              <strong>No budgets yet.</strong>
              <p style={{ marginTop: 6 }}>Set an overall monthly limit, or a limit for a category like Food. You spent {formatINR(data.totalSpentPaise)} in {monthName}.</p>
            </div>
          )}

          {overall && (
            <section className={`card budget-overall budget-card ${overall.status}`}>
              <div className="budget-head">
                <h2 className="section-title" style={{ margin: 0 }}>Overall · {monthName}</h2>
                <div className="rule-actions">
                  <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'budget', key: 'Overall', existing: overall })}>Change</button>
                  <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'remove', key: 'Overall' })}>Remove</button>
                </div>
              </div>
              <div className="budget-amounts">
                <span className="big">{formatINR(overall.spentPaise)} <span className="muted small">of {formatINR(overall.limitPaise)}</span></span>
                <span className={`status-text ${overall.status}`}>{statusText(overall)}</span>
              </div>
              <ProgressBar percent={overall.percent} status={overall.status} label="Overall budget used" />
            </section>
          )}

          {categoryBudgets.length > 0 && (
            <section className="budget-grid">
              {categoryBudgets.map((b) => (
                <article key={b.key} className={`card budget-card ${b.status}`}>
                  <div className="budget-head">
                    <CategoryChip category={b.key} />
                    <span className="muted small">{b.percent}% used</span>
                  </div>
                  <div className="budget-amounts">
                    <strong>{formatINR(b.spentPaise)}</strong>
                    <span className="muted small">of {formatINR(b.limitPaise)}</span>
                  </div>
                  <ProgressBar percent={b.percent} status={b.status} label={`${b.key} budget used`} />
                  <span className={`status-text ${b.status}`}>{statusText(b)}</span>
                  <div className="rule-actions">
                    <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'budget', key: b.key, existing: b })}>Change</button>
                    <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'remove', key: b.key })}>Remove</button>
                  </div>
                </article>
              ))}
            </section>
          )}

          {data && KEYS.some((k) => !hasBudget.has(k)) && (
            <section className="card">
              <h2 className="section-title">Add a budget</h2>
              <div className="add-chips">
                {KEYS.filter((k) => !hasBudget.has(k)).map((k) => (
                  <button key={k} className="add-chip" onClick={() => setDialog({ type: 'budget', key: k, existing: null })}>
                    ＋ {k}
                    {k === 'Overall' ? <small>everything</small> : spentWithoutBudget.has(k) && <small>{formatINR(spentWithoutBudget.get(k))} this month</small>}
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* =================== RECURRING =================== */}
      {tab === 'recurring' && (
        <>
          <p className="info-note">
            These add themselves to your <strong>Personal Expenses</strong> on their dates, whenever you open Settlr. Delete one expense to skip a month. Change a rule and only future expenses are affected.
          </p>
          {!rules && !error && <p className="muted center">Loading…</p>}
          {rules && rules.length === 0 && (
            <div className="empty-state">
              <strong>No recurring expenses yet.</strong>
              <p style={{ marginTop: 6 }}>Add rent, subscriptions or a yearly premium once and stop typing them every month.</p>
            </div>
          )}
          {rules && rules.length > 0 && (
            <section className="card">
              {rules.map((r) => (
                <div className={`rule-row ${r.active ? '' : 'inactive'}`} key={r.id}>
                  <div className="rule-main">
                    <span className="rule-title">{r.name}</span>
                    <div className="row-meta">
                      <CategoryChip category={r.category} />
                      <span className="muted small">{describeRule(r)}</span>
                      {r.status === 'PAUSED' && <span className="chip chip-amber">Paused</span>}
                      {r.status === 'ENDED' && <span className="chip">Ended</span>}
                    </div>
                    <span className="muted small">
                      {r.status === 'ACTIVE' ? `Next: ${prettyDate(r.nextDate)}` : r.lastRunDate ? `Last added: ${prettyDate(r.lastRunDate)}` : 'Nothing added yet'}
                      {r.endDate && ` · ends ${prettyDate(r.endDate)}`}
                    </span>
                  </div>
                  <span className="amount">{formatINR(r.amountPaise)}</span>
                  <div className="rule-actions">
                    <button className="btn-secondary btn-small" onClick={() => setDialog({ type: 'rule', rule: r })}>Edit</button>
                    {r.status !== 'ENDED' && <button className="btn-secondary btn-small" onClick={() => toggleRule(r)}>{r.active ? 'Pause' : 'Resume'}</button>}
                    <button className="btn-danger btn-small" onClick={() => setDialog({ type: 'deleteRule', rule: r })}>Delete</button>
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {dialog?.type === 'budget' && <BudgetModal budgetKey={dialog.key} existing={dialog.existing} onSave={saveBudget} onClose={() => setDialog(null)} />}
      {dialog?.type === 'remove' && (
        <ConfirmModal title={`Remove ${dialog.key} budget?`} message="Your expenses are not affected. You can set the budget again any time." confirmLabel="Remove" onConfirm={() => removeBudget(dialog.key)} onCancel={() => setDialog(null)} />
      )}
      {dialog?.type === 'rule' && (
        <Modal title={dialog.rule ? 'Edit recurring expense' : 'New recurring expense'} onClose={() => setDialog(null)}>
          <RecurringForm initial={dialog.rule} onSubmit={saveRule} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === 'deleteRule' && (
        <ConfirmModal title={`Delete “${dialog.rule.name}”?`} message="It will stop adding expenses. The expenses it already added stay in your list." confirmLabel="Delete" onConfirm={() => deleteRule(dialog.rule)} onCancel={() => setDialog(null)} />
      )}
    </>
  );
}
