import * as React from 'react';

import { SUPPORT_EMAIL } from '@/lib/support';

export interface LegalSection {
  title: string;
  paragraphs?: React.ReactNode[];
  points?: string[];
}

export function SupportLink(): React.ReactElement {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-[var(--color-primary)]">
      {SUPPORT_EMAIL}
    </a>
  );
}

export function LegalSections({ sections }: { sections: LegalSection[] }): React.ReactElement {
  return (
    <article className="mt-10 space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:p-8">
      {sections.map(({ title, paragraphs = [], points = [] }, number) => (
        <section key={title}>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {number + 1}. {title}
          </h2>
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="mt-2">
              {paragraph}
            </p>
          ))}
          {points.length > 0 && (
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              {points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </article>
  );
}
