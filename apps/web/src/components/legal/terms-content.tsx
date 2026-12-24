import * as React from 'react';
import Link from 'next/link';
import { Badge } from '@resumeai/ui';
import { TermsDocumentIllustration } from '@/components/illustrations';

export function TermsContent({
  privacyHref = '/privacy',
}: {
  privacyHref?: string;
}): React.ReactElement {
  return (
    <>
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_240px]">
        <div>
          <Badge variant="warning">Draft — Pending Owner Review</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-[var(--color-text)]">
            Terms of Service
          </h1>
          <p className="mt-3 text-base text-[var(--color-text-secondary)]">
            Please read these terms carefully. By using Tailor, you agree to these draft Terms of
            Service.
          </p>
        </div>
        <div className="mx-auto w-52 md:w-full">
          <TermsDocumentIllustration className="h-auto w-full" />
        </div>
      </div>

      <article className="mt-10 space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:p-8">
        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">1. Acceptance of Terms</h2>
          <p className="mt-2">
            By accessing or using Tailor, you agree to be bound by these terms and our{' '}
            <Link href={privacyHref} className="underline hover:text-[var(--color-primary)]">
              Privacy Policy
            </Link>
            . If you do not agree, do not use the service.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            2. Your Content &amp; AI Output
          </h2>
          <p className="mt-2">
            You retain ownership of every resume and document you upload. AI-assisted tailoring
            suggestions are provided to help you edit your documents; you are responsible for
            reviewing accuracy and truthfulness before submitting applications.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">3. Acceptable Use</h2>
          <p className="mt-2">
            You may not upload malicious files, attempt to bypass rate limits or security controls,
            or access another user&apos;s data.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            4. Items to Confirm Before Launch
          </h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>Confirm governing law, venue, and legal entity name.</li>
            <li>Confirm limitation of liability and indemnification clauses with counsel.</li>
            <li>Confirm official support and legal notice email addresses.</li>
          </ul>
        </section>
      </article>
    </>
  );
}
