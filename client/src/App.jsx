/**
 * FILE: client/src/App.jsx   (UPDATED: landing page at "/", the app under "/app")
 *
 * WHAT:  The ROUTE MAP: which URL shows which page, and which pages need a login.
 *
 *   /                 public landing page (the 3D hero)
 *   /login /register  public auth pages
 *   /app ...          PRIVATE: dashboard, personal expenses, and the pages being built
 *   anything else     back to the landing page
 *
 * HOW IT WORKS:
 *   - RequireAuth is the guard: while we are still asking the server "who am I?" it shows
 *     "Loading"; if nobody is signed in it redirects to /login and remembers the page the
 *     user wanted (state.from), so after login they land there.
 *   - The /app route wraps its children in AppLayout (the sidebar). Children are drawn in
 *     AppLayout's <Outlet />. The "index" route is the page shown at exactly /app.
 *   - Pages not built yet use <ComingSoon />; swap one line when a feature is ready.
 */
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import AppLayout from './layout/AppLayout.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import PersonalExpenses from './pages/PersonalExpenses.jsx';
import Register from './pages/Register.jsx';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="splash">Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export default function App() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Private pages: guarded, and drawn inside the sidebar layout */}
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="personal" element={<PersonalExpenses />} />
        <Route
          path="trips"
          element={
            <ComingSoon
              title="My Trips"
              icon="✈"
              text="Share expenses with friends and settle up."
              points={[
                'Create a trip and invite friends with a code',
                'Everyone adds what they paid and who shares it',
                'Split equally, by exact amount, by percentage or by shares',
                'Every friend sees the same live balances',
              ]}
            />
          }
        />
        <Route
          path="settlements"
          element={
            <ComingSoon
              title="Settlements"
              icon="⇄"
              text="See who owes whom and mark payments as done."
              points={['The fewest payments that clear everyone', 'Mark a payment as paid and balances update for all', 'A history of completed payments']}
            />
          }
        />
        <Route
          path="budgets"
          element={
            <ComingSoon
              title="Budgets"
              icon="◎"
              text="Stay in control of your monthly spending."
              points={['A monthly limit for each category', 'Warnings at 80% and when you go over', 'Recurring expenses like rent and subscriptions that add themselves']}
            />
          }
        />
        <Route
          path="investments"
          element={
            <ComingSoon
              title="Investments"
              icon="↗"
              text="See all your investments in one place."
              points={[
                'Record funds, stocks, FDs, gold and more',
                'Track what you invested and what it is worth now',
                'Gains and losses, SIPs, goals and net worth',
                'Settlr tracks your investments; it does not give financial advice',
              ]}
            />
          }
        />
        <Route
          path="analytics"
          element={<ComingSoon title="Analytics" icon="◔" text="See where your money goes." points={['Spending by category', 'Month-by-month trends', 'Your biggest expenses']} />}
        />
        <Route
          path="settings"
          element={<ComingSoon title="Settings" icon="⚙" text="Your profile and data." points={['Your name and theme', 'Download or back up your data', 'Change your password']} />}
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
