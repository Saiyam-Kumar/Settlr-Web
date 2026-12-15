/**
 * FILE: client/src/components/SplitDemo.jsx
 *
 * WHAT:  A WORKING bill splitter you can play with on the landing page: pick a total, tick
 *        who shares it, choose Equally / Exact / Percent / Shares and watch everyone's share
 *        change live, always adding up to exactly the total.
 *
 * WHY IT IS REAL: it uses the very same computeSplit() as the real app (lib/split.js), so
 *        the demo is not a mock-up. This is the logic that guarantees no paisa ever goes
 *        missing. Try Equally with ₹100: the shares are 33.34, 33.33, 33.33 (still exactly 100).
 *
 * HOW IT'S BUILT:
 *   - state: total (text), mode, per-person values, and which people are ticked
 *   - useMemo recalculates the result only when one of those changes
 *   - EXACT values are typed in rupees; we convert to paise (x100) because computeSplit
 *     works in whole paise
 *   - if the input is invalid, computeSplit throws a SplitError with a friendly message;
 *     we catch it and show the message instead of results
 */
import { useMemo, useState } from 'react';
import { formatINR, parseRupeesToPaise } from '../lib/money.js';
import { computeSplit, SplitError } from '../lib/split.js';

const PEOPLE = [
  { name: 'Saiyam', color: '#6366f1' },
  { name: 'Stuti', color: '#ec4899' },
  { name: 'Krish', color: '#10b981' },
  { name: 'Akhil', color: '#f59e0b' },
];
const MODES = [
  { id: 'EQUAL', label: 'Equally' },
  { id: 'EXACT', label: 'Exact ₹' },
  { id: 'PERCENT', label: 'Percent' },
  { id: 'SHARES', label: 'Shares' },
];
// Sensible starting values for each mode (they add up for the default ₹3,000)
const PRESETS = {
  EQUAL: ['', '', '', ''],
  EXACT: ['1000', '1000', '500', '500'],
  PERCENT: ['40', '30', '20', '10'],
  SHARES: ['2', '1', '1', '1'],
};
const UNIT = { EXACT: '₹', PERCENT: '%', SHARES: 'shares' };

export default function SplitDemo() {
  const [total, setTotal] = useState('3000');
  const [mode, setMode] = useState('EQUAL');
  const [values, setValues] = useState(PRESETS.EQUAL);
  const [on, setOn] = useState([true, true, true, true]);

  function chooseMode(id) {
    setMode(id);
    setValues(PRESETS[id]);
  }

  const outcome = useMemo(() => {
    const totalPaise = parseRupeesToPaise(total);
    if (totalPaise === null) return { error: 'Enter a total like 3000 or 1250.50' };

    const inputs = [];
    for (let i = 0; i < PEOPLE.length; i++) {
      if (!on[i]) continue;
      let value = 1;
      if (mode !== 'EQUAL') {
        const n = Number(values[i]);
        if (values[i].trim() === '' || Number.isNaN(n)) return { error: `Enter a number for ${PEOPLE[i].name}` };
        value = mode === 'EXACT' ? Math.round(n * 100) : n; // exact amounts go in as paise
      }
      inputs.push({ memberId: i, value });
    }

    try {
      return { totalPaise, shares: computeSplit(mode, totalPaise, inputs) };
    } catch (e) {
      if (e instanceof SplitError) return { error: e.message };
      throw e;
    }
  }, [total, mode, values, on]);

  return (
    <div className="card l-demo reveal">
      <div className="demo-left">
        <label>
          Total bill (₹)
          <input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" aria-label="Total bill" />
        </label>

        <div className="mode-tabs" role="tablist" aria-label="Split mode">
          {MODES.map((m) => (
            <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => chooseMode(m.id)} role="tab" aria-selected={mode === m.id}>
              {m.label}
            </button>
          ))}
        </div>

        <div className="stack" style={{ gap: 12 }}>
          {PEOPLE.map((p, i) => (
            <div className="person-row" key={p.name}>
              <input
                type="checkbox"
                checked={on[i]}
                aria-label={`Include ${p.name}`}
                onChange={() => setOn((list) => list.map((v, j) => (j === i ? !v : v)))}
              />
              <span className="name">
                <span className="avatar" style={{ background: p.color }}>{p.name[0]}</span>
                {p.name}
              </span>
              {mode !== 'EQUAL' ? (
                <input
                  className="num"
                  value={values[i]}
                  disabled={!on[i]}
                  inputMode="decimal"
                  aria-label={`${p.name} ${UNIT[mode]}`}
                  placeholder={UNIT[mode]}
                  onChange={(e) => setValues((list) => list.map((v, j) => (j === i ? e.target.value : v)))}
                />
              ) : (
                <span className="muted small" style={{ textAlign: 'right' }}>equal</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="demo-right">
        <div className="mini-title">EVERYONE'S SHARE</div>
        {outcome.error ? (
          <div className="demo-error" role="alert">{outcome.error}</div>
        ) : (
          <>
            {outcome.shares.map((s) => (
              <div className="result-row" key={s.memberId}>
                <div className="result-top">
                  <span>{PEOPLE[s.memberId].name}</span>
                  <span>{formatINR(s.paise)}</span>
                </div>
                <div className="result-bar">
                  <i style={{ width: `${(s.paise / outcome.totalPaise) * 100}%`, background: PEOPLE[s.memberId].color }} />
                </div>
              </div>
            ))}
            <div className="demo-total">
              <span>Total</span>
              <span data-testid="demo-total">{formatINR(outcome.shares.reduce((sum, s) => sum + s.paise, 0))}</span>
            </div>
            <p className="l-note">The shares always add up to exactly the total, to the paisa.</p>
          </>
        )}
      </div>
    </div>
  );
}
