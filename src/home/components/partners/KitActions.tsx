'use client';

import { useEffect, useRef, useState } from 'react';

interface CopyButtonProps {
  text: string;
  label: string;
  copied: string;
  failed: string;
}

export function CopyButton({ text, label, copied, failed }: CopyButtonProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const settle = (next: 'copied' | 'failed', stay: number) => {
    setStatus(next);
    timer.current = window.setTimeout(() => setStatus('idle'), stay);
  };

  const copy = async () => {
    window.clearTimeout(timer.current);
    // Emptied first, so a second press is announced again.
    setStatus('idle');
    try {
      await navigator.clipboard.writeText(text);
      settle('copied', 2400);
    } catch {
      settle('failed', 7000);
    }
  };

  return (
    <span className="kit-copy">
      <button type="button" className="kit-button" onClick={() => void copy()}>
        {label}
      </button>
      <span role="status">{status === 'copied' ? copied : status === 'failed' ? failed : ''}</span>
    </span>
  );
}

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="kit-button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
