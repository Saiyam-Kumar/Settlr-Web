/**
 * FILE: client/src/App.jsx   (REPLACES the Stage 4 design-check page)
 *
 * WHAT:  The ROUTE MAP: which URL shows which page, and which pages need a login.
 *
 * HOW IT'S BUILT:
 *   - <Routes> picks the first <Route> whose path matches the URL.
 *   - /login and /register are public.
 *   - RequireAuth is a "guard" component. It reads the auth state:
 *        loading  -> show "Loading..." (we are still asking the server /me)
 *        no user  -> <Navigate to="/login"> and remember where the user wanted to go
 *        user     -> show the children (the real page)
 *   - A route WITHOUT a path, wrapping other routes, is a LAYOUT route. Here the guard
 *     and AppLayout wrap all private pages, so the sidebar is drawn once and the
 *     current page appears in its <Outlet />.
 *   - path="*" catches every unknown URL and sends the user home.
 *
 * CONNECTS TO: main.jsx (router + AuthProvider wrap this), every page file.
 */
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import AppLayout from './layout/AppLayout.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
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
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Private pages: guarded, and drawn inside the sidebar layout */}
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="personal" element={<ComingSoon title="Personal Expenses" text="Add, search, filter and export what you spend." />} />
        <Route path="trips" element={<ComingSoon title="My Trips" text="Create trips, invite friends and share expenses." />} />
        <Route path="settlements" element={<ComingSoon title="Settlements" text="See who owes whom and mark payments as done." />} />
        <Route path="budgets" element={<ComingSoon title="Budgets" text="Monthly limits and expenses that repeat automatically." />} />
        <Route path="analytics" element={<ComingSoon title="Analytics" text="See where your money goes, by category and by month." />} />
        <Route path="settings" element={<ComingSoon title="Settings" text="Your profile, theme and data." />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}