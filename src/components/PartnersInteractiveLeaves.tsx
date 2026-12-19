'use client';

import { useState } from 'react';
import { CONTACT_EMAIL } from '@/data/shopData';

export function PartnersPrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="hub-btn hub-btn-secondary finish-print-btn"
      onClick={() => window.print()}
    >
      {label}
    </button>
  );
}

export function PartnersCopyEmailButton({
  copyLabel,
  copiedLabel,
  copiedAnnounce,
}: {
  copyLabel: string;
  copiedLabel: string;
  copiedAnnounce: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <>
      <button
        type="button"
        className="hub-btn hub-btn-secondary"
        onClick={() => void handleCopy()}
      >
        {copied ? copiedLabel : copyLabel}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? copiedAnnounce : ''}
      </span>
    </>
  );
}
