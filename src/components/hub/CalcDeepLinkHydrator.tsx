'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { parseCalcDeepLinkParams } from '@/lib/calcDeepLink';
import { useHubStore } from './hubStore';

function CalcDeepLinkReader() {
  const searchParams = useSearchParams();
  const applyCalcDeepLink = useHubStore((s) => s.applyCalcDeepLink);
  const appliedQueryRef = useRef<string | null>(null);

  const queryString = searchParams.toString();

  useEffect(() => {
    if (!queryString || appliedQueryRef.current === queryString) return;
    const parsed = parseCalcDeepLinkParams(searchParams);
    if (!parsed) return;
    appliedQueryRef.current = queryString;
    applyCalcDeepLink(parsed);
  }, [queryString, searchParams, applyCalcDeepLink]);

  return null;
}

export function CalcDeepLinkHydrator() {
  return (
    <Suspense fallback={null}>
      <CalcDeepLinkReader />
    </Suspense>
  );
}
