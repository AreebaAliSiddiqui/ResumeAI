'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';

interface OtpInputProps {
  /** Digits by position; a space marks an empty box before a filled one. */
  value: string;
  onChange: (value: string) => void;
  length?: number;
  label?: string;
}

export function isCompleteOtp(value: string, length = 6): boolean {
  return value.length === length && /^\d+$/.test(value);
}

export function OtpInput({ value, onChange, length = 6, label }: OtpInputProps) {
  const t = useTranslations('OtpInput');
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => (value[idx] ?? '').trim());

  function focusBox(idx: number) {
    inputRefs.current[Math.max(0, Math.min(idx, length - 1))]?.focus();
  }

  function setDigits(next: string[]) {
    onChange(
      next
        .map((digit) => digit || ' ')
        .join('')
        .trimEnd(),
    );
  }

  /** Writes digits from a box onwards, as typing, pasting and SMS autofill all need. */
  function writeFrom(idx: number, typed: string) {
    const next = [...digits];
    const chars = typed.slice(0, length - idx);
    for (let offset = 0; offset < chars.length; offset += 1) {
      next[idx + offset] = chars.charAt(offset);
    }
    setDigits(next);
    focusBox(idx + chars.length);
  }

  function handleChange(idx: number, raw: string) {
    let typed = raw.replace(/\D/g, '');
    const current = digits[idx] ?? '';
    if (!typed) {
      if (!raw) {
        setDigits(digits.map((digit, i) => (i === idx ? '' : digit)));
      }
      return;
    }
    // Typing into a filled box replaces its digit.
    if (current && typed.length === 2) {
      typed = typed.startsWith(current) ? typed.slice(1) : typed.slice(0, 1);
    }
    writeFrom(idx, typed);
  }

  function handleKeyDown(idx: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      e.preventDefault();
      setDigits(digits.map((digit, i) => (i === idx - 1 ? '' : digit)));
      focusBox(idx - 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(idx - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(idx + 1);
    }
  }

  function handlePaste(idx: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (pasted) {
      writeFrom(pasted.length >= length ? 0 : idx, pasted);
    }
  }

  return (
    <div
      role="group"
      aria-label={label ?? t('n6DigitVerificationCode')}
      className="grid grid-cols-6 gap-2"
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          aria-label={t('digitIdxOfLength', { idx: idx + 1, length })}
          value={digit}
          onChange={(e) => {
            handleChange(idx, e.target.value);
          }}
          onFocus={(e) => {
            e.target.select();
          }}
          onKeyDown={(e) => {
            handleKeyDown(idx, e);
          }}
          onPaste={(e) => {
            handlePaste(idx, e);
          }}
          className="h-11 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-center font-mono text-base font-semibold text-[var(--color-text)] transition focus:border-[var(--color-focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus-ring)]/25"
        />
      ))}
    </div>
  );
}
