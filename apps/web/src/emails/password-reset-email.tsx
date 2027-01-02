import * as React from 'react';
import { translate } from '@/i18n/translate';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface PasswordResetEmailProps {
  resetUrl: string;
}

export function PasswordResetEmail({ resetUrl }: PasswordResetEmailProps) {
  return (
    <TailorEmailShell
      preview={translate('EmailsPasswordResetEmail.resetYourTailorAccountPassword')}
      heading={translate('EmailsPasswordResetEmail.resetYourPassword')}
      ctaLabel={translate('EmailsPasswordResetEmail.resetPassword')}
      ctaUrl={resetUrl}
    >
      <Text style={paragraphStyle}>
        {translate('EmailsPasswordResetEmail.weReceivedARequestToReset')}
      </Text>
    </TailorEmailShell>
  );
}
