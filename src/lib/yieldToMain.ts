'use client';

type SchedulerWithYield = {
  yield?: () => Promise<void>;
};

/**
 * Cooperatively yields control back to the browser main thread using the
 * Prioritized Task Scheduling API (`scheduler.yield()`) with a `setTimeout(0)`
 * fallback so heavy UI state transitions stay well under the 50ms Long Task ceiling.
 */
export function yieldToMain(): Promise<void> {
  if (typeof globalThis !== 'undefined') {
    const sched = (globalThis as { scheduler?: SchedulerWithYield }).scheduler;
    if (sched && typeof sched.yield === 'function') {
      try {
        return sched.yield();
      } catch {
        // Fall back cleanly if scheduler.yield throws in restricted contexts
      }
    }
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Yield until after the next browser paint frame so user-input interactions
 * commit visual feedback before deferred heavy work begins.
 */
export function yieldAfterPaint(): Promise<void> {
  if (
    typeof window !== 'undefined' &&
    typeof window.requestAnimationFrame === 'function'
  ) {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 0);
      });
    });
  }
  return yieldToMain();
}

/**
 * Schedules low-priority work (e.g., idle telemetry or background cache maintenance)
 * without competing with hydration or immediate user input.
 */
export function scheduleIdle(cb: () => void, timeoutMs = 1500): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const win = window as Window & {
    requestIdleCallback?: (
      callback: () => void,
      options?: { timeout: number }
    ) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(cb, { timeout: timeoutMs });
    return () => {
      win.cancelIdleCallback?.(id);
    };
  }
  const timerId = window.setTimeout(cb, Math.min(timeoutMs, 400));
  return () => {
    window.clearTimeout(timerId);
  };
}
