/**
 * FILE: client/src/components/TripExpenseForm.jsx
 *
 * WHAT:  The add / edit form for ONE shared trip expense: what, how much, who PAID, and HOW it
 *        is split between people, with a LIVE PREVIEW of everyone's share while you type.
 *
 * THE FOUR SPLIT MODES (same as the server):
 *          Equally   everyone ticked pays the same
 *          Exact     you type each person's amount; they must add up to the total
 *          Percent   you type each person's percentage; they must add up to 100
 *          Shares    you type a share count (2 shares pays double 1 share)
 *
 * HOW IT WORKS:
 *   - `selected` says who is in the split; `values` holds what was typed for each person (as
 *     text, because people type "12." on the way to "12.5").
 *   - Every render we build `inputs` from those and call computeSplit() (lib/split.js, a copy of
 *     the server's). If it works we show each share; if not we show WHY ("Percentages add up
 *     to 90%...") instead of a scary error.
 *   - On save we send only HOW to split (mode + inputs). The SERVER recomputes the shares, so
 *     the preview is a convenience, never the source of truth.
 *   - Exact amounts are typed in rupees and sent as paise.
 *
 * PROPS:  members [{id,name}], meId (default payer), initial (expense to edit, or null),
 *         submitLabel, onSubmit(payload) (may throw), onCancel
 * CONNECTS TO: pages/TripDetail.jsx (inside a wide Modal), lib/split.js, lib/money.js.
 */
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES } from '../lib/categories.js';
import { todayISO } from '../lib/dates.js';
import { formatINR, parseRupeesToPaise } from '../lib/money.js';
import { computeSplit } from '../lib/split.js';
import Avatar from './Avatar.jsx';

const MODES = [
  { id: 'EQUAL', label: 'Equally', help: 'Everyone ticked pays the same amount.' },
  { id: 'EXACT', label: 'Exact', help: 'Type what each person owes. The amounts must add up to the total.' },
  { id: 'PERCENT', label: 'Percent', help: 'Type each person’s percentage. They must add up to 100%.' },
  { id: 'SHARES', label: 'Shares', help: 'Type a number of shares for each person. 2 shares pays double 1 share.' },
];

/** The text a field starts with when editing an existing expense. */
function startText(mode, value) {
  if (value === undefined || value === null) return '';
  return mode === 'EXACT' ? (value / 100).toFixed(2) : String(value);
}

/** "12.5" -> 1250 paise. Empty counts as 0 (a person may owe nothing). Invalid text -> NaN. */
function exactToPaise(text) {
  if (text.trim() === '') return 0;
  const cleaned = text.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN;
  return Math.round(Number(cleaned) * 100);
}

const sum = (list) => list.reduce((s, n) => s + n, 0);

