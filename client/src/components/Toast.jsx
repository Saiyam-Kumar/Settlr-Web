/**
 * FILE: client/src/components/Toast.jsx
 *
 * WHAT:  Small pop-up messages in the corner ("Expense saved"), optionally with a button
 *        such as "Undo". Anywhere in the app:
 *            const toast = useToast();
 *            toast('Saved', { kind: 'success' });
 *            toast('Deleted', { actionLabel: 'Undo', onAction: () => ... });
 *
 * HOW:   ToastProvider keeps a list of messages in state and draws them in a fixed corner
 *        box. Each message removes itself after 3 seconds (6 seconds when it has an action
 *        button, so there is time to press it). It is a context, like AuthContext.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ToastContext = createContext(null);
let nextId = 1;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (message, { actionLabel, onAction, kind = 'info' } = {}) => {
      const id = nextId++;
      setToasts((list) => [...list, { id, message, actionLabel, onAction, kind }]);
      setTimeout(() => dismiss(id), actionLabel ? 6000 : 3000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-host" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span>{t.message}</span>
            {t.actionLabel && (
              <button
                onClick={() => {
                  dismiss(t.id);
                  t.onAction?.();
                }}
              >
                {t.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext).toast;
