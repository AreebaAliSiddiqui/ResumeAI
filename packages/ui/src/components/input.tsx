import * as React from 'react';
import { cn } from '../lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string | undefined;
  leadingIcon?: React.ReactNode;
  trailingElement?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', error, leadingIcon, trailingElement, disabled, ...props }, ref) => {
    const hasError = Boolean(error);

    return (
      <div className="w-full">
        <div
          className={cn(
            'flex h-11 w-full items-center gap-2 rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5',
            'transition-[border-color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
            'focus-within:border-[var(--color-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--color-focus-ring)]/25',
            hasError ? 'border-[var(--color-danger)]' : 'border-[var(--color-border-strong)]',
            disabled ? 'cursor-not-allowed opacity-55 bg-[var(--color-surface-2)]' : '',
            className,
          )}
        >
          {leadingIcon ? (
            <span className="shrink-0 text-[var(--color-text-secondary)]" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          <input
            ref={ref}
            type={type}
            disabled={disabled}
            aria-invalid={hasError || undefined}
            className={cn(
              'h-full w-full bg-transparent text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-secondary)]',
              'focus:outline-none disabled:cursor-not-allowed',
            )}
            {...props}
          />
          {trailingElement ? <span className="shrink-0">{trailingElement}</span> : null}
        </div>
        {error ? (
          <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--color-danger)]">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
Input.displayName = 'Input';
