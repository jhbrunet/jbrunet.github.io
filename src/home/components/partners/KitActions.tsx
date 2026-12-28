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

  const copy = async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
      timer.current = window.setTimeout(() => setStatus('idle'), 2400);
    } catch {
      setStatus('failed');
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
