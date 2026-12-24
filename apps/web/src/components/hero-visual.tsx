'use client';

import * as React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import { SparkleIcon } from './illustrations';

const PLAIN_BULLET = 'Worked on API performance for checkout.';
const TAILORED_BULLET = 'Cut checkout API p95 latency 38% via Redis caching & SQL indexing.';

export function HeroVisual(): React.ReactElement {
  const prefersReduced = useReducedMotion();
  const [stage, setStage] = React.useState<'before' | 'tailoring' | 'after'>(
    prefersReduced ? 'after' : 'before',
  );

  React.useEffect(() => {
    if (prefersReduced) {
      setStage('after');
      return;
    }

    const t1 = window.setTimeout(() => {
      setStage('tailoring');
    }, 900);
    const t2 = window.setTimeout(() => {
      setStage('after');
    }, 1700);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [prefersReduced]);

  const showAfter = stage === 'after' || Boolean(prefersReduced);

  return (
    <div
      className="relative mx-auto flex min-h-[340px] w-full max-w-[540px] items-center justify-center sm:min-h-[400px]"
      aria-label="Illustration showing a resume bullet transforming from a plain draft into a tailored version with checkmarks"
    >
      {/* Soft organic botanical wave backdrops */}
      <svg
        viewBox="0 0 540 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M44 212C34 108 142 36 284 52C424 68 510 144 498 250C486 356 372 406 232 390C92 374 54 316 44 212Z"
          fill="var(--color-sage)"
          fillOpacity="0.22"
        />
        <path
          d="M86 276C124 198 264 236 378 188C446 160 492 204 484 268C476 342 384 396 254 388C136 380 58 334 86 276Z"
          fill="var(--color-secondary)"
          fillOpacity="0.24"
        />
        <path
          d="M118 318C188 262 292 318 398 274C456 250 478 292 444 334C400 388 268 408 176 384C116 368 88 342 118 318Z"
          fill="var(--color-primary)"
          fillOpacity="0.18"
        />
      </svg>

      {/* Gold sparkle */}
      <motion.div
        className="absolute right-4 top-8 z-20 sm:right-8 sm:top-6"
        initial={prefersReduced ? false : { scale: 0.7, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        <SparkleIcon className="h-9 w-9 drop-shadow-sm sm:h-11 sm:w-11" />
      </motion.div>

      {/* Curved arrow connecting Before -> After */}
      <svg
        viewBox="0 0 110 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="absolute left-1/2 top-5 z-20 w-24 -translate-x-1/2 text-[var(--color-primary)] sm:top-7 sm:w-28"
      >
        <path
          d="M12 46C34 10 74 10 96 36"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M86 35L97 37L94 26"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Cards container */}
      <div className="relative z-10 grid w-full grid-cols-1 items-center gap-4 px-2 sm:grid-cols-2 sm:gap-2">
        {/* Before Card */}
        <motion.div
          initial={prefersReduced ? false : { rotate: -6, y: 12, opacity: 0.92 }}
          animate={{ rotate: -5, y: 0, opacity: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-md)] sm:-mr-2"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Before
            </span>
            <span className="h-2 w-10 rounded-full bg-[var(--color-border)]" aria-hidden="true" />
          </div>
          <div className="space-y-2.5">
            <div className="h-2.5 w-3/4 rounded-full bg-[var(--color-surface-2)]" />
            <div className="h-2.5 w-1/2 rounded-full bg-[var(--color-surface-2)]" />
            <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-xs leading-relaxed text-[var(--color-text-secondary)]">
              {PLAIN_BULLET}
            </div>
            <div className="h-2.5 w-5/6 rounded-full bg-[var(--color-surface-2)]" />
            <div className="h-2.5 w-2/3 rounded-full bg-[var(--color-surface-2)]" />
          </div>
        </motion.div>

        {/* After Card */}
        <motion.div
          initial={prefersReduced ? false : { rotate: 5, y: 18, opacity: 0.95 }}
          animate={{ rotate: 4, y: 10, opacity: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="rounded-[var(--radius-xl)] border border-[var(--color-sage)]/60 bg-[var(--color-surface)] p-5 shadow-[var(--shadow-lg)] sm:-ml-1"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              After
            </span>
            <span className="rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-success)]">
              Tailored
            </span>
          </div>

          <div className="space-y-3">
            <motion.div
              key={showAfter ? 'tailored' : 'plain'}
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/30 bg-[var(--color-success-soft)]/50 p-3 text-xs font-medium leading-relaxed text-[var(--color-text)]"
            >
              {showAfter ? TAILORED_BULLET : PLAIN_BULLET}
            </motion.div>

            {[
              'Aligned to target role skills',
              'Clear measurable impact',
              'ATS-friendly structure',
            ].map((item, idx) => (
              <motion.div
                key={item}
                initial={prefersReduced ? false : { opacity: 0, x: -6 }}
                animate={showAfter ? { opacity: 1, x: 0 } : { opacity: 0.35, x: 0 }}
                transition={{ duration: 0.2, delay: prefersReduced ? 0 : idx * 0.08 }}
                className="flex items-center gap-2.5 text-xs text-[var(--color-text)]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-success)] text-[var(--color-primary-foreground)]"
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
                <span>{item}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
