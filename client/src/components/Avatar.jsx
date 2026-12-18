/**
 * FILE: client/src/components/Avatar.jsx
 *
 * WHAT:  A round badge with a person's first letter, used for trip members.
 * HOW:   the colour is picked from a fixed palette by "hashing" the name (turning the letters
 *        into a number), so the SAME name always gets the SAME colour on every screen, with
 *        no colour stored anywhere.
 *        `size` is in pixels; the letter scales with it.
 */
const PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];

function colorFor(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export default function Avatar({ name = '?', size = 34 }) {
  const letter = [...name.trim()][0]?.toUpperCase() ?? '?';
  return (
    <span
      className="avatar"
      style={{ '--size': `${size}px`, background: colorFor(name) }}
      title={name}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
