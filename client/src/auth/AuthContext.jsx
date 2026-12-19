/**
 * FILE: client/src/auth/AuthContext.jsx
 *
 * WHAT:  The app-wide "who is signed in?" memory. Any component can ask:
 *            const { user, login, logout } = useAuth();
 *
 * WHY:   Many screens need the current user (sidebar, dashboard, every page that loads
 *        data). Instead of passing it down through every component (called "prop
 *        drilling"), we keep it in a CONTEXT: a box that all components inside
 *        <AuthProvider> can read.
 *
 * HOW IT'S BUILT:
 *   - state:  user (null = signed out) and loading (true until we know)
 *   - on first load, one effect calls GET /api/auth/me. The browser sends the httpOnly
 *     cookie automatically; if it is valid the server returns the user, otherwise 401
 *     and we stay signed out. This is how a refresh keeps you signed in.
 *   - login / register / loginWithGoogle call the server (Stage 3), then store the user.
 *   - logout calls the server (which clears the cookie) and forgets the user.
 *   - useCallback / useMemo keep the functions and value stable so components that use
 *     them do not redraw needlessly.
 *
 * NOTE: the login TOKEN is never visible here. It lives in an httpOnly cookie that
 *       JavaScript cannot read. We only ever hold the user's name/email.
 *
 * CONNECTS TO: wraps the app in main.jsx; used by Login, Register, AppLayout, Dashboard
 *              and the route guard in App.jsx. Calls the endpoints in server/routes/auth.js.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until the first /me answer arrives

  useEffect(() => {
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null)) // 401 = not signed in, which is normal
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(data.user);
  }, []);

  const register = useCallback(async (name, email, password) => {
    const data = await api('/auth/register', { method: 'POST', body: { name, email, password } });
    setUser(data.user);
  }, []);

  const loginWithGoogle = useCallback(async (credential) => {
    const data = await api('/auth/google', { method: 'POST', body: { credential } });
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const value = useMemo(
    // updateUser lets the Settings page replace the user after a name change (the sidebar updates at once)
    () => ({ user, loading, login, register, loginWithGoogle, logout, updateUser: setUser }),
    [user, loading, login, register, loginWithGoogle, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);