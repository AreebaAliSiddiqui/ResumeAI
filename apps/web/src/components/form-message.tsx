import type { ReactNode } from 'react';

interface FormMessageProps {
  tone: 'error' | 'success';
  children: ReactNode;
}

const TONES = {
  error: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
  success: 'bg-[var(--color-success-soft)] text-[var(--color-success)]',
};

export function FormMessage({ tone, children }: FormMessageProps) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-[var(--radius-sm)] px-3 py-2 text-xs ${TONES[tone]}`}
    >
      {children}
    </p>
  );
}
