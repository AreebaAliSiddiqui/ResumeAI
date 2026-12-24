import * as React from 'react';
import { cn } from '../lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string | undefined;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, disabled, ...props }, ref) => {
    const hasError = Boolean(error);

    return (
      <div className="w-full">
        <textarea
          ref={ref}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          className={cn(
            'flex min-h-[112px] w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-text)]',
            'placeholder:text-[var(--color-text-secondary)] transition-[border-color,box-shadow] duration-[var(--duration-fast)]',
            'focus-visible:outline-none focus-visible:border-[var(--color-focus-ring)] focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]/25',
            'disabled:cursor-not-allowed disabled:opacity-55 disabled:bg-[var(--color-surface-2)]',
            hasError ? 'border-[var(--color-danger)]' : 'border-[var(--color-border-strong)]',
            className,
          )}
          {...props}
        />
        {error ? (
          <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--color-danger)]">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';
