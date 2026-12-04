/**
 * FILE: client/src/components/GoogleButton.jsx
 *
 * WHAT:  The official "Continue with Google" button.
 *
 * HOW GOOGLE SIGN-IN WORKS:
 *   1. We load Google's script (accounts.google.com/gsi/client).
 *   2. Google draws its button. When the user picks an account, Google gives US an
 *      ID TOKEN (a signed proof of who they are) through the `callback`.
 *   3. We pass that token to onCredential(), which sends it to our server
 *      (POST /api/auth/google). The SERVER verifies it with Google's keys. We never
 *      trust the browser's claim on its own.
 *
 * SETUP: needs VITE_GOOGLE_CLIENT_ID in client/.env (steps in the Stage 5 notes).
 *        Without it the button is replaced by a small hint, and the rest of the app
 *        works normally.
 *
 * HOW THE COMPONENT IS BUILT:
 *   - loadGoogleScript() adds the <script> tag once and resolves when it has loaded.
 *   - useRef gives us the <div> where Google should draw its button.
 *   - import.meta.env.VITE_... is how Vite exposes variables from client/.env.
 *     Only names starting with VITE_ reach the browser (so secrets stay out by default).
 *
 * CONNECTS TO: used by Login.jsx and Register.jsx; the result goes to AuthContext.
 */
import { useEffect, useRef, useState } from 'react';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT = 'https://accounts.google.com/gsi/client';

function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(); // already loaded
    const existing = document.querySelector(`script[src="${SCRIPT}"]`);
    const script = existing || document.createElement('script');
    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', reject, { once: true });
    if (!existing) {
      script.src = SCRIPT;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

export default function GoogleButton({ onCredential, onError }) {
  const holder = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || !holder.current) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (response) => onCredential(response.credential),
        });
        window.google.accounts.id.renderButton(holder.current, {
          theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          width: 360,
          text: 'continue_with',
          shape: 'pill',
        });
      })
      .catch(() => {
        setFailed(true);
        onError?.('Could not load Google sign-in. Check your connection.');
      });
    return () => {
      cancelled = true;
    };
  }, [onCredential, onError]);

  if (!CLIENT_ID) {
    return (
      <p className="hint">
        Google sign-in is off. Add <code>VITE_GOOGLE_CLIENT_ID</code> to <code>client/.env</code> to turn it on.
      </p>
    );
  }
  if (failed) return null;
  return <div ref={holder} className="google-holder" />;
}