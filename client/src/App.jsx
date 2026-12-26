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
 *   - A page not built yet can use <ComingSoon /> (pages/ComingSoon.jsx); every page is live as of Drop 4.
 *   - Drop 4: /app/income, /app/investments (tabs: portfolio, goals, net worth), /app/investments/:id.
 *   - Trips (Drop 2) are live: /app/trips (list), /app/trips/:id (one trip), /app/settlements.
 *   - The sign-in redirect remembers the query string too (location.search), so an invite link
 *     like /app/trips?join=K7MPX2QA still opens the join dialog after you log in.
 */
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import About from './pages/About.jsx';
import AppLayout from './layout/AppLayout.jsx';
import Analytics from './pages/Analytics.jsx';
import Budgets from './pages/Budgets.jsx';
import Dashboard from './pages/Dashboard.jsx';
import HoldingDetail from './pages/HoldingDetail.jsx';
import Income from './pages/Income.jsx';
import Investments from './pages/Investments.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Privacy from './pages/Privacy.jsx';
import Terms from './pages/Terms.jsx';
import PersonalExpenses from './pages/PersonalExpenses.jsx';
import Register from './pages/Register.jsx';
import Settings from './pages/Settings.jsx';
import Settlements from './pages/Settlements.jsx';
import TripDetail from './pages/TripDetail.jsx';
import Trips from './pages/Trips.jsx';
import './trips.css';
import './budgets.css';
import './wealth.css';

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
<Route path="/about" element={<About />} />
<Route path="/privacy" element={<Privacy />} />
<Route path="/terms" element={<Terms />} />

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
        <Route path="budgets" element={<Budgets />} />
        <Route path="income" element={<Income />} />
        <Route path="investments" element={<Investments />} />
        <Route path="investments/:id" element={<HoldingDetail />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
