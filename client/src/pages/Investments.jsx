/**
 * FILE: client/src/pages/Investments.jsx
 *
 * WHAT:  The home of your investments, in three tabs: Portfolio (holdings and gains), Goals (what you are
 *        saving for) and Net worth (what you own minus what you owe).
 *
 * HOW:   This page is only the title and the tab switch. Each tab is its own component that loads its own
 *        data, so opening one tab never waits for the others. The chosen tab lives in the URL
 *        (?tab=goals), so a link, a refresh or the Back button keeps you where you were.
 *
 * Settlr records what you tell it. It does not fetch prices or give financial advice.
 */
import { useSearchParams } from 'react-router-dom';
import GoalsPanel from '../components/GoalsPanel.jsx';
import NetWorthPanel from '../components/NetWorthPanel.jsx';
import PortfolioPanel from '../components/PortfolioPanel.jsx';

const TABS = [
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'goals', label: 'Goals' },
  { id: 'networth', label: 'Net worth' },
];

export default function Investments() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'portfolio';

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Investments</h1>
          <p className="muted">Your holdings, your goals and your net worth.</p>
        </div>
      </div>

      <div className="seg" role="tablist" aria-label="Investments sections" style={{ width: 'fit-content' }}>
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParams(t.id === 'portfolio' ? {} : { tab: t.id })}>{t.label}</button>
        ))}
      </div>

      {tab === 'portfolio' && <PortfolioPanel />}
      {tab === 'goals' && <GoalsPanel />}
      {tab === 'networth' && <NetWorthPanel />}
    </>
  );
}
