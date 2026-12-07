/**
 * FILE: client/src/components/CategoryChip.jsx
 *
 * WHAT:  A small coloured pill with the category name ("Food", "Travel"...).
 * HOW:   the colour comes from lib/categories.js; the background is the same colour at
 *        13% strength (hex "22" is the transparency), so it works on light AND dark themes.
 */
import { CATEGORY_COLORS } from '../lib/categories.js';

export default function CategoryChip({ category }) {
  const color = CATEGORY_COLORS[category] || '#64748B';
  return (
    <span className="chip" style={{ background: `${color}22`, color }}>
      {category}
    </span>
  );
}
