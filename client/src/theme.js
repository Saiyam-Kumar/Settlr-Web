/**
 * FILE: client/src/theme.js
 *
 * WHAT:  Two small functions for light/dark mode:
 *          getTheme()      which theme should we show?
 *          applyTheme(t)   switch to it and remember it
 *
 * HOW IT WORKS:
 *   - We set the attribute data-theme="dark" (or "light") on the <html> element.
 *   - styles.css has one set of colours for light and another for [data-theme='dark'],
 *     so changing this one attribute restyles the whole app instantly.
 *   - The choice is saved in localStorage (browser storage), so it survives a refresh.
 *     This is fine for a THEME. We never put login tokens in localStorage.
 *   - First visit: follow the computer's own setting (prefers-color-scheme).
 *
 * CONNECTS TO: used by App.jsx (toggle button) and, from Stage 5, the sidebar.
 */
const KEY = 'settlr-theme';

export function getTheme() {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(KEY, theme);
  // Tell the rest of the app (the sidebar button and the Settings page both show the theme)
  window.dispatchEvent(new CustomEvent('settlr-theme', { detail: theme }));
}