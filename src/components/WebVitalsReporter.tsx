'use client';

import { useEffect } from 'react';
import type { Metric } from 'web-vitals';
import { scheduleIdle } from '@/lib/yieldToMain';

export interface StoredVitalReading {
  name: Metric['name'];
  value: number;
  rating: Metric['rating'];
  path: string;
  ts: number;
}

declare global {
  interface Window {
    __jbVitals?: StoredVitalReading[];
    __jbVitalsInstalled?: boolean;
  }
}

const VALID_PATH_RE = /^\/[a-z0-9\-/]*$/i;

function normalizePath(raw: string): string {
  const clean = (raw || '/').trim() || '/';
  if (clean.length <= 120 && VALID_PATH_RE.test(clean)) {
    return clean;
  }
  return '/';
}

function sendVitalBeacon(metric: Metric): void {
  if (typeof window === 'undefined') return;
  const path = normalizePath(window.location.pathname);
  const value =
    metric.name === 'CLS'
      ? Number(metric.value.toFixed(4))
      : Number(metric.value.toFixed(2));

  const reading: StoredVitalReading = {
    name: metric.name,
    value,
    rating: metric.rating,
    path,
    ts: Date.now(),
  };

  if (!Array.isArray(window.__jbVitals)) {
    window.__jbVitals = [];
  }
  window.__jbVitals.push(reading);
  if (window.__jbVitals.length > 50) {
    window.__jbVitals.shift();
  }

  const body = JSON.stringify({
    name: metric.name,
    value,
    rating: metric.rating,
    path,
    navType: metric.navigationType,
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const ok = navigator.sendBeacon(
        '/api/internal/vitals',
        new Blob([body], { type: 'application/json' })
      );
      if (ok) return;
    }
    if (typeof fetch === 'function') {
      void fetch('/api/internal/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        credentials: 'omit',
      }).catch(() => undefined);
    }
  } catch {
    // Never propagate RUM transport errors
  }
}

export function WebVitalsReporter() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!Array.isArray(window.__jbVitals)) {
      window.__jbVitals = [];
    }
    if (window.__jbVitalsInstalled) return;
    window.__jbVitalsInstalled = true;

    let cancelled = false;
    const cancelIdle = scheduleIdle(() => {
      if (cancelled) return;
      void import('web-vitals')
        .then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
          if (cancelled) return;
          onCLS(sendVitalBeacon);
          onFCP(sendVitalBeacon);
          onINP(sendVitalBeacon);
          onLCP(sendVitalBeacon);
          onTTFB(sendVitalBeacon);
        })
        .catch(() => undefined);
    }, 1200);

    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, []);

  return null;
}
