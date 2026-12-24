import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface PasswordResetEmailProps {
  resetUrl: string;
}

export function PasswordResetEmail({ resetUrl }: PasswordResetEmailProps) {
  return (
    <TailorEmailShell
      preview="Reset your Tailor account password"
      heading="Reset your password"
      ctaLabel="Reset Password"
      ctaUrl={resetUrl}
    >
      <Text style={paragraphStyle}>
        We received a request to reset your Tailor password. Click the button below to choose a new
        password. This link expires in 1 hour.
      </Text>
    </TailorEmailShell>
  );
}
