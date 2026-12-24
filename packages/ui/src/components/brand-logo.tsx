import * as React from 'react';
import { cn } from '../lib/utils';

export interface BrandLogoProps {
  className?: string;
  showWordmark?: boolean;
  tone?: 'auto' | 'light' | 'dark';
}

/**
 * Tailor geometric woven-X mark matching docs/design/light.jpeg and dark.jpeg.
 */
export function BrandLogo({
  className,
  showWordmark = true,
  tone = 'auto',
}: BrandLogoProps): React.ReactElement {
  const colorClass =
    tone === 'light'
      ? 'text-[#F1F0E8]'
      : tone === 'dark'
        ? 'text-[#164534]'
        : 'text-[var(--color-primary)]';

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', colorClass, className)}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M9.5 6.5L16 13L22.5 6.5C23.6 5.4 25.4 5.4 26.5 6.5C27.6 7.6 27.6 9.4 26.5 10.5L20 17L26.5 23.5C27.6 24.6 27.6 26.4 26.5 27.5C25.4 28.6 23.6 28.6 22.5 27.5L16 21L9.5 27.5C8.4 28.6 6.6 28.6 5.5 27.5C4.4 26.4 4.4 24.6 5.5 23.5L12 17L5.5 10.5C4.4 9.4 4.4 7.6 5.5 6.5C6.6 5.4 8.4 5.4 9.5 6.5Z"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="13"
          y="14"
          width="6"
          height="6"
          rx="1.2"
          transform="rotate(45 16 17)"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
      {showWordmark ? (
        <span className="text-lg font-extrabold tracking-[0.06em] uppercase leading-none">
          Tailor
        </span>
      ) : null}
    </span>
  );
}
