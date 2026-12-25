/**
 * FILE: client/src/main.jsx   (UPDATED: adds the toast provider)
 *
 * WHAT:  The starting point. It draws <App /> inside <div id="root"> and wraps it in
 *        "providers" (shared services every page can use). The ORDER matters:
 *
 *          <BrowserRouter>    URLs work without page reloads
 *            <AuthProvider>   "who is signed in" is available everywhere
 *              <ToastProvider>  pop-up messages ("Expense saved") from anywhere
 *                <App />
 */
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import './styles.css';

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: register the service worker (production only, so it never gets in the way of `npm run dev`)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
