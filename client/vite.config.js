/**
 * FILE: client/vite.config.js
 *
 * WHAT:  Settings for Vite, the tool that runs and builds the React app.
 *
 * WHY:   The proxy below is the important part. The browser talks to Vite (port 5173),
 *        and Vite forwards anything starting with /api to our Express server (port 4000).
 *        The browser sees ONE address, so:
 *          - no CORS errors
 *          - the httpOnly login cookie from Stage 3 is sent automatically
 *
 * HOW IT'S BUILT:
 *   - the react() plugin teaches Vite to understand JSX
 *   - server.proxy maps a URL prefix to a target address
 *
 * CONNECTS TO: forwards to server/src/app.js (so the server must be running too).
 *              In production the same idea is done by the hosting platform.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});