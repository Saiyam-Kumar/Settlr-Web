/**
 * FILE: client/src/layout/AppLayout.jsx   (UPDATED Drop 4: every page is live, so no "Soon" tags; Income added)
 *
 * WHAT:  The frame around every signed-in page: the sidebar (logo, menu, your name, theme
 *        switch, sign out) and the page area. On phones there is a bottom tab bar, and "More"
 *        opens the sidebar as a sheet.
 *
 * HOW IT'S BUILT:
 *   - NAV is an array of links; .map() draws them. `soon: true` shows a small "Soon" tag.
 *   - <NavLink> adds the class "active" to the link of the current page (styled as a glowing
 *     gradient pill). `end` makes "/app" match only the dashboard, not every /app/... page.
 *   - <Outlet /> is the hole where the current page is drawn (see App.jsx).
 *   - The signed-in app now lives under /app, so the public landing page can own "/".
 */
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Logo from '../components/Logo.jsx';
import { applyTheme, getTheme } from '../theme.js';

const NAV = [
  { to: '/app', label: 'Dashboard', icon: '▦', end: true },
  { to: '/app/personal', label: 'Personal Expenses', icon: '₹' },
  { to: '/app/income', label: 'Income', icon: '⇩' },
  { to: '/app/trips', label: 'My Trips', icon: '✈' },
  { to: '/app/settlements', label: 'Settlements', icon: '⇄' },
  { to: '/app/budgets', label: 'Budgets', icon: '◎' },
  { to: '/app/investments', label: 'Investments', icon: '↗' },
  { to: '/app/analytics', label: 'Analytics', icon: '◔' },
  { to: '/app/settings', label: 'Settings', icon: '⚙' },
  { to: '/about', label: 'About', icon: 'ⓘ', phoneOnly: true },
];

// Phones: these four get their own bottom tab; everything else sits under "More"
const TABS = NAV.slice(0, 4).map((item, i) => ({ ...item, short: ['Home', 'Expenses', 'Income', 'Trips'][i] }));

export default function AppLayout() {
  const { pathname } = useLocation();
  const inMore = NAV.slice(4).some((item) => pathname.startsWith(item.to));
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(getTheme);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // The Settings page can change the theme too: follow it so the sidebar button shows the right label
  useEffect(() => {
    const follow = (e) => setTheme(e.detail);
    window.addEventListener('settlr-theme', follow);
    return () => window.removeEventListener('settlr-theme', follow);
  }, []);

  return (
    <div className="shell">
      {/* Top bar: only visible on phones */}
      <header className="topbar">
        <Logo size={32} />
        <strong>Settlr</strong>
      </header>

      {/* Clicking anywhere inside the sidebar closes the mobile menu */}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)}>
        <Link to="/" className="brand-row" aria-label="Settlr home">
          <Logo />
          <div>
            <div className="brand-name">Settlr</div>
            <div className="brand-caption">EXPENSE MANAGER</div>
          </div>
        </Link>

        <div className="sidebar-section">MENU</div>
        <nav>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={`nav-item ${item.phoneOnly ? 'about-link' : ''}`}>
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {item.soon && <span className="nav-soon">SOON</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="user-chip">
            {user.avatar ? (
              <img src={user.avatar} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="avatar-fallback">{user.name[0]?.toUpperCase()}</span>
            )}
            <div>
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
            </div>
          </div>
          <div className="foot-actions">
            <button
              className="foot-btn"
              onClick={(e) => {
                e.stopPropagation(); // keep the menu open when only switching theme
                setTheme(theme === 'dark' ? 'light' : 'dark');
              }}
            >
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
            <button className="foot-btn" onClick={logout}>Sign out</button>
          </div>
        </div>
      </aside>

      {/* Phones only: dimmed backdrop behind the "More" sheet, and the bottom tab bar */}
      {menuOpen && <div className="sheet-backdrop" onClick={() => setMenuOpen(false)} />}
      <nav className="tabbar" aria-label="Main">
        {TABS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="tab" onClick={() => setMenuOpen(false)}>
            <span>{item.icon}</span>
            {item.short}
          </NavLink>
        ))}
        <button className={`tab ${menuOpen || inMore ? 'active' : ''}`} onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}>
          <span>⋯</span>
          More
        </button>
      </nav>

      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
