/**
 * FILE: server/src/lib/inviteCode.js
 *
 * WHAT:  Invite codes for trips: an 8-character code like "K7MPX2QA" that a friend types to join.
 * WHY THESE CHOICES:
 *   - the alphabet leaves out look-alikes (0/O, 1/I) so a code read aloud is never mistyped
 *   - 32 characters ^ 8 positions = about 1.1 trillion codes, so guessing one is hopeless
 *   - randomInt is Node's SECURE random source. Math.random() is predictable: never use it for security.
 *   - normalizeInviteCode accepts what people really type: lower case, spaces, dashes.
 * CONNECTS TO: routes/trips.js, lib/tripSchemas.js.
 */
import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 8) {
  let code = '';
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** " k7mp-x2qa " -> "K7MPX2QA" */
export function normalizeInviteCode(text) {
  return String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
