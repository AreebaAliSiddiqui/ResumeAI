import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface MagicLinkEmailProps {
  magicUrl: string;
}

export function MagicLinkEmail({ magicUrl }: MagicLinkEmailProps) {
  return (
    <TailorEmailShell
      preview="Your Tailor one-click sign-in link"
      heading="Sign in to Tailor"
      ctaLabel="Open Magic Link"
      ctaUrl={magicUrl}
    >
      <Text style={paragraphStyle}>
        Use the button below to sign in to your Tailor account without a password. This link can
        only be used once and expires in 10 minutes.
      </Text>
    </TailorEmailShell>
  );
}
