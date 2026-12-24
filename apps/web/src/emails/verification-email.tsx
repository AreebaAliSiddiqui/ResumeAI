import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface VerificationEmailProps {
  code: string;
}

const codeStyle = {
  backgroundColor: '#f5f4f0',
  borderRadius: '8px',
  color: '#132a1e',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '30px',
  fontWeight: '700',
  letterSpacing: '0.3em',
  lineHeight: '40px',
  margin: '0 0 16px',
  padding: '14px 0 14px 0.3em',
  textAlign: 'center' as const,
};

export function VerificationEmail({ code }: VerificationEmailProps) {
  return (
    <TailorEmailShell
      preview={`${code} is your Tailor verification code`}
      heading="Verify your email address"
    >
      <Text style={paragraphStyle}>
        Welcome to Tailor. Enter this code on the verification page to activate your account:
      </Text>
      <Text style={codeStyle}>{code}</Text>
      <Text style={paragraphStyle}>
        This code expires in 10 minutes. Never share it with anyone.
      </Text>
    </TailorEmailShell>
  );
}
