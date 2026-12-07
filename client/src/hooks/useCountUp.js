/**
 * FILE: client/src/hooks/useCountUp.js
 *
 * WHAT:  useCountUp(1500) returns a number that smoothly counts from 0 up to 1500.
 *        Used for the big numbers on the dashboard and the landing page.
 *
 * HOW:   requestAnimationFrame calls our function before every screen repaint (about 60
 *        times a second). Each frame we work out how far through the animation we are
 *        (0 to 1), ease it (fast start, slow finish) and set the value. If the user asked
 *        their system for reduced motion, we skip straight to the final number.
 */
import { useEffect, useState } from 'react';

export function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof requestAnimationFrame === 'undefined' || !target) {
      setValue(target || 0);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // "ease-out cubic"
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame); // stop if the number changes or the page closes
  }, [target, duration]);

  return value;
}
