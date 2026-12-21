/**
 * FILE: client/src/components/IncomeForm.jsx
 *
 * WHAT:  Add or edit one income entry: where it came from, how much, what kind, and the date.
 * PROPS: initial (entry to edit, or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { todayISO } from '../lib/dates.js';
import { parseRupeesToPaise } from '../lib/money.js';
import { INCOME_CATEGORIES } from '../lib/wealth.js';

export default function IncomeForm({ initial, onSubmit, onCancel }) {
  const [source, setSource] = useState(initial?.source ?? '');
  const [amount, setAmount] = useState(initial ? (initial.amountPaise / 100).toFixed(2) : '');
  const [category, setCategory] = useState(initial?.category ?? 'Salary');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    const next = {};
    if (!source.trim()) next.source = 'Enter where it came from';
    if (amountPaise === null) next.amount = 'Enter an amount like 85000 or 1200.50';
    if (!date) next.date = 'Pick a date';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({ source: source.trim(), amountPaise, category, date });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ source: f.source?.[0], amount: f.amountPaise?.[0], date: f.date?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Source
        <input ref={ref} value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Acme Ltd salary, Freelance, FD interest" maxLength={100} />
        {errors.source && <span className="field-error">{errors.source}</span>}
      </label>
      <div className="form-row">
        <label>
          Amount (₹)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </label>
        <label>
          Type
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {INCOME_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label>
        Date received
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        {errors.date && <span className="field-error">{errors.date}</span>}
      </label>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add income'}</button>
      </div>
    </form>
  );
}
