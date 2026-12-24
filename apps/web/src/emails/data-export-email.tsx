import * as React from 'react';
import { Text } from '@react-email/components';

import { paragraphStyle, TailorEmailShell } from './tailor-email-shell';

interface DataExportEmailProps {
  downloadUrl: string;
}

export function DataExportEmail({ downloadUrl }: DataExportEmailProps) {
  return (
    <TailorEmailShell
      preview="Your Tailor data export ZIP is ready to download"
      heading="Your data export is ready"
      ctaLabel="Download ZIP"
      ctaUrl={downloadUrl}
    >
      <Text style={paragraphStyle}>
        Your requested account archive is ready. It includes your profile, resumes, applications,
        and audit history in JSON format.
      </Text>
    </TailorEmailShell>
  );
}
