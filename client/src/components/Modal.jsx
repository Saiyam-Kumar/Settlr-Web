/**
 * FILE: client/src/components/Modal.jsx
 *
 * WHAT:  A dialog that floats above the page: a centred card on desktop and a sheet that
 *        slides up from the bottom on phones. Esc, the X button or a click outside closes it.
 *
 * HOW:   - an effect listens for the Escape key and locks page scrolling while it is open
 *          (the cleanup undoes both when it closes)
 *        - onMouseDown on the dark backdrop closes it only when the click is on the
 *          backdrop itself (e.target === e.currentTarget), not on the card
 *        - role="dialog" + aria-modal help screen readers
 *        - `wide` gives forms with many fields (the trip expense form) more room on desktop
 */
import { useEffect } from 'react';

export default function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn-plain" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
