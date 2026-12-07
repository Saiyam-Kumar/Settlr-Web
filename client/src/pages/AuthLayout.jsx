/**
 * FILE: client/src/pages/AuthLayout.jsx
 *
 * WHAT:  The shared frame for the Login and Register pages: a dark brand panel on the
 *        left (logo + pitch) and a white card on the right that holds the form.
 *
 * HOW IT'S BUILT:
 *   - It receives props: title, subtitle, footer, and `children`.
 *   - `children` is whatever is placed BETWEEN <AuthLayout> and </AuthLayout>, so the
 *     two pages reuse this frame and only provide their own form. (A "layout component".)
 *   - On phones the brand panel is hidden by CSS and only the form shows.
 *
 * CONNECTS TO: used by Login.jsx and Register.jsx. Styles: ".auth-*" in styles.css.
 */
import { Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth-page">
      <aside className="auth-brand">
        <div className="brand-row">
          <Logo />
          <div>
            <div className="brand-name">Settlr</div>
            <div className="brand-caption">EXPENSE MANAGER</div>
          </div>
        </div>

        <div className="auth-pitch">
          <h2>Split bills. Settle up. Stay friends.</h2>
          <p>
            Track your spending, split trips equally, by amount, by percentage or by shares, and see exactly who owes whom,
            from any device.
          </p>
          <ul>
            <li>Exact to the paisa, never off by a rupee</li>
            <li>Budgets, analytics and CSV export</li>
            <li>Light and dark themes</li>
          </ul>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-card">
          <Link to="/" className="back-home">← Back to home</Link>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth-footer">{footer}</p>
        </div>
      </main>
    </div>
  );
}
