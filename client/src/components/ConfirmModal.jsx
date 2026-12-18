/**
 * FILE: client/src/components/ConfirmModal.jsx
 *
 * WHAT:  An "Are you sure?" dialog for things that cannot be undone (delete a trip, remove a
 *        friend, renew an invite code). Two buttons: Cancel and the confirm button.
 *
 * HOW:   - onConfirm may be async. While it runs the button shows "Please wait…" and is
 *          disabled, so a double click cannot run the action twice.
 *        - if onConfirm throws, the message is shown inside the dialog and it stays open.
 *        - danger (default true) makes the confirm button red.
 *
 * CONNECTS TO: Modal.jsx; used by pages/TripDetail.jsx.
 */
import { useState } from 'react';
import Modal from './Modal.jsx';

export default function ConfirmModal({ title, message, confirmLabel = 'Delete', danger = true, onConfirm, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onCancel}>
      <div className="form-grid">
        <p className="confirm-text">{message}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={danger ? 'btn-danger-solid' : 'btn-primary'} onClick={confirm} disabled={busy}>
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
