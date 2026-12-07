/**
 * FILE: client/src/components/Logo.jsx   (FIXED)
 *
 * WHAT:  The Settlr logo as a React component: two overlapping circles on a gradient tile.
 *        The brighter overlap is "the bill you split".
 *
 * THE BUG THIS FIXES:  an SVG gradient is referenced by an id (url(#settlr-g)). The old
 *        file used the SAME id every time. The sidebar and the phone top bar both draw the
 *        logo, and the hidden one came first in the page, so the browser used the hidden
 *        (invisible) gradient and the tile lost its colour. useId() gives every logo its
 *        own unique id, so each one finds its own gradient.
 */
import { useId } from 'react';

export default function Logo({ size = 44 }) {
  // useId returns something like ":r1:". Keep only letters, digits and - _ so it is safe in url(#...)
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const grad = `lg-${uid}`;
  const clip = `lc-${uid}`;

  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-label="Settlr" role="img">
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C9BFF" />
          <stop offset="0.55" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
        <clipPath id={clip}>
          <circle cx="16" cy="22" r="10" />
        </clipPath>
      </defs>
      <rect width="44" height="44" rx="14" fill={`url(#${grad})`} />
      <circle cx="16" cy="22" r="10" fill="#fff" fillOpacity="0.4" />
      <circle cx="28" cy="22" r="10" fill="#fff" fillOpacity="0.4" />
      <circle cx="28" cy="22" r="10" fill="#fff" clipPath={`url(#${clip})`} />
    </svg>
  );
}
