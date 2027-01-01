import { translate } from '@/i18n/translate';

const linkExpired = (): string => translate('LibAuthErrors.thisLinkHasExpiredOrWas');

const MESSAGES: Record<string, string> = {
  get INVALID_TOKEN() {
    return linkExpired();
  },
  get TOKEN_EXPIRED() {
    return linkExpired();
  },
  get EXPIRED_TOKEN() {
    return linkExpired();
  },
  get ATTEMPTS_EXCEEDED() {
    return linkExpired();
  },
  get ACCESS_DENIED() {
    return translate('LibAuthErrors.signInWasCancelled');
  },
  get ACCOUNT_NOT_LINKED() {
    return translate('LibAuthErrors.anAccountWithThisEmailAlready');
  },
  get EMAIL_DOES_NOT_MATCH() {
    return translate('LibAuthErrors.thatProviderAccountUsesADifferent');
  },
  get ACCOUNT_ALREADY_LINKED_TO_DIFFERENT_USER() {
    return translate('LibAuthErrors.thatProviderAccountIsAlreadyConnected');
  },
};

/** Turns the `?error=` code Better Auth adds to redirects into a message for people. */
export function describeAuthError(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return (
    MESSAGES[code.toUpperCase()] ?? translate('LibAuthErrors.somethingWentWrongPleaseTryAgain')
  );
}
