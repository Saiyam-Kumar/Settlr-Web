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
 *   - Trips (Drop 2) are live: /app/trips (list), /app/trips/:id (one trip), /app/settlements.
 *   - The sign-in redirect remembers the query string too (location.search), so an invite link
 *     like /app/trips?join=K7MPX2QA still opens the join dialog after you log in.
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
import Settlements from './pages/Settlements.jsx';
import TripDetail from './pages/TripDetail.jsx';
import Trips from './pages/Trips.jsx';
import './trips.css';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="splash">Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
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
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:id" element={<TripDetail />} />
        <Route path="settlements" element={<Settlements />} />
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
