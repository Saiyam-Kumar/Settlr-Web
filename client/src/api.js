/**
 * FILE: client/src/api.js
 *
 * WHAT:  ONE function, api(), used for every call to our server.
 *        Example:   const data = await api('/auth/me');
 *                   await api('/auth/login', { method: 'POST', body: { email, password } });
 *
 * WHY:   Without it every page would repeat the same fetch code. Here we do the
 *        repeated work once:
 *          - put /api in front of the path (the Vite proxy sends it to Express)
 *          - credentials: 'include' so the login cookie is sent with every request
 *          - turn objects into JSON and JSON back into objects
 *          - turn error replies into real JavaScript errors with a friendly message
 *            (error.message) and per-field messages (error.fields) for forms
 *
 * CONNECTS TO: every page that talks to the server (login from Stage 5 onward).
 *              The server replies come from routes in server/src/routes/.
 */
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'include', // send and receive the session cookie
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null); // some replies have no JSON body

  if (!res.ok) {
    // Matches the { message, fields } shape our server error handler sends
    const error = new Error(data?.message || 'Something went wrong. Please try again.');
    error.status = res.status;
    error.fields = data?.fields || {};
    throw error;
  }
  return data;
}