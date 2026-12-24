import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from '../lib/utils';

export interface ProgressProps extends React.ComponentPropsWithoutRef<
  typeof ProgressPrimitive.Root
> {
  value?: number;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'gold';
}

const indicatorVariantMap: Record<NonNullable<ProgressProps['variant']>, string> = {
  default: 'bg-[var(--color-primary)]',
  success: 'bg-[var(--color-success)]',
  warning: 'bg-[var(--color-warning)]',
  danger: 'bg-[var(--color-danger)]',
  gold: 'bg-[var(--color-gold)]',
};

export const Progress = React.forwardRef<
  React.ComponentRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, value = 0, variant = 'default', ...props }, ref) => {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={clamped}
      className={cn(
        'relative h-2.5 w-full overflow-hidden rounded-[var(--radius-full)] bg-[var(--color-surface-2)]',
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn(
          'h-full w-full flex-1 rounded-[var(--radius-full)] transition-transform duration-[var(--duration-base)] ease-[var(--ease-out)]',
          indicatorVariantMap[variant],
        )}
        style={{ transform: `translateX(-${String(100 - clamped)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = 'Progress';
