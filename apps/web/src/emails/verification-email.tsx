import * as React from 'react';
import { translate } from '@/i18n/translate';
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
      preview={translate('EmailsVerificationEmail.codeIsYourTailorVerificationCode', { code })}
      heading={translate('EmailsVerificationEmail.verifyYourEmailAddress')}
    >
      <Text style={paragraphStyle}>
        {translate('EmailsVerificationEmail.welcomeToTailorEnterThisCode')}
      </Text>
      <Text style={codeStyle}>{code}</Text>
      <Text style={paragraphStyle}>
        {translate('EmailsVerificationEmail.thisCodeExpiresIn10Minutes')}
      </Text>
    </TailorEmailShell>
  );
}
