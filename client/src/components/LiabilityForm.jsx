/**
 * FILE: client/src/components/LiabilityForm.jsx
 *
 * WHAT:  Add or update something you owe (a loan, a credit card balance): a name, the type, and the
 *        amount STILL owed. Update the amount whenever it changes; it is subtracted from your net worth.
 * PROPS: initial (liability or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { LIABILITY_TYPES, rupeesToPaise } from '../lib/wealth.js';

export default function LiabilityForm({ initial, onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState(initial?.type ?? 'Home loan');
  const [owed, setOwed] = useState(initial ? (initial.outstandingPaise / 100).toFixed(2) : '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const outstandingPaise = rupeesToPaise(owed, { allowZero: true });
    const next = {};
    if (!name.trim()) next.name = 'Enter a name';
    if (outstandingPaise === null) next.owed = 'Enter what is still owed, like 2500000';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), type, outstandingPaise });
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name?.[0], owed: f.outstandingPaise?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Name
        <input ref={ref} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Home loan, HDFC credit card" maxLength={80} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <div className="form-row">
        <label>
          Type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {LIABILITY_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label>
          Still owed (₹)
          <input value={owed} onChange={(e) => setOwed(e.target.value)} placeholder="0.00" inputMode="decimal" />
          {errors.owed && <span className="field-error">{errors.owed}</span>}
        </label>
      </div>
      <p className="hint">Enter only what is left to pay. Update it when it changes, and remove it once it is paid off.</p>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add liability'}</button>
      </div>
    </form>
  );
}
