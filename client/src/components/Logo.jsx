/**
 * FILE: client/src/components/Logo.jsx
 *
 * WHAT:  The Settlr logo as a React COMPONENT: two overlapping circles on a
 *        blue-to-violet tile. The shared middle is "the bill you split".
 *
 * HOW A COMPONENT WORKS:
 *   - It is just a function that returns JSX. Use it like an HTML tag: <Logo size={32} />
 *   - `size` is a "prop" (an input). It defaults to 44 if you don't pass one.
 *   - It is an SVG, so it stays sharp at any size and needs no image file.
 *   - The brighter overlap is made by drawing the right circle again, clipped to the
 *     shape of the left circle (clipPath).
 *
 * CONNECTS TO: used in App.jsx now; the login screen and sidebar use it later.
 */
export default function Logo({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-label="Settlr" role="img">
      <defs>
        <linearGradient id="settlr-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C9BFF" />
          <stop offset="0.55" stopColor="#2F55D4" />
          <stop offset="1" stopColor="#6D3FE0" />
        </linearGradient>
        <clipPath id="settlr-clip">
          <circle cx="16" cy="22" r="10" />
        </clipPath>
      </defs>
      <rect width="44" height="44" rx="14" fill="url(#settlr-g)" />
      <circle cx="16" cy="22" r="10" fill="#fff" fillOpacity="0.4" />
      <circle cx="28" cy="22" r="10" fill="#fff" fillOpacity="0.4" />
      <circle cx="28" cy="22" r="10" fill="#fff" clipPath="url(#settlr-clip)" />
    </svg>
  );
}