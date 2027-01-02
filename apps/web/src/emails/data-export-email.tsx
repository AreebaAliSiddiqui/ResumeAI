import * as React from 'react';
import { translate } from '@/i18n/translate';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface DataExportEmailProps {
  downloadUrl: string;
}

export function DataExportEmail({ downloadUrl }: DataExportEmailProps) {
  return (
    <TailorEmailShell
      preview={translate('EmailsDataExportEmail.yourTailorDataExportZipIs')}
      heading={translate('EmailsDataExportEmail.yourDataExportIsReady')}
      ctaLabel={translate('EmailsDataExportEmail.downloadZip')}
      ctaUrl={downloadUrl}
    >
      <Text style={paragraphStyle}>
        {translate('EmailsDataExportEmail.yourRequestedAccountArchiveIsReady')}
      </Text>
    </TailorEmailShell>
  );
}
