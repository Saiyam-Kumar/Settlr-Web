/**
 * FILE: client/src/components/HoldingForm.jsx
 *
 * WHAT:  Add a holding, or rename / re-type an existing one.
 *
 * ADDING asks for:
 *   name and kind          "Nifty 50 index fund", Mutual fund
 *   what it is worth NOW   copy it from your broker or bank app (Settlr does not fetch prices)
 *   what you put in        OPTIONAL: the total you invested and roughly when. With it, Settlr can show
 *                          your gain and your annual return. Without it, only the value is tracked.
 * More purchases (a monthly SIP, a top-up) are added later on the holding's own page.
 *
 * EDITING changes only the name and kind. The value has its own "Update value" button, because
 * changing a value and renaming are different acts.
 *
 * PROPS: initial (holding or null), onSubmit(payload) (may throw), onCancel
 */
import { useEffect, useRef, useState } from 'react';
import { todayISO } from '../lib/dates.js';
import { HOLDING_TYPES, rupeesToPaise } from '../lib/wealth.js';

export default function HoldingForm({ initial, onSubmit, onCancel }) {
  const editing = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState(initial?.type ?? 'MUTUAL_FUND');
  const [value, setValue] = useState('');
  const [invested, setInvested] = useState('');
  const [investedDate, setInvestedDate] = useState(todayISO());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!name.trim()) next.name = 'Enter a name';
    let valuePaise;
    let investedPaise;
    if (!editing) {
      valuePaise = rupeesToPaise(value, { allowZero: true });
      if (valuePaise === null) next.value = 'Enter what it is worth now, like 50000 or 0';
      if (invested.trim()) {
        investedPaise = rupeesToPaise(invested);
        if (investedPaise === null) next.invested = 'Enter an amount like 40000';
        if (!investedDate) next.investedDate = 'Pick the date';
      }
    }
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await onSubmit(
        editing
          ? { name: name.trim(), type }
          : { name: name.trim(), type, valuePaise, ...(investedPaise ? { investedPaise, investedDate } : {}) },
      );
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name?.[0], value: f.valuePaise?.[0], invested: f.investedPaise?.[0], investedDate: f.investedDate?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>
        Name
        <input ref={ref} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nifty 50 index fund, HDFC FD, Gold coins" maxLength={80} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label>
        Kind
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(HOLDING_TYPES).map(([value, t]) => <option key={value} value={value}>{t.label}</option>)}
        </select>
      </label>

      {!editing && (
        <>
          <label>
            Worth today (₹)
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Copy it from your broker or bank app" inputMode="decimal" />
            {errors.value && <span className="field-error">{errors.value}</span>}
          </label>
          <div className="form-row">
            <label>
              Total you invested (₹), optional
              <input value={invested} onChange={(e) => setInvested(e.target.value)} placeholder="e.g. 40000" inputMode="decimal" />
              {errors.invested && <span className="field-error">{errors.invested}</span>}
            </label>
            <label>
              Invested around
              <input type="date" value={investedDate} max={todayISO()} onChange={(e) => setInvestedDate(e.target.value)} disabled={!invested.trim()} />
              {errors.investedDate && <span className="field-error">{errors.investedDate}</span>}
            </label>
          </div>
          <p className="hint">With what you invested, Settlr shows your gain and your yearly return. You can add more purchases later, one by one or as a SIP.</p>
        </>
      )}

      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add holding'}</button>
      </div>
    </form>
  );
}
