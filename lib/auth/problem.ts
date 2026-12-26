// Auth-form errors in the app's own words. Pure, so it is unit tested (tests/property/ux-r2c.test.mjs).
//
// A failed sign-in reaches the form in two shapes: a Firebase error (`code: 'auth/invalid-credential'`)
// or the refusal of our own session exchange (`{status, code, message}`). Both land on the same copy,
// and a credentials problem clears the password.

export type AuthErrorLike = { message?: unknown; status?: unknown; code?: unknown } | null | undefined;

/** An error the form can show as-is. `credentials` = the details were wrong, so the password is cleared. */
export class AuthProblem extends Error {
  readonly credentials: boolean;
  constructor(message: string, credentials: boolean) { super(message); this.name = 'AuthProblem'; this.credentials = credentials; }
}

export const AUTH_COPY = {
  wrongDetails: 'That email and password don’t match. Check them and try again.',
  verifyFirst: 'Verify your email first: open the link we sent you, then sign in.',
  tooMany: 'Too many attempts. Wait a minute, then try again.',
  ourSide: 'Sign-in is having trouble on our side, so nothing was wrong with your details. Please try again in a moment.',
  offline: 'We couldn’t reach ContractLock. Check your connection and try again.',
  weak: 'Choose a longer password, at least 8 characters, that isn’t easy to guess.',
  popupBlocked: 'Your browser blocked the Google window. Allow pop-ups for this site, or use your email below.',
  popupClosed: 'The Google window was closed before you finished. Try again, or use your email below.',
  methodOff: 'That way of signing in isn’t available right now. Please use the other one.',
  disabled: 'This account has been turned off. Contact support if that’s a surprise.',
  exists: 'An account with this email already exists. Sign in instead, or reset your password.',
} as const;

const CREDENTIAL_CODES = /^(INVALID_EMAIL_OR_PASSWORD|INVALID_PASSWORD|INVALID_EMAIL|USER_NOT_FOUND|CREDENTIAL_ACCOUNT_NOT_FOUND|INVALID_CREDENTIALS|INVALID_GRANT)$/;
const UNVERIFIED_CODES = /^(EMAIL_NOT_VERIFIED|EMAIL_NOT_CONFIRMED)$/;
const RATE_CODES = /^(TOO_MANY_REQUESTS|OVER_REQUEST_RATE_LIMIT|RATE_LIMITED)$/;
const EXISTS_CODES = /^(USER_ALREADY_EXISTS|USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL|EMAIL_EXISTS)$/;

const FIREBASE: Record<string, readonly [keyof typeof AUTH_COPY, boolean]> = {
  'invalid-credential': ['wrongDetails', true], 'wrong-password': ['wrongDetails', true], 'user-not-found': ['wrongDetails', true], 'invalid-email': ['wrongDetails', true],
  'email-already-in-use': ['exists', false], 'weak-password': ['weak', false], 'password-does-not-meet-requirements': ['weak', false], 'too-many-requests': ['tooMany', false], 'network-request-failed': ['offline', false],
  'popup-blocked': ['popupBlocked', false], 'popup-closed-by-user': ['popupClosed', false], 'cancelled-popup-request': ['popupClosed', false], 'operation-not-allowed': ['methodOff', false], 'user-disabled': ['disabled', false],
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d{3}$/.test(v) ? Number(v) : 0);
/** Codes come upper snake (Better Auth) or lower snake (normalized); compare one way. */
const norm = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : '');

/** Maps a returned or thrown auth error to the copy the form shows. Never throws. */
export function authProblem(error: AuthErrorLike | unknown, mode: string): AuthProblem {
  if (error instanceof AuthProblem) return error;
  // fetch() failing outright (offline, DNS, CORS) is a TypeError with no status.
  if (error instanceof TypeError && !num((error as AuthErrorLike)?.status)) return new AuthProblem(AUTH_COPY.offline, false);
  const e = (error && typeof error === 'object' ? error : {}) as { message?: unknown; status?: unknown; code?: unknown };
  if (typeof e.code === 'string' && e.code.startsWith('auth/')) {
    const known = FIREBASE[e.code.slice(5)];
    return known ? new AuthProblem(AUTH_COPY[known[0]], known[1]) : new AuthProblem(AUTH_COPY.ourSide, false);
  }
  const status = num(e.status), code = norm(e.code);
  const message = typeof e.message === 'string' ? e.message : '';
  if (status === 429 || RATE_CODES.test(code)) return new AuthProblem(AUTH_COPY.tooMany, false);
  if (status >= 500 || (!status && !code && !message)) return new AuthProblem(AUTH_COPY.ourSide, false);
  if (mode === 'sign-in') {
    if (UNVERIFIED_CODES.test(code)) return new AuthProblem(AUTH_COPY.verifyFirst, false);
    if (status === 401 || status === 403 || CREDENTIAL_CODES.test(code) || /invalid (email|password|credentials)/i.test(message)) return new AuthProblem(AUTH_COPY.wrongDetails, true);
  }
  if (mode === 'sign-up' && EXISTS_CODES.test(code)) return new AuthProblem(AUTH_COPY.exists, false);
  // R3-11: an unmapped error keeps what the person typed; only mapped credential errors clear the password.
  return new AuthProblem(message || (mode === 'sign-up' ? 'We couldn’t create the account. Check your details and try again.' : 'Unable to sign in.'), false);
}
