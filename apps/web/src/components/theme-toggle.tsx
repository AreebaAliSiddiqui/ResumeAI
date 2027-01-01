'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@resumeai/ui/utils';
import { useTheme } from './providers';

export function ThemeToggle({ className }: { className?: string }): React.ReactElement {
  const t = useTranslations('ThemeToggle');
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? t('switchToLightTheme') : t('switchToDarkTheme')}
      className={cn(
        'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)]',
        'transition-[background-color,border-color,color] duration-[var(--duration-fast)] hover:bg-[var(--color-surface-2)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]',
        className,
      )}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
      )}
    </button>
  );
}
