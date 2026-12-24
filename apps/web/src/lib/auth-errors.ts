const LINK_EXPIRED = 'This link has expired or was already used. Request a new one.';

const MESSAGES: Record<string, string> = {
  INVALID_TOKEN: LINK_EXPIRED,
  TOKEN_EXPIRED: LINK_EXPIRED,
  EXPIRED_TOKEN: LINK_EXPIRED,
  ATTEMPTS_EXCEEDED: LINK_EXPIRED,
  ACCESS_DENIED: 'Sign-in was cancelled.',
  ACCOUNT_NOT_LINKED:
    'An account with this email already exists. Sign in with your password, then connect the provider in Settings.',
  EMAIL_DOES_NOT_MATCH: 'That provider account uses a different email address.',
  ACCOUNT_ALREADY_LINKED_TO_DIFFERENT_USER:
    'That provider account is already connected to another Tailor account.',
};

/** Turns the `?error=` code Better Auth adds to redirects into a message for people. */
export function describeAuthError(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return MESSAGES[code.toUpperCase()] ?? 'Something went wrong. Please try again.';
}
