/**
 * FILE: client/src/components/ExpenseForm.jsx
 *
 * WHAT:  The add / edit form for ONE expense: name, amount, category, date.
 *
 * HOW:   - `initial` is null for a new expense, or the expense being edited.
 *        - amount is typed in RUPEES ("250.50") and converted to whole PAISE with
 *          parseRupeesToPaise before it is sent. The server only accepts paise.
 *        - We check the basics in the browser (instant feedback), and ALSO show the
 *          server's own field errors if it rejects the data (the server is the real judge).
 *        - onSubmit(data) is given by the parent page; if it throws, we show the message.
 *
 * CONNECTS TO: pages/PersonalExpenses.jsx (inside a Modal), lib/money.js, lib/categories.js.
 */
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES } from '../lib/categories.js';
import { todayISO } from '../lib/dates.js';
import { parseRupeesToPaise } from '../lib/money.js';

export default function ExpenseForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? (initial.amountPaise / 100).toFixed(2) : '');
  const [category, setCategory] = useState(initial?.category ?? 'Food');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => {
    nameRef.current?.focus(); // put the cursor in the first box
  }, []);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    const amountPaise = parseRupeesToPaise(amount);
    if (!name.trim()) next.name = 'Enter a name';
    if (amountPaise === null) next.amount = 'Enter an amount like 250 or 250.50';
    if (!date) next.date = 'Pick a date';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), amountPaise, category, date });
    } catch (err) {
      const server = err.fields || {};
      setErrors({ name: server.name?.[0], amount: server.amountPaise?.[0], date: server.date?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Name
        <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lunch, Metro card" maxLength={100} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label>
        Amount (₹)
        <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
        {errors.amount && <span className="field-error">{errors.amount}</span>}
      </label>
      <div className="form-row">
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </label>
      </div>
      {formError && !errors.name && !errors.amount && !errors.date && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}
