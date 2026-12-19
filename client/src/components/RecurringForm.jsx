/**
 * FILE: client/src/components/RecurringForm.jsx
 *
 * WHAT:  Add or edit a RECURRING expense rule: something that adds itself to your personal
 *        expenses on a schedule (rent, Netflix, an insurance premium).
 *
 * CREATING:  name, amount, category, how often (weekly / monthly / yearly), the first date, and
 *            an optional end date.
 * EDITING:   only name, amount, category and end date can change. How often and the first date are
 *            shown but locked: changing them would rewrite which days already have an expense
 *            (delete the rule and make a new one instead). The server enforces this too.
 *
 * A start date of today or earlier adds those expenses immediately; the hint under the date says so.
 * An end date is optional: leave it empty for "never ends".
 *
 * PROPS: initial (rule to edit, or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES } from '../lib/categories.js';
import { todayISO } from '../lib/dates.js';
import { parseRupeesToPaise } from '../lib/money.js';
import { FREQUENCY_LABELS, describeRule } from '../lib/recurring.js';

export default function RecurringForm({ initial, onSubmit, onCancel }) {
  const editing = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? (initial.amountPaise / 100).toFixed(2) : '');
  const [category, setCategory] = useState(initial?.category ?? 'Bills');
  const [frequency, setFrequency] = useState(initial?.frequency ?? 'MONTHLY');
  const [startDate, setStartDate] = useState(initial?.startDate ?? todayISO());
  const [hasEnd, setHasEnd] = useState(Boolean(initial?.endDate));
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);
  useEffect(() => nameRef.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    const next = {};
    if (!name.trim()) next.name = 'Enter a name';
    if (amountPaise === null) next.amount = 'Enter an amount like 15000 or 649.50';
    if (!editing && !startDate) next.startDate = 'Pick the first date';
    if (hasEnd && !endDate) next.endDate = 'Pick an end date, or untick "Ends on"';
    if (hasEnd && endDate && startDate && endDate < startDate) next.endDate = 'The end date cannot be before the start date';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const common = { name: name.trim(), amountPaise, category, endDate: hasEnd ? endDate : null };
      await onSubmit(editing ? { ...common, active: initial.active } : { ...common, frequency, startDate });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name?.[0], amount: f.amountPaise?.[0], startDate: f.startDate?.[0], endDate: f.endDate?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Name
        <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent, Netflix, Insurance" maxLength={100} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>

      <div className="form-row">
        <label>
          Amount (₹)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>

      {editing ? (
        <p className="locked-note">
          <strong>{describeRule(initial)}</strong> starting {initial.startDate}. To change how often it repeats, delete this and make a new one.
        </p>
      ) : (
        <div className="form-row">
          <label>
            Repeats
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {Object.entries(FREQUENCY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            First date
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            {errors.startDate && <span className="field-error">{errors.startDate}</span>}
          </label>
        </div>
      )}
      {!editing && <p className="muted small">A first date of today or earlier adds those expenses right away. Later ones appear on their dates.</p>}

      <label className="check-row">
        <input type="checkbox" checked={hasEnd} onChange={(e) => setHasEnd(e.target.checked)} />
        Ends on a date
      </label>
      {hasEnd && (
        <label>
          Last date
          <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          {errors.endDate && <span className="field-error">{errors.endDate}</span>}
        </label>
      )}

      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add recurring expense'}</button>
      </div>
    </form>
  );
}
