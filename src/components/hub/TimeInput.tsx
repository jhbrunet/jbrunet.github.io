'use client';

import { useId, type ReactNode } from 'react';
import type { Locale } from '@/data/runStore';
import { formatMsClient, parseTypedTimeToMs } from '@/lib/fisMathClient';
import { formatTimeDisplayLocale } from '@/lib/formatLocale';
import { HUB_COPY } from './hubCopy';

interface TimeInputProps {
  locale: Locale;
  value: string;
  onChange: (next: string) => void;
  className: string;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  /** Shown under the field while the time is readable; a problem message replaces it. "" for none. */
  hint?: ReactNode;
  /** Leave out the line under the field, for dense rows. */
  compact?: boolean;
}

/**
 * Race time field. Digits are enough (14100 is 1:41.00), so phone keypads without a colon work,
 * and the field rewrites itself on blur to show how the entry was read.
 */
export function TimeInput({
  locale,
  value,
  onChange,
  className,
  id,
  ariaLabel,
  placeholder,
  hint,
  compact = false,
}: TimeInputProps) {
  const t = HUB_COPY[locale].calc;
  const noteId = useId();
  const isInvalid = value.trim() !== '' && parseTypedTimeToMs(value) === null;

  const handleBlur = () => {
    const ms = parseTypedTimeToMs(value);
    if (ms === null) return;
    const next = formatTimeDisplayLocale(formatMsClient(ms), locale);
    if (next !== value) onChange(next);
  };

  return (
    <>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={isInvalid || undefined}
        aria-describedby={compact ? undefined : noteId}
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={handleBlur}
      />
      {!compact && (
        <span
          id={noteId}
          className={`hub-time-note ${isInvalid ? 'is-invalid' : ''}`}
        >
          {isInvalid ? t.timeInvalid : hint ?? t.timeHint}
        </span>
      )}
    </>
  );
}
