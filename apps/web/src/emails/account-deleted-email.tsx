import * as React from 'react';
import { translate } from '@/i18n/translate';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

export function AccountDeletedEmail() {
  return (
    <TailorEmailShell
      preview={translate('EmailsAccountDeletedEmail.yourTailorAccountHasBeenPermanently')}
      heading={translate('EmailsAccountDeletedEmail.accountDeleted')}
      footerNote={translate('EmailsAccountDeletedEmail.thisIsAConfirmationNoticeThat')}
    >
      <Text style={paragraphStyle}>
        {translate('EmailsAccountDeletedEmail.yourTailorAccountActiveSessionsLinked')}
      </Text>
    </TailorEmailShell>
  );
}
