/**
 * FILE: client/src/main.jsx
 *
 * WHAT:  The STARTING POINT of the React app (index.html loads this file).
 *
 * WHAT IT DOES, step by step:
 *   1. Imports the Poppins font files (weights 400, 500, 600, 700) and our styles.css.
 *      Vite bundles them into the page automatically.
 *   2. Finds <div id="root"> in index.html.
 *   3. Draws our <App /> component inside it.
 *   <React.StrictMode> adds extra warnings during development to help catch mistakes.
 *   It does nothing in the finished app.
 *
 * CONNECTS TO: index.html (the root div) and App.jsx (the first component).
 *              In Stage 5 we wrap <App /> with the router and the login provider here.
 */
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import './styles.css';

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);