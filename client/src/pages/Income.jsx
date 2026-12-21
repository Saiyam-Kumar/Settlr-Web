/**
 * FILE: client/src/pages/Income.jsx
 *
 * WHAT:  What came in, next to what went out. For the month you pick you see your income entries, how
 *        much you SPENT (personal expenses, the same figure Budgets uses), how much you SAVED
 *        (income minus spending) and your savings rate, plus a six-month income-versus-spending chart.
 *
 * HOW IT WORKS:
 *   - One request (GET /api/income?month=...) returns the whole picture; every change (add, edit,
 *     delete) answers with the same shape, so the screen just replaces `data`.
 *   - Delete has an Undo toast (it adds the same entry back), like personal expenses.
 *   - Saved can be negative (you spent more than you earned); it is shown in red.
 *   - Recurring rent and subscriptions that are due count as spending (the server adds them first).
 *
 * CONNECTS TO: api.js -> server/routes/income.js; IncomeForm, PairBars, Modal, Toast.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import CategoryChip from '../components/CategoryChip.jsx';
import CountUp from '../components/CountUp.jsx';
import IncomeForm from '../components/IncomeForm.jsx';
import Modal from '../components/Modal.jsx';
import PairBars from '../components/PairBars.jsx';
import { useToast } from '../components/Toast.jsx';
import { monthOptions, prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';
import { gainClass } from '../lib/wealth.js';

export default function Income() {
  const toast = useToast();
  const months = monthOptions(12);
  const [month, setMonth] = useState(months[0].value);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // null | { entry } (entry null = new)
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const next = await api(`/income?month=${month}`);
      if (id === latest.current) { setData(next); setError(''); }
    } catch (e) {
      if (id === latest.current) setError(e.message);
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  async function save(payload) {
    const entry = dialog.entry;
    const next = await api(entry ? `/income/${entry.id}?month=${month}` : `/income?month=${month}`, { method: entry ? 'PUT' : 'POST', body: payload });
    setData(next);
    setDialog(null);
    toast(entry ? 'Changes saved' : 'Income added', { kind: 'success' });
  }

  async function remove(entry) {
    try {
      setData(await api(`/income/${entry.id}?month=${month}`, { method: 'DELETE' }));
    } catch (e) {
      return toast(e.message, { kind: 'error' });
    }
    toast(`Deleted "${entry.source}"`, {
      actionLabel: 'Undo',
      onAction: () =>
        api(`/income?month=${month}`, { method: 'POST', body: { source: entry.source, amountPaise: entry.amountPaise, category: entry.category, date: entry.date } })
          .then(setData)
          .catch((e) => toast(e.message, { kind: 'error' })),
    });
  }

  const monthName = months.find((m) => m.value === month)?.label ?? month;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Income</h1>
          <p className="muted">See what came in, what you spent and what you kept.</p>
        </div>
        <div className="head-actions">
          <button className="btn-primary" onClick={() => setDialog({ entry: null })}>＋ Add income</button>
        </div>
      </div>

      <div className="toolbar">
        <span className="muted small">Spending here means your personal expenses. Shared trip costs are not included.</span>
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" style={{ width: 'auto' }}>
          {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p className="muted center">Loading…</p>}

      {data && (
        <>
          <div className="stat-grid">
            <div className="card stat-card" style={{ '--tint': '#10b981' }}>
              <span className="stat-icon">↓</span>
              <span className="stat-label">Income</span>
              <span className="stat-value pos"><CountUp to={data.totalPaise} format={formatINR} /></span>
              <span className="muted small">{monthName}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': '#6366f1' }}>
              <span className="stat-icon">↑</span>
              <span className="stat-label">Spent</span>
              <span className="stat-value"><CountUp to={data.spentPaise} format={formatINR} /></span>
              <span className="muted small">Personal expenses</span>
            </div>
            <div className="card stat-card" style={{ '--tint': data.savedPaise >= 0 ? '#10b981' : '#ef4444' }}>
              <span className="stat-icon">＝</span>
              <span className="stat-label">Saved</span>
              <span className={`stat-value ${gainClass(data.savedPaise)}`}>
                {data.savedPaise < 0 ? '-' : ''}<CountUp to={Math.abs(data.savedPaise)} format={formatINR} />
              </span>
              <span className="muted small">{data.savedPaise < 0 ? 'You spent more than you earned' : 'Income minus spending'}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': '#f59e0b' }}>
              <span className="stat-icon">%</span>
              <span className="stat-label">Savings rate</span>
              <span className={`stat-value ${gainClass(data.savingsRate ?? 0)}`}>{data.savingsRate === null ? '—' : `${data.savingsRate}%`}</span>
              <span className="muted small">{data.savingsRate === null ? 'Add income to see this' : 'Of your income'}</span>
            </div>
          </div>

          <section className="card">
            <h2 className="section-title">Income and spending, last 6 months</h2>
            <PairBars data={data.byMonth} />
          </section>

          <section className="card">
            <h2 className="section-title">Income in {monthName}</h2>
            {data.items.length === 0 && (
              <div className="empty-state">No income recorded for {monthName}. Add your salary or any other money that came in.</div>
            )}
            {data.items.map((i) => (
              <div className="income-row" key={i.id}>
                <div className="income-main">
                  <span className="expense-title" style={{ fontWeight: 600 }}>{i.source}</span>
                  <div className="row-meta">
                    <span className="chip chip-green">{i.category}</span>
                    <span className="muted small">{prettyDate(i.date)}</span>
                  </div>
                </div>
                <span className="income-amount">+{formatINR(i.amountPaise)}</span>
                <div className="rule-actions">
                  <button className="btn-secondary btn-small" onClick={() => setDialog({ entry: i })}>Edit</button>
                  <button className="btn-danger btn-small" onClick={() => remove(i)}>Delete</button>
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {dialog && (
        <Modal title={dialog.entry ? 'Edit income' : 'Add income'} onClose={() => setDialog(null)}>
          <IncomeForm initial={dialog.entry} onSubmit={save} onCancel={() => setDialog(null)} />
        </Modal>
      )}
    </>
  );
}