export default function TripExpenseForm({ members, meId, initial, submitLabel, onSubmit, onCancel }) {
  const memberIds = members.map((m) => m.id);
  // The people (and typed values) of the expense being edited; fall back to its shares if no inputs were saved
  const initialInputs = initial ? (initial.inputs?.length ? initial.inputs : initial.shares.map((s) => ({ memberId: s.memberId }))) : [];
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? (initial.amountPaise / 100).toFixed(2) : '');
  const [category, setCategory] = useState(initial?.category ?? 'Food');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [payer, setPayer] = useState(initial?.payerMemberId ?? (memberIds.includes(meId) ? meId : memberIds[0]));
  const [mode, setMode] = useState(initial?.splitMode ?? 'EQUAL');

  // Who is in the split: everyone by default, or the people of the expense being edited
  const [selected, setSelected] = useState(() => {
    const inSplit = new Set(initial ? initialInputs.map((i) => i.memberId) : memberIds);
    return Object.fromEntries(memberIds.map((id) => [id, inSplit.has(id)]));
  });
  const [values, setValues] = useState(() => {
    const out = Object.fromEntries(memberIds.map((id) => [id, '']));
    initialInputs.forEach((i) => (out[i.memberId] = startText(initial.splitMode, i.value)));
    return out;
  });

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);
  useEffect(() => nameRef.current?.focus(), []);

  const amountPaise = parseRupeesToPaise(amount);
  const participants = members.filter((m) => selected[m.id]);

  // ---- the live calculation -------------------------------------------------
  // (cheap enough to redo on every keystroke, so no caching to get wrong)
  const calc = (() => {
    if (participants.length === 0) return { error: 'Tick at least one person.' };
    if (amountPaise === null) return { idle: 'Enter an amount to see the split.' };

    const numbers = participants.map((m) => (mode === 'EXACT' ? exactToPaise(values[m.id]) : Number(values[m.id] === '' ? 0 : values[m.id])));
    if (mode !== 'EQUAL' && numbers.some((n) => Number.isNaN(n))) return { error: mode === 'EXACT' ? 'Amounts must be numbers like 250 or 250.50.' : 'Enter numbers only.' };

    const inputs = participants.map((m, i) => ({ memberId: m.id, value: mode === 'EQUAL' ? undefined : numbers[i] }));
    // A short running total, so people can see how far off they are while typing
    const total = sum(numbers.map((n) => (Number.isFinite(n) ? n : 0)));
    try {
      const shares = computeSplit(mode, amountPaise, inputs);
      return { inputs, shares: new Map(shares.map((s) => [s.memberId, s.paise])), total };
    } catch (e) {
      return { error: e.message, inputs, total };
    }
  })();

  const status = (() => {
    if (calc.idle) return { text: calc.idle, kind: '' };
    if (calc.error) return { text: calc.error, kind: 'bad' };
    if (mode === 'EXACT') return { text: `${formatINR(calc.total)} of ${formatINR(amountPaise)} assigned`, kind: 'ok' };
    if (mode === 'PERCENT') return { text: `${Number(calc.total.toFixed(2))}% of 100%`, kind: 'ok' };
    if (mode === 'SHARES') return { text: `${Number(calc.total.toFixed(2))} shares in total`, kind: 'ok' };
    return { text: `${participants.length} ${participants.length === 1 ? 'person' : 'people'}, ${formatINR(amountPaise)} in total`, kind: 'ok' };
  })();

  // ---- changing things ------------------------------------------------------
  function changeMode(next) {
    if (next === mode) return;
    setMode(next);
    // Start each mode from a sensible blank: shares default to 1 each, the others to empty
    setValues(Object.fromEntries(memberIds.map((id) => [id, next === 'SHARES' ? '1' : ''])));
  }

  /** "Split evenly" for Exact and Percent: fills the boxes so they add up perfectly. */
  function fillEvenly() {
    if (!participants.length) return;
    const next = { ...values };
    if (mode === 'EXACT' && amountPaise !== null) {
      computeSplit('EQUAL', amountPaise, participants.map((m) => ({ memberId: m.id }))).forEach((s) => (next[s.memberId] = (s.paise / 100).toFixed(2)));
    } else if (mode === 'PERCENT') {
      const hundredths = Math.floor(10000 / participants.length);
      const extra = 10000 - hundredths * participants.length; // the first person takes the leftover
      participants.forEach((m, i) => (next[m.id] = ((hundredths + (i === 0 ? extra : 0)) / 100).toFixed(2)));
    }
    setValues(next);
  }

  // ---- saving ---------------------------------------------------------------
  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!name.trim()) next.name = 'Enter a name';
    if (amountPaise === null) next.amount = 'Enter an amount like 250 or 250.50';
    if (!date) next.date = 'Pick a date';
    if (!payer) next.payer = 'Choose who paid';
    if (calc.error) next.split = calc.error;
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(), amountPaise, category, date, payerMemberId: payer, splitMode: mode,
        inputs: calc.inputs.map((i) => (mode === 'EQUAL' ? { memberId: i.memberId } : i)),
      });
    } catch (err) {
      const server = err.fields || {};
      setErrors({ name: server.name?.[0], amount: server.amountPaise?.[0], date: server.date?.[0], payer: server.payerMemberId?.[0], split: server.inputs?.[0] });
      setFormError(err.message);
      setBusy(false);
    }
  }

  const needsValue = mode !== 'EQUAL';
  const unit = mode === 'EXACT' ? '₹' : mode === 'PERCENT' ? '%' : 'shares';

  return (
    <form className="trip-form" onSubmit={submit} noValidate>
      <label>
        What was it for?
        <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hotel, Dinner, Cab" maxLength={100} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>

      <div className="form-row">
        <label>
          Amount (₹)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </label>
        <label>
          Paid by
          <select value={payer} onChange={(e) => setPayer(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}{m.id === meId ? ' (you)' : ''}</option>
            ))}
          </select>
          {errors.payer && <span className="field-error">{errors.payer}</span>}
        </label>
      </div>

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

      <div className="form-grid" style={{ gap: 10 }}>
        <span className="stat-label">Split</span>
        <div className="split-tabs" role="group" aria-label="How to split">
          {MODES.map((m) => (
            <button key={m.id} type="button" className="split-tab" aria-pressed={mode === m.id} onClick={() => changeMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="split-help">{MODES.find((m) => m.id === mode).help}</p>

        <div className="split-people">
          {members.map((m) => {
            const on = selected[m.id];
            const share = calc.shares?.get(m.id);
            return (
              <div key={m.id} className={`split-row ${on ? '' : 'off'} ${needsValue ? '' : 'no-value'}`}>
                <label className="split-person">
                  <input type="checkbox" checked={on} onChange={(e) => setSelected({ ...selected, [m.id]: e.target.checked })} />
                  <Avatar name={m.name} size={26} />
                  <span className="name">{m.name}{m.id === meId ? ' (you)' : ''}</span>
                </label>
                {needsValue && (
                  <input
                    className="value"
                    value={values[m.id]}
                    disabled={!on}
                    onChange={(e) => setValues({ ...values, [m.id]: e.target.value })}
                    inputMode="decimal"
                    placeholder={unit}
                    aria-label={`${m.name}: ${unit}`}
                  />
                )}
                <span className="split-share num">{on && share !== undefined ? formatINR(share) : '—'}</span>
              </div>
            );
          })}
        </div>

        <div className="split-footer">
          <span className={`split-status ${status.kind}`} role="status">{status.text}</span>
          <div className="split-tools">
            {(mode === 'EXACT' || mode === 'PERCENT') && (
              <button type="button" className="btn-secondary btn-small" onClick={fillEvenly}>Fill evenly</button>
            )}
            <button type="button" className="btn-secondary btn-small" onClick={() => setSelected(Object.fromEntries(memberIds.map((id) => [id, true])))}>Select all</button>
          </div>
        </div>
        {errors.split && !calc.error && <span className="field-error">{errors.split}</span>}
      </div>

      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}
