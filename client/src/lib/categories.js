/**
 * FILE: client/src/lib/categories.js
 *
 * WHAT:  The expense categories and the colour each one uses everywhere (chips, charts).
 * KEEP IN SYNC with server/src/lib/categories.js (the server refuses unknown categories).
 */
export const CATEGORIES = ['Food', 'Travel', 'Shopping', 'Bills', 'Entertainment', 'Education', 'Other'];

export const CATEGORY_COLORS = {
  Food: '#F59E0B',
  Travel: '#0EA5E9',
  Shopping: '#EC4899',
  Bills: '#EF4444',
  Entertainment: '#8B5CF6',
  Education: '#10B981',
  Other: '#64748B',
};
