'use client';

import * as React from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { Input } from '@resumeai/ui';

import { FaqAccordion } from '@/components/faq-accordion';
import { HELP_FAQ, HELP_GROUPS, searchGuides } from '@/lib/help';

/** Used at /help and at /app/help, so that signed-in users keep their place. */
export function HelpCentre({
  basePath,
  children,
}: {
  basePath: '/help' | '/app/help';
  children?: React.ReactNode;
}): React.ReactElement {
  const [search, setSearch] = React.useState('');
  const guides = searchGuides(search);
  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--color-text)]">Help centre</h1>
        <p className="mt-2 text-[var(--color-text-secondary)]">
          A short guide for every feature, and answers to common questions.
        </p>
        {children}
        <div className="mt-5 max-w-md">
          <Input
            type="search"
            aria-label="Search the guides"
            placeholder="Search the guides…"
            leadingIcon={<Search className="h-4 w-4" />}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
          <p role="status" className="mt-2 min-h-4 text-xs text-[var(--color-text-secondary)]">
            {search.trim()
              ? guides.length === 0
                ? 'No guide matches. Try another word.'
                : `${String(guides.length)} ${guides.length === 1 ? 'guide' : 'guides'} found`
              : ''}
          </p>
        </div>
      </div>

      {HELP_GROUPS.map((group) => {
        const own = guides.filter((guide) => guide.group === group);
        if (own.length === 0) return null;
        return (
          <section key={group} aria-label={group}>
            <h2 className="text-xl font-semibold text-[var(--color-text)]">{group}</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {own.map((guide) => (
                <li key={guide.slug}>
                  <Link
                    href={`${basePath}/${guide.slug}`}
                    className="block h-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
                  >
                    <span className="font-medium text-[var(--color-text)]">{guide.title}</span>
                    <span className="mt-1 block text-sm text-[var(--color-text-secondary)]">
                      {guide.summary}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section aria-labelledby="help-faq">
        <h2 id="help-faq" className="text-xl font-semibold text-[var(--color-text)]">
          Frequently asked questions
        </h2>
        <div className="mt-3">
          <FaqAccordion items={HELP_FAQ} />
        </div>
      </section>
    </div>
  );
}
