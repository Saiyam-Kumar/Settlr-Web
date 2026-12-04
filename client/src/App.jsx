/**
 * FILE: client/src/App.jsx
 *
 * WHAT:  The main component. For now it is a "design system check" page that proves
 *        three things work: the styles, the dark mode switch, and the connection to
 *        our Express server. In Stage 5 it becomes the real app (router + screens).
 *
 * HOW IT'S BUILT (read this top to bottom, it teaches the React basics):
 *
 *   useState(initial)  creates a piece of data that React watches. Calling its setter
 *                      (setTheme, setHealth) redraws the component with the new value.
 *      theme   'light' | 'dark'
 *      health  'checking' | 'online' | 'offline' | 'error'
 *
 *   useEffect(fn, [deps])  runs fn AFTER the screen draws, and again whenever a value
 *                          in [deps] changes. [] means "only once, when the page loads".
 *      - effect 1: whenever `theme` changes, apply it (theme.js) so the colours switch
 *      - effect 2: once, ask the server GET /api/health. This goes through the Vite
 *                  proxy to Express. 'online' means the whole chain works.
 *
 *   JSX  looks like HTML but is JavaScript:
 *      className=...   (not "class")
 *      {expression}    puts a JavaScript value into the page
 *      {a && <p/>}     shows the <p/> only when `a` is true
 *
 * CONNECTS TO: api.js (server calls), theme.js (dark mode), Logo.jsx, styles.css classes.
 */
import { useEffect, useState } from 'react';
import { api } from './api.js';
import Logo from './components/Logo.jsx';
import { applyTheme, getTheme } from './theme.js';

export default function App() {
  const [theme, setTheme] = useState(getTheme); // passing the function: it runs once to get the start value
  const [health, setHealth] = useState('checking');

  // Effect 1: apply the theme whenever it changes
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Effect 2: ask the server if it is alive (runs once)
  useEffect(() => {
    api('/health')
      .then((data) => setHealth(data.ok ? 'online' : 'error'))
      .catch(() => setHealth('offline')); // network failure: server not running
  }, []);

  // Which coloured chip to show for each status
  const statusChip = { checking: 'chip', online: 'chip chip-green', offline: 'chip chip-red', error: 'chip chip-amber' }[health];

  return (
    <div className="container">
      <header className="row-between">
        <div className="row">
          <Logo />
          <div>
            <h1 className="page-title">Settlr</h1>
            <p className="muted small">Design system check</p>
          </div>
        </div>
        <button className="btn-secondary" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? '☀ Light mode' : '☾ Dark mode'}
        </button>
      </header>

      <section className="card stack">
        <h2 className="section-title">Server connection</h2>
        <div className="row">
          <span>API status:</span>
          <span className={statusChip}>{health}</span>
        </div>
        {health === 'offline' && (
          <p className="form-error">
            Cannot reach the API. Is the server running? (run <code>npm run dev</code> inside the server folder)
          </p>
        )}
      </section>

      <section className="grid-cards">
        <div className="card stack">
          <span className="stat-label">This month</span>
          <span className="stat-value">₹10,500.00</span>
          <span className="muted small">Personal spending</span>
        </div>
        <div className="card stack">
          <span className="stat-label">To be settled</span>
          <span className="stat-value">₹3,450.00</span>
          <span className="muted small">Across all trips</span>
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title">Buttons, inputs and chips</h2>
        <div className="row">
          <button className="btn-primary">Primary</button>
          <button className="btn-secondary">Secondary</button>
          <button className="btn-danger">Danger</button>
        </div>
        <div className="row">
          <label style={{ flex: 1, minWidth: 220 }}>
            Expense name
            <input placeholder="e.g. Lunch" />
          </label>
          <span className="chip chip-green">Settled</span>
          <span className="chip chip-amber">Pending</span>
          <span className="chip chip-red">Owes</span>
        </div>
      </section>
    </div>
  );
}