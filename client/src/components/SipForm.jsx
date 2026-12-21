/**
 * FILE: client/src/components/SipForm.jsx
 *
 * WHAT:  Add or edit a SIP plan on a holding: "₹5,000 on the 5th of every month".
 *
 * IMPORTANT (said in the form too): Settlr only RECORDS the plan. Set up the real SIP with your fund
 * house or broker; add it here so your invested total and value stay up to date by themselves.
 *
 * CREATING: amount, how often, first date, optional end date. A first date of today or earlier records
 *           those instalments right away. EDITING: amount and end date (how often and the first date are fixed).
 * PROPS: initial (plan or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { prettyDate, todayISO } from '../lib/dates.js';
import { parseRupeesToPaise } from '../lib/money.js';
import { FREQUENCY_LABELS, describeRule } from '../lib/recurring.js';

export default function SipForm({ initial, onSubmit, onCancel }) {
  const editing = Boolean(initial);
  const [amount, setAmount] = useState(initial ? (initial.amountPaise / 100).toFixed(2) : '');
  const [frequency, setFrequency] = useState(initial?.frequency ?? 'MONTHLY');
  const [startDate, setStartDate] = useState(initial?.startDate ?? todayISO());
  const [hasEnd, setHasEnd] = useState(Boolean(initial?.endDate));
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    const next = {};
    if (amountPaise === null) next.amount = 'Enter the instalment, like 5000';
    if (!editing && !startDate) next.startDate = 'Pick the first date';
    if (hasEnd && !endDate) next.endDate = 'Pick an end date, or untick "Ends on a date"';
    if (hasEnd && endDate && startDate && endDate < startDate) next.endDate = 'The end date cannot be before the start date';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const common = { amountPaise, endDate: hasEnd ? endDate : null };
      await onSubmit(editing ? { ...common, active: initial.active } : { ...common, frequency, startDate });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ amount: f.amountPaise?.[0], startDate: f.startDate?.[0], endDate: f.endDate?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Instalment (₹)
        <input ref={ref} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 5000" inputMode="decimal" />
        {errors.amount && <span className="field-error">{errors.amount}</span>}
      </label>
      {editing ? (
        <p className="locked-note"><strong>{describeRule(initial)}</strong> starting {prettyDate(initial.startDate)}. To change how often it repeats, delete this plan and add a new one.</p>
      ) : (
        <div className="form-row">
          <label>
            Repeats
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {Object.entries(FREQUENCY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            First instalment
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            {errors.startDate && <span className="field-error">{errors.startDate}</span>}
          </label>
        </div>
      )}
      <label className="check-row">
        <input type="checkbox" checked={hasEnd} onChange={(e) => setHasEnd(e.target.checked)} />
        Ends on a date
      </label>
      {hasEnd && (
        <label>
          Last instalment
          <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          {errors.endDate && <span className="field-error">{errors.endDate}</span>}
        </label>
      )}
      <p className="hint">Settlr only records this plan. Set up the real SIP with your fund house or broker. A first date of today or earlier records those instalments right away.</p>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add SIP'}</button>
      </div>
    </form>
  );
}
