/**
 * FILE: client/src/layout/AppLayout.jsx
 *
 * WHAT:  The frame around every signed-in page: the navy SIDEBAR on the left (logo,
 *        7 menu links, your name, theme switch, sign out) and the page area on the right.
 *        On phones the sidebar becomes a slide-out menu opened by a hamburger button.
 *
 * HOW IT'S BUILT:
 *   - NAV is a plain array of links. We loop over it with .map() so adding a menu
 *     item later is one line.
 *   - <NavLink> is React Router's link. It does not reload the page, and it adds the
 *     class "active" to the link of the current page (we style that blue).
 *   - <Outlet /> is the hole where the CURRENT page is drawn. App.jsx nests every
 *     private page inside this layout, so the sidebar stays put while the page changes.
 *   - menuOpen (state) controls the mobile slide-out menu.
 *   - The theme button flips light/dark with the same theme.js used in Stage 4.
 *
 * CONNECTS TO: App.jsx (route nesting), AuthContext (user, logout), theme.js, Logo.jsx.
 *              Styles: ".shell", ".sidebar", ".nav-item" in styles.css.
 */
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Logo from '../components/Logo.jsx';
import { applyTheme, getTheme } from '../theme.js';

const NAV = [
  { to: '/', label: 'Dashboard', icon: '▦', end: true }, // end: "/" must not match every page
  { to: '/personal', label: 'Personal Expenses', icon: '₹' },
  { to: '/trips', label: 'My Trips', icon: '✈' },
  { to: '/settlements', label: 'Settlements', icon: '⇄' },
  { to: '/budgets', label: 'Budgets', icon: '◎' },
  { to: '/analytics', label: 'Analytics', icon: '◔' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(getTheme);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <div className="shell">
      {/* Top bar: only visible on phones */}
      <header className="topbar">
        <button className="icon-btn" onClick={() => setMenuOpen((open) => !open)} aria-label="Menu">☰</button>
        <Logo size={32} />
        <strong>Settlr</strong>
      </header>

      {/* Clicking anywhere inside the sidebar closes the mobile menu */}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)}>
        <div className="brand-row">
          <Logo />
          <div>
            <div className="brand-name">Settlr</div>
            <div className="brand-caption">EXPENSE MANAGER</div>
          </div>
        </div>

        <div className="sidebar-section">MENU</div>
        <nav>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="nav-item">
              <span className="nav-icon">{item.icon}</span>
              {item.label}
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

      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}