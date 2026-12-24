import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Database, Lock, ShieldCheck } from 'lucide-react';
import { Badge, BrandLogo } from '@resumeai/ui';
import { ShieldLockIllustration } from '@/components/illustrations';
import { LandingFooter } from '@/components/landing-footer';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = {
  title: 'Privacy Policy (Draft)',
  description:
    'Draft privacy policy for Tailor describing current data handling and AI processing.',
};

export default function PrivacyPage(): React.ReactElement {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/70 bg-[var(--color-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo />
          </Link>
          <nav aria-label="Legal navigation" className="flex items-center gap-5 text-sm">
            <Link
              href="/"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            >
              Home
            </Link>
            <Link
              href="/privacy"
              aria-current="page"
              className="font-semibold text-[var(--color-primary)]"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            >
              Terms
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16"
      >
        <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_240px]">
          <div>
            <Badge variant="warning">Draft — Pending Owner Review</Badge>
            <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-[var(--color-text)]">
              Privacy Policy
            </h1>
            <p className="mt-3 text-base text-[var(--color-text-secondary)]">
              Your privacy matters to us. This draft reflects what the Tailor / ResumeAI codebase
              currently does and flags items that require legal confirmation before public launch.
            </p>
          </div>
          <div className="mx-auto w-52 md:w-full">
            <ShieldLockIllustration className="h-auto w-full" />
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              icon: Database,
              title: 'What We Collect',
              body: 'Uploaded resumes, target job descriptions, and basic account metadata once authentication is enabled.',
            },
            {
              icon: Lock,
              title: 'How We Use It',
              body: 'Solely to generate tailored resume output, maintain user-scoped storage, and operate the service.',
            },
            {
              icon: ShieldCheck,
              title: 'Your Rights',
              body: 'Access, export, or delete your stored data. Every database query is scoped to the signed-in user.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-[var(--color-text)]">
                  {card.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {card.body}
                </p>
              </div>
            );
          })}
        </div>

        <article className="mt-10 space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:p-8">
          <section>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">
              1. Third-Party AI Processing
            </h2>
            <p className="mt-2">
              In the current legacy prototype (<code className="font-mono">legacy/app.py</code>),
              resume text and job descriptions are sent to <strong>Google Gemini</strong> via the{' '}
              <code className="font-mono">google-genai</code> SDK (
              <code className="font-mono">gemini-3.6-flash</code>) to generate tailored content. We
              do not log resume text, job descriptions, or personal data in application logs.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">
              2. Infrastructure &amp; Storage
            </h2>
            <p className="mt-2">
              The production backend is configured to use PostgreSQL (user-scoped tables with
              cascading deletes), Valkey/Redis for rate limiting and background job queues, and
              optional Sentry error reporting with release tagging.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">
              3. Items to Confirm Before Launch
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Confirm official contact email address, legal entity name, and jurisdiction.</li>
              <li>
                Confirm final AI sub-processor list (Google Gemini, plus planned Groq / OpenRouter
                fallbacks) and data retention terms with each provider.
              </li>
              <li>
                Confirm retention period for raw uploaded PDF/DOCX files (planned 24-hour
                auto-delete on Cloudflare R2).
              </li>
              <li>
                Confirm analytics/observability sub-processors (Sentry, Grafana Cloud, Umami,
                Resend).
              </li>
            </ul>
          </section>
        </article>
      </main>

      <LandingFooter />
    </div>
  );
}
