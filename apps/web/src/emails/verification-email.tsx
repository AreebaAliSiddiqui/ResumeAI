import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface VerificationEmailProps {
  verifyUrl: string;
  name?: string;
}

export function VerificationEmail({ verifyUrl, name }: VerificationEmailProps) {
  return (
    <TailorEmailShell
      preview="Verify your email address to activate your Tailor account"
      heading="Verify your email address"
      ctaLabel="Verify Email"
      ctaUrl={verifyUrl}
    >
      <Text style={paragraphStyle}>
        {name ? `Hi ${name},` : 'Hi there,'} welcome to Tailor. Please confirm your email address to
        start tailoring your resumes and cover letters.
      </Text>
      <Text style={paragraphStyle}>This verification link expires in 24 hours.</Text>
    </TailorEmailShell>
  );
}
