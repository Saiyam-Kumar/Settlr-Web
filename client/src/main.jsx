/**
 * FILE: client/src/main.jsx   (UPDATED: adds the router and the login provider)
 *
 * WHAT:  The starting point. It draws <App /> inside <div id="root"> and wraps it in two
 *        "providers", the order matters:
 *
 *          <BrowserRouter>    makes URLs work (/login, /trips ...) without page reloads
 *            <AuthProvider>   makes "who is signed in" available to every component
 *              <App />
 *
 *        AuthProvider sits INSIDE the router because it (and the pages) use router hooks.
 *
 * CONNECTS TO: index.html (root div), App.jsx, auth/AuthContext.jsx.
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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);