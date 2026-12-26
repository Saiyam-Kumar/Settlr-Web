/**
 * FILE: client/src/pages/Landing.jsx
 *
 * WHAT:  The public home page (URL "/"): navigation, an animated 3D hero, a stats strip,
 *        feature cards, a live splitter demo, how it works, an investments preview,
 *        security notes and a final call to action.
 *
 * HOW IT'S BUILT:
 *   - It is ONE component made of sections. Pieces that repeat (feature cards, steps) are
 *     arrays that we loop over with .map(), so adding a card is adding one line.
 *   - useReveal() makes every element with the class "reveal" fade and slide in when it
 *     scrolls into view (see hooks/useReveal.js).
 *   - <Tilt> is a small helper that tilts a card in 3D toward the mouse (CSS variables
 *     --tx / --ty, used by the ".tilt" class in landing.css).
 *   - useAuth(): if you are already signed in, the buttons say "Go to dashboard",
 *     otherwise "Get started".
 *   - Honest labels: a card says "Live" if you can use it today and "Soon" if it is still
 *     being built. The investments section uses SAMPLE data and says so.
 *
 * CONNECTS TO: App.jsx (route "/"), components/HeroScene.jsx, components/SplitDemo.jsx,
 *              auth/AuthContext.jsx, theme.js, landing.css.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import CountUp from '../components/CountUp.jsx';
import HeroScene from '../components/HeroScene.jsx';
import Logo from '../components/Logo.jsx';
import SplitDemo from '../components/SplitDemo.jsx';
import { useReveal } from '../hooks/useReveal.js';
import { applyTheme, getTheme } from '../theme.js';
import '../landing.css';

const FEATURES = [
  { icon: '✈', title: 'Trips with friends', to: '/app/trips', status: 'Live', text: 'Create a trip, share an invite code, and everyone adds what they paid. Everyone sees the same balances.' },
  { icon: '⚖', title: 'Four ways to split', to: '#splitter', status: 'Demo below', text: 'Equally, by exact amounts, by percentage or by shares. Always adding up to the exact paisa.' },
  { icon: '⇄', title: 'Smart settle-up', to: '/app/settlements', status: 'Live', text: 'Settlr finds the fewest payments that clear everyone. 10 people never need more than 9 transfers.' },
  { icon: '₹', title: 'Personal expenses', to: '/app/personal', status: 'Live', text: 'Add, search, filter and export what you spend. Deleted something by mistake? Undo it.' },
  { icon: '◎', title: 'Budgets and recurring', to: '/app/budgets', status: 'Live', text: 'Monthly limits per category with warnings at 80%, and bills that add themselves, like rent and subscriptions.' },
  { icon: '↗', title: 'Investments and net worth', to: '/app/investments', status: 'Live', text: 'Track funds, stocks, FDs and gold in one place, with gains, goals and your net worth over time.' },
];

const STEPS = [
  { title: 'Create your account', text: 'Sign up with email or Google in about twenty seconds.' },
  { title: 'Add expenses, alone or with friends', text: 'Record what you spend. For trips, everyone adds what they paid and picks how to split it.' },
  { title: 'Settle up', text: 'See who owes whom, pay each other outside the app, and mark it done.' },
];

const SECURITY = [
  { title: 'Hashed passwords', text: 'Stored with bcrypt, so even we cannot read them.' },
  { title: 'Safe sessions', text: 'Your login lives in an httpOnly cookie that scripts cannot touch.' },
  { title: 'Your data is yours', text: 'Every query is limited to your own account.' },
  { title: 'Exact money maths', text: 'Amounts are whole paise. No rounding errors, ever.' },
];

/** A clickable card that tilts in 3D toward the mouse. */
function Tilt({ to, className = '', children }) {
  const ref = useRef(null);
  function move(e) {
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ty', `${x * 12}deg`);
    el.style.setProperty('--tx', `${-y * 12}deg`);
  }
  function leave() {
    ref.current.style.setProperty('--ty', '0deg');
    ref.current.style.setProperty('--tx', '0deg');
  }
  const props = { ref, className: `card tilt ${className}`, onPointerMove: move, onPointerLeave: leave };
  // "#..." scrolls down this page; anything else is a route in the app
  return to.startsWith('#') ? (
    <a href={to} {...props}>{children}</a>
  ) : (
    <Link to={to} {...props}>{children}</Link>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const [theme, setTheme] = useState(getTheme);
  useReveal();

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const primary = user ? (
    <Link className="btn-primary btn-link l-btn-lg" to="/app">Go to dashboard</Link>
  ) : (
    <Link className="btn-primary btn-link l-btn-lg" to="/register">Get started free</Link>
  );

  return (
    <div className="landing">
      {/* ---------- Navigation ---------- */}
      <header className="l-nav">
        <div className="l-container l-nav-inner">
          <Link to="/" className="l-brand"><Logo size={34} /> Settlr</Link>
          <nav className="l-links">
            <a href="#features">Features</a>
            <a href="#splitter">Try the splitter</a>
            <a href="#investing">Investing</a>
            <a href="#security">Security</a>
            <Link to="/about">About</Link>
          </nav>
          <div className="l-actions">
            <button className="l-theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Switch theme">
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            {user ? (
              <Link className="btn-primary btn-link" to="/app">Go to dashboard</Link>
            ) : (
              <>
                <Link className="btn-secondary btn-link" to="/login">Sign in</Link>
                <Link className="btn-primary btn-link" to="/register">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ---------- Hero ---------- */}
        <section className="l-hero">
          <div className="l-container l-hero-grid">
            <div>
              <span className="l-badge"><i /> Split trips with friends, settle in seconds</span>
              <h1 className="l-h1">
                Your money, <span className="grad-text">shared and simplified.</span>
              </h1>
              <p className="l-sub">
                Track what you spend, split bills with friends four different ways, and see exactly who owes whom. Exact to the
                paisa, on every device.
              </p>
              <div className="l-cta">
                {primary}
                <a className="btn-secondary btn-link l-btn-lg" href="#splitter">Try the splitter</a>
              </div>
              <div className="l-trust">
                <span>Free to use</span>
                <span>Light and dark themes</span>
                <span>Works on your phone</span>
              </div>
            </div>
            <HeroScene />
          </div>
        </section>

        {/* ---------- Stats ---------- */}
        <section className="l-container">
          <div className="l-stats">
            <div className="card l-stat reveal"><b className="grad-text"><CountUp to={4} /></b><span>ways to split a bill</span></div>
            <div className="card l-stat reveal d1"><b className="grad-text">0</b><span>paise lost to rounding</span></div>
            <div className="card l-stat reveal d2"><b className="grad-text">n − 1</b><span>payments at most to settle</span></div>
            <div className="card l-stat reveal d3"><b className="grad-text"><CountUp to={100} />%</b><span>private to your account</span></div>
          </div>
        </section>

        {/* ---------- Features ---------- */}
        <section className="l-section" id="features">
          <div className="l-container l-center">
            <div className="l-eyebrow reveal">Everything in one place</div>
            <h2 className="l-h2 reveal">A full money manager, not just a bill splitter</h2>
            <p className="l-lead reveal">From your daily spending to a weekend in Goa with friends, Settlr keeps it organised and fair.</p>
            <div className="l-grid-3" style={{ textAlign: 'left' }}>
              {FEATURES.map((f, i) => (
                <Tilt className={`l-feature reveal d${i % 3}`} key={f.title} to={f.to}>
                  <span className="l-icon">{f.icon}</span>
                  <div className="l-tagrow">
                    <h3>{f.title}</h3>
                    <span className={`chip ${f.status === 'Live' ? 'chip-green' : f.status === 'Soon' ? 'chip-amber' : 'chip-brand'}`}>{f.status}</span>
                  </div>
                  <p>{f.text}</p>
                </Tilt>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Interactive splitter ---------- */}
        <section className="l-section" id="splitter">
          <div className="l-container l-center">
            <div className="l-eyebrow reveal">Try it yourself</div>
            <h2 className="l-h2 reveal">Split any bill, any way</h2>
            <p className="l-lead reveal">This is the real splitting engine from Settlr. Change the mode, untick a friend, edit a value.</p>
            <div style={{ textAlign: 'left' }}>
              <SplitDemo />
            </div>
          </div>
        </section>

        {/* ---------- How it works ---------- */}
        <section className="l-section">
          <div className="l-container l-center">
            <div className="l-eyebrow reveal">How it works</div>
            <h2 className="l-h2 reveal">From sign-up to settled in three steps</h2>
            <div className="l-steps" style={{ textAlign: 'left' }}>
              {STEPS.map((s, i) => (
                <div className={`card l-step reveal d${i}`} key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Investments preview ---------- */}
        <section className="l-section" id="investing">
          <div className="l-container l-invest">
            <div className="reveal">
              <div className="l-eyebrow">Investments</div>
              <h2 className="l-h2">See all your investments in one view</h2>
              <p className="l-lead">Know where your money is working for you: mutual funds, stocks, fixed deposits and gold, side by side.</p>
              <ul className="l-bullets">
                <li>Record each holding with what you invested and what it is worth now</li>
                <li>See gains and losses in rupees and in percent</li>
                <li>Track monthly SIPs and goals like "₹5 lakh by 2028"</li>
                <li>Watch your net worth grow over time</li>
              </ul>
              <p className="l-note" style={{ marginTop: 18 }}>Settlr tracks your investments. It does not give financial advice.</p>
            </div>
            <div className="card portfolio reveal d1">
              <div className="mini-title">PORTFOLIO · SAMPLE DATA</div>
              <div className="donut-wrap">
                <div className="donut">
                  <div className="donut-center"><b>₹3,52,700</b><small>current value</small></div>
                </div>
                <div className="legend">
                  <div><i style={{ background: '#6366f1' }} /> Mutual funds · 42%</div>
                  <div><i style={{ background: '#10b981' }} /> Fixed deposits · 24%</div>
                  <div><i style={{ background: '#f59e0b' }} /> Gold · 16%</div>
                  <div><i style={{ background: '#ec4899' }} /> Stocks · 18%</div>
                </div>
              </div>
              <div>
                <div className="hold-row"><span>Index fund (SIP)</span><span className="up">▲ 12.4%</span></div>
                <div className="hold-row"><span>Fixed deposit</span><span className="up">▲ 7.1%</span></div>
                <div className="hold-row"><span>Gold ETF</span><span className="down">▼ 1.2%</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Security ---------- */}
        <section className="l-section" id="security">
          <div className="l-container l-center">
            <div className="l-eyebrow reveal">Built to be trusted</div>
            <h2 className="l-h2 reveal">Careful with your money and your data</h2>
            <div className="l-grid-4" style={{ textAlign: 'left' }}>
              {SECURITY.map((s, i) => (
                <div className={`card l-sec reveal d${i % 3}`} key={s.title}>
                  <b>{s.title}</b>
                  <span>{s.text}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Final call to action ---------- */}
        <section className="l-section">
          <div className="l-container">
            <div className="l-cta-panel reveal">
              <h2>Ready to split smarter?</h2>
              <p>Create your free account and start tracking in under a minute.</p>
              <Link className="btn-light btn-link l-btn-lg" style={{ display: 'inline-flex' }} to={user ? '/app' : '/register'}>
                {user ? 'Go to dashboard' : 'Get started free'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Phones only: the menu and footer are hidden there */}
      <Link className="l-about-phone" to="/about">About Settlr</Link>

      <footer className="l-footer">
        <div className="l-container l-footer-inner">
          <span><b>Settlr</b> · Manage money, together.</span>
          <Link to="/about">About Settlr</Link>
          <span>© 2026 Settlr. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}
