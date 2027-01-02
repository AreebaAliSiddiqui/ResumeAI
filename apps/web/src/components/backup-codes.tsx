'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';
import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';

export function BackupCodes({ codes }: { codes: string[] }) {
  const t = useTranslations('BackupCodes');
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleDownload() {
    const url = URL.createObjectURL(new Blob([codes.join('\n')], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tailor-backup-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--color-text-secondary)]">
        {t('saveTheseBackupCodesSomewhereSafe')}
      </p>
      <ul
        aria-label={t('backupCodes')}
        className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-center font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? t('copied') : t('copy')}
        </Button>
        <Button variant="outline" size="sm" onClick={handleDownload}>
          <Download className="h-4 w-4" />
          {t('download')}
        </Button>
      </div>
    </div>
  );
}
