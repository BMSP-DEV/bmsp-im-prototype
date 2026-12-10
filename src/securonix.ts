/* Each analyst's Securonix token (requirement 14). Each SOC account keeps its own token, so a case closed on
   Securonix is closed in that person's name, never through a shared account. */

import type { Tone } from './ui';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

/* A token this close to its expiry counts as expiring. */
const EXPIRING_DAYS = 30;

/* Whole days until `at`, rounded up; 0 or less once it has passed. */
export const daysLeft = (at: number, now = Date.now()) => Math.ceil((at - now) / DAY);

/* The value is write-only. Customer accounts never have one. */
export interface SecuronixToken {
  setAt: number;
  expiresAt: number;
  lastUsedAt: number | null;
  lastCheck: { at: number; ok: boolean; text: string } | null;
}

export type TokenState = 'none' | 'expired' | 'expiring' | 'ok';
export const TOKEN_STATE_LABEL: Record<TokenState, string> = { none: 'No token yet', expired: 'Token expired', expiring: 'Token expiring soon', ok: 'Working' };
export const TOKEN_STATE_TONE: Record<TokenState, Tone> = { none: 'gray', expired: 'red', expiring: 'amber', ok: 'green' };

export function tokenState(token: SecuronixToken | null | undefined, now = Date.now()): TokenState {
  if (!token) return 'none';
  if (token.expiresAt <= now) return 'expired';
  return token.expiresAt - now <= EXPIRING_DAYS * DAY ? 'expiring' : 'ok';
}

/* By account id; an account that is missing has no token. */
export const SECURONIX_TOKENS: Record<string, SecuronixToken> = {
  'a-nida': { setAt: NOW - 40 * DAY, expiresAt: NOW + 325 * DAY, lastUsedAt: NOW - 2 * HOUR, lastCheck: { at: NOW - 40 * DAY, ok: true, text: 'Securonix accepts this token; can close incidents as nida.s' } },
  /* Expired two days ago: closing a case on Securonix fails for him until he sets a new one. */
  'a-korn': { setAt: NOW - 367 * DAY, expiresAt: NOW - 2 * DAY, lastUsedAt: NOW - 3 * DAY, lastCheck: { at: NOW - 2 * DAY + 3 * HOUR, ok: false, text: '401 Unauthorized: Token expired' } },
  'a-thanaphon': { setAt: NOW - 359 * DAY, expiresAt: NOW + 6 * DAY, lastUsedAt: NOW - 7 * HOUR, lastCheck: { at: NOW - 359 * DAY, ok: true, text: 'Securonix accepts this token; can close incidents as thanaphon.r' } },
  'a-pakin': { setAt: NOW - 120 * DAY, expiresAt: NOW + 245 * DAY, lastUsedAt: NOW - 2 * DAY, lastCheck: null },
  'a-kittipong': { setAt: NOW - 300 * DAY, expiresAt: NOW + 65 * DAY, lastUsedAt: NOW - 98 * DAY, lastCheck: null },
};

/* Prototype only: the name Securonix knows the person by. */
export const securonixUser = (email: string) => email.split('@')[0];
