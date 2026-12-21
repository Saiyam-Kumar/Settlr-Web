/**
 * FILE: client/src/components/PortfolioPanel.jsx
 *
 * WHAT:  The "Portfolio" tab: everything you hold, what it is worth, and how it is doing.
 *        - four summary cards: current value, invested, gain or loss, yearly return
 *        - a ring chart of how your money is spread across kinds of holdings
 *        - one card per holding (tap to open it), with a hint when its value has gone stale
 *
 * ABOUT THE NUMBERS: Settlr does not know live prices. YOU type what each holding is worth (from your
 *   broker or bank app), and Settlr works out gains from what you invested. The yearly return (XIRR) only
 *   appears once money has been in for 30+ days, because a one-week "annual" return means nothing.
 *   Holdings with no recorded purchases count in the value but have no gain figure (nothing is guessed).
 *
 * CONNECTS TO: api.js -> server/routes/investments.js; HoldingForm, DonutChart, CountUp.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import CountUp from './CountUp.jsx';
import DonutChart from './DonutChart.jsx';
import HoldingForm from './HoldingForm.jsx';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { formatINR } from '../lib/money.js';
import { gainClass, signedINR, signedPercent, typeColor, typeLabel } from '../lib/wealth.js';

export const STALE_DAYS = 30;

export default function PortfolioPanel() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api('/investments/portfolio').then(setData).catch((e) => setError(e.message));
  }, []);

  async function add(payload) {
    const res = await api('/investments/holdings', { method: 'POST', body: payload });
    toast(`${payload.name} added. You can add SIPs and more purchases here.`, { kind: 'success' });
    navigate(`/app/investments/${res.id}`);
  }

  const t = data?.totals;
  const empty = data && data.holdings.length === 0;

  return (
    <div className="panel-stack">
      <div className="toolbar">
        <span className="muted small">You tell Settlr what each holding is worth. It does not fetch prices.</span>
        <button className="btn-primary" onClick={() => setAdding(true)}>＋ Add holding</button>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p className="muted center">Loading…</p>}

      {empty && (
        <div className="empty-state">
          <strong>No holdings yet.</strong>
          <p style={{ marginTop: 6 }}>Add a mutual fund, stock, fixed deposit, gold or a bank balance to see your portfolio and net worth.</p>
        </div>
      )}

      {data && !empty && (
        <>
          <div className="stat-grid">
            <div className="card stat-card" style={{ '--tint': '#6366f1' }}>
              <span className="stat-icon">₹</span>
              <span className="stat-label">Current value</span>
              <span className="stat-value"><CountUp to={t.valuePaise} format={formatINR} /></span>
              <span className="muted small">{data.holdings.length} holding{data.holdings.length === 1 ? '' : 's'}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': '#0ea5e9' }}>
              <span className="stat-icon">⇣</span>
              <span className="stat-label">Invested</span>
              <span className="stat-value"><CountUp to={t.investedPaise} format={formatINR} /></span>
              <span className="muted small">{t.withdrawnPaise ? `${formatINR(t.withdrawnPaise)} taken out` : 'Money you put in'}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': t.gainPaise < 0 ? '#ef4444' : '#10b981' }}>
              <span className="stat-icon">{t.gainPaise < 0 ? '↘' : '↗'}</span>
              <span className="stat-label">Gain / loss</span>
              <span className={`stat-value ${gainClass(t.gainPaise ?? 0)}`}>{t.gainPaise === null ? '—' : signedINR(t.gainPaise, formatINR)}</span>
              <span className={`small ${gainClass(t.gainPercent ?? 0)}`}>{t.gainPercent === null ? 'Add what you invested to see this' : signedPercent(t.gainPercent)}</span>
            </div>
            <div className="card stat-card" style={{ '--tint': '#f59e0b' }}>
              <span className="stat-icon">⟳</span>
              <span className="stat-label">Return per year</span>
              <span className={`stat-value ${gainClass(t.annualReturnPercent ?? 0)}`}>{t.annualReturnPercent === null ? '—' : signedPercent(t.annualReturnPercent)}</span>
              <span className="muted small" title="XIRR: the yearly rate that fits when you put money in and what it is worth now">{t.annualReturnPercent === null ? 'Needs 30+ days of history' : 'Annualised (XIRR)'}</span>
            </div>
          </div>

          <section className="card">
            <h2 className="section-title">Where your money is</h2>
            <div className="ring-wrap narrow">
              <DonutChart data={data.allocation} total={t.valuePaise} label="total" getKey={(a) => a.type} getValue={(a) => a.valuePaise} getColor={(a) => typeColor(a.type)} />
              <div className="legend">
                {data.allocation.map((a) => (
                  <div className="legend-row" key={a.type}>
                    <span className="legend-dot" style={{ background: typeColor(a.type) }} />
                    <span>{typeLabel(a.type)}<span className="pct">{a.percent}%</span></span>
                    <strong className="num">{formatINR(a.valuePaise)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="holding-list">
            {data.holdings.map((h) => (
              <Link key={h.id} to={`/app/investments/${h.id}`} className="card holding-card">
                <div>
                  <div className="holding-name">{h.name}</div>
                  <div className="holding-meta">
                    <span className="type-dot" style={{ background: typeColor(h.type) }} />
                    <span>{typeLabel(h.type)}</span>
                    {h.investedPaise > 0 && <span>· Invested {formatINR(h.investedPaise)}</span>}
                    <span className={h.staleDays > STALE_DAYS ? 'stale-note' : ''}>
                      · {h.staleDays > STALE_DAYS ? `Value is ${h.staleDays} days old, update it` : h.staleDays === 0 ? 'Value updated today' : `Value updated ${h.staleDays} day${h.staleDays === 1 ? '' : 's'} ago`}
                    </span>
                  </div>
                </div>
                <div className="holding-right">
                  <strong>{formatINR(h.valuePaise)}</strong>
                  {h.gainPaise === null ? (
                    <span className="gain-pill">No cost recorded</span>
                  ) : (
                    <span className={`gain-pill ${gainClass(h.gainPaise)}`}>{signedINR(h.gainPaise, formatINR)} · {signedPercent(h.gainPercent)}</span>
                  )}
                </div>
              </Link>
            ))}
          </section>
        </>
      )}

      <p className="disclaimer">Settlr records the numbers you enter. It does not fetch prices, place orders or give financial advice. Past returns do not guarantee future ones.</p>

      {adding && (
        <Modal title="Add a holding" onClose={() => setAdding(false)}>
          <HoldingForm initial={null} onSubmit={add} onCancel={() => setAdding(false)} />
        </Modal>
      )}
    </div>
  );
}
