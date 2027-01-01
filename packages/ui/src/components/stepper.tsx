import * as React from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { useUiLabels } from './ui-labels';

export type StepStatus = 'complete' | 'current' | 'upcoming' | 'error';

export interface StepItem {
  id: string;
  label: string;
  description?: string | undefined;
  status: StepStatus;
}

export interface StepperProps extends React.HTMLAttributes<HTMLOListElement> {
  steps: StepItem[];
  orientation?: 'horizontal' | 'vertical';
}

export function Stepper({
  steps,
  orientation = 'horizontal',
  className,
  ...props
}: StepperProps): React.ReactElement {
  const labels = useUiLabels();
  return (
    <ol
      aria-label={labels.progressSteps}
      className={cn(
        'flex gap-4',
        orientation === 'vertical' ? 'flex-col' : 'flex-col sm:flex-row sm:items-start',
        className,
      )}
      {...props}
    >
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li
            key={step.id}
            aria-current={step.status === 'current' ? 'step' : undefined}
            className={cn(
              'flex gap-3',
              orientation === 'horizontal' ? 'sm:flex-1 sm:items-center' : 'items-start',
            )}
          >
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-full)] border text-xs font-semibold transition-colors',
                  step.status === 'complete'
                    ? 'border-[var(--color-success)] bg-[var(--color-success)] text-[var(--color-primary-foreground)]'
                    : '',
                  step.status === 'current'
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)] ring-4 ring-[var(--color-sage-soft)]'
                    : '',
                  step.status === 'upcoming'
                    ? 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-secondary)]'
                    : '',
                  step.status === 'error'
                    ? 'border-[var(--color-danger)] bg-[var(--color-danger)] text-[var(--color-danger-foreground)]'
                    : '',
                )}
              >
                {step.status === 'complete' ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : step.status === 'error' ? (
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                ) : (
                  index + 1
                )}
              </span>
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-sm font-medium',
                    step.status === 'upcoming'
                      ? 'text-[var(--color-text-secondary)]'
                      : 'text-[var(--color-text)]',
                  )}
                >
                  {step.label}
                </p>
                {step.description ? (
                  <p className="text-xs text-[var(--color-text-secondary)]">{step.description}</p>
                ) : null}
              </div>
            </div>
            {!isLast && orientation === 'horizontal' ? (
              <div
                aria-hidden="true"
                className={cn(
                  'hidden h-0.5 flex-1 sm:block',
                  step.status === 'complete'
                    ? 'bg-[var(--color-success)]'
                    : 'bg-[var(--color-border)]',
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
