/**
 * FILE: client/src/components/GoalForm.jsx
 *
 * WHAT:  Add or edit a savings goal: a name, the amount you are aiming for, and an optional target date.
 *        Progress comes from the holdings you link to the goal afterwards.
 * PROPS: initial (goal or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { parseRupeesToPaise } from '../lib/money.js';

export default function GoalForm({ initial, onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(initial ? (initial.targetPaise / 100).toFixed(2) : '');
  const [hasDate, setHasDate] = useState(Boolean(initial?.targetDate));
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const targetPaise = parseRupeesToPaise(target);
    const next = {};
    if (!name.trim()) next.name = 'Enter a name';
    if (targetPaise === null) next.target = 'Enter an amount like 300000';
    if (hasDate && !targetDate) next.targetDate = 'Pick a date, or untick "Has a target date"';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), targetPaise, targetDate: hasDate ? targetDate : null });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name?.[0], target: f.targetPaise?.[0], targetDate: f.targetDate?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Goal
        <input ref={ref} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund, Europe trip, Down payment" maxLength={80} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label>
        Amount you are aiming for (₹)
        <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 300000" inputMode="decimal" />
        {errors.target && <span className="field-error">{errors.target}</span>}
      </label>
      <label className="check-row">
        <input type="checkbox" checked={hasDate} onChange={(e) => setHasDate(e.target.checked)} />
        Has a target date
      </label>
      {hasDate && (
        <label>
          Target date
          <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          {errors.targetDate && <span className="field-error">{errors.targetDate}</span>}
        </label>
      )}
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add goal'}</button>
      </div>
    </form>
  );
}
