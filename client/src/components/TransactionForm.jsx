/**
 * FILE: client/src/components/TransactionForm.jsx
 *
 * WHAT:  Record money going INTO a holding ("Invest") or coming OUT of it ("Withdraw"): amount, date, an
 *        optional note.
 *
 * THE RULE shown under the date (it is how the value stays right): if the date is on or before the day
 * you last updated the value, Settlr assumes the money is already inside that value. Money dated after
 * it changes the value. The server also refuses to withdraw more than the holding is worth.
 *
 * PROPS: kind ('BUY' | 'SELL'), valueDate (when the value was last typed), onSubmit(payload), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { prettyDate, todayISO } from '../lib/dates.js';
import { parseRupeesToPaise } from '../lib/money.js';

export default function TransactionForm({ kind, valueDate, onSubmit, onCancel }) {
  const buying = kind === 'BUY';
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    const next = {};
    if (amountPaise === null) next.amount = 'Enter an amount like 5000 or 5000.50';
    if (!date) next.date = 'Pick a date';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({ kind, amountPaise, date, ...(note.trim() ? { note: note.trim() } : {}) });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ amount: f.amountPaise?.[0], date: f.date?.[0] });
      setFormError(Object.keys(f).length ? '' : err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <div className="form-row">
        <label>
          {buying ? 'Amount invested (₹)' : 'Amount withdrawn (₹)'}
          <input ref={ref} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </label>
        <label>
          Date
          <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </label>
      </div>
      <label>
        Note, optional
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={buying ? 'e.g. Bonus top-up' : 'e.g. Redeemed for laptop'} maxLength={100} />
      </label>
      <p className="hint">
        The value was last updated on {prettyDate(valueDate)}. Money dated on or before then is assumed to be inside that value already; money dated after it {buying ? 'adds to' : 'comes off'} the value.
      </p>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : buying ? 'Record investment' : 'Record withdrawal'}</button>
      </div>
    </form>
  );
}
