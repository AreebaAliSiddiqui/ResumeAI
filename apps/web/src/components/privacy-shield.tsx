'use client';

import {
  badgeVariants,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@resumeai/ui';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { countRedactions, describeRedactions, type PrivacyReport } from '@/lib/ai';

/** A badge that says how much was hidden from the AI, and opens the text that was sent. */
export function PrivacyShield({
  redactions,
  loadReport,
}: {
  redactions: Record<string, number>;
  loadReport: () => Promise<PrivacyReport>;
}): React.ReactElement {
  const [report, setReport] = useState<PrivacyReport | null>(null);
  const [failed, setFailed] = useState(false);
  const count = countRedactions(redactions);

  function handleOpenChange(open: boolean) {
    if (!open || report) return;
    setFailed(false);
    loadReport().then(setReport, () => {
      setFailed(true);
    });
  }

  return (
    <Dialog onOpenChange={handleOpenChange}>
      <DialogTrigger
        className={`${badgeVariants({ variant: 'success' })} cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]`}
      >
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        Privacy Shield: {count} {count === 1 ? 'detail' : 'details'} hidden
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Privacy Shield</DialogTitle>
          <DialogDescription className="pr-6">
            {count > 0
              ? 'These details were replaced with placeholders before anything was sent to the AI, and put back afterwards.'
              : 'No personal details were found in this text.'}
          </DialogDescription>
        </DialogHeader>
        {count > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {describeRedactions(redactions).map((text) => (
              <li key={text} className={badgeVariants({ variant: 'outline' })}>
                {text}
              </li>
            ))}
          </ul>
        ) : null}
        <h3 className="mt-4 text-sm font-medium text-[var(--color-text)]">
          What the AI received{report ? ` (${report.model})` : ''}
        </h3>
        {report ? (
          <div
            role="region"
            aria-label="Text sent to the AI"
            tabIndex={0}
            className="mt-2 max-h-[50vh] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-sm break-words whitespace-pre-wrap text-[var(--color-text)]"
          >
            {report.sent_text}
          </div>
        ) : (
          <p role="status" className="mt-2 text-sm text-[var(--color-text-secondary)]">
            {failed ? 'The text could not be loaded. Close this and try again.' : 'Loading...'}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
