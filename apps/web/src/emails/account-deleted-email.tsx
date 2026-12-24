import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

export function AccountDeletedEmail() {
  return (
    <TailorEmailShell
      preview="Your Tailor account has been permanently deleted"
      heading="Account deleted"
      footerNote="This is a confirmation notice that your Tailor account and data were removed."
    >
      <Text style={paragraphStyle}>
        Your Tailor account, active sessions, linked OAuth providers, and uploaded files have been
        permanently removed.
      </Text>
    </TailorEmailShell>
  );
}
