import * as React from 'react';
import { translate } from '@/i18n/translate';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface MagicLinkEmailProps {
  magicUrl: string;
}

export function MagicLinkEmail({ magicUrl }: MagicLinkEmailProps) {
  return (
    <TailorEmailShell
      preview={translate('EmailsMagicLinkEmail.yourTailorOneClickSignIn')}
      heading={translate('EmailsMagicLinkEmail.signInToTailor')}
      ctaLabel={translate('EmailsMagicLinkEmail.openMagicLink')}
      ctaUrl={magicUrl}
    >
      <Text style={paragraphStyle}>
        {translate('EmailsMagicLinkEmail.useTheButtonBelowToSign')}
      </Text>
    </TailorEmailShell>
  );
}
