/**
 * Bounded-timeout and circuit-breaking fetch wrapper for Supabase SSR/Server calls.
 * Prevents Edge Middleware and Server Components from hanging until platform
 * 504 timeouts when the upstream Supabase project is paused (NXDOMAIN) or unreachable.
 */

export const MIDDLEWARE_AUTH_TIMEOUT_MS = 3500;
export const SERVER_AUTH_TIMEOUT_MS = 4500;
export const DEFAULT_MAX_CONSECUTIVE_FAILURES = 2;

const SUPABASE_AUTH_COOKIE_PATTERN = /^sb-[a-z0-9-]+-auth-token(?:\.\d+)?$/i;

export function hasSupabaseAuthCookie(
  cookies: readonly { name: string; value?: string }[]
): boolean {
  for (const cookie of cookies) {
    if (!cookie.value || cookie.value.trim().length === 0) continue;
    if (
      SUPABASE_AUTH_COOKIE_PATTERN.test(cookie.name) ||
      cookie.name === 'sb-access-token' ||
      cookie.name === 'sb-refresh-token'
    ) {
      return true;
    }
  }
  return false;
}

function linkAbortSignals(
  sources: readonly (AbortSignal | null | undefined)[],
  target: AbortController
): () => void {
  const cleanups: Array<() => void> = [];

  for (const signal of sources) {
    if (!signal) continue;
    if (signal.aborted) {
      if (!target.signal.aborted) {
        target.abort(signal.reason);
      }
      break;
    }
    const onAbort = () => {
      if (!target.signal.aborted) {
        target.abort(signal.reason);
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });
    cleanups.push(() => signal.removeEventListener('abort', onAbort));
  }

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}

export interface BoundedSupabaseFetchOptions {
  timeoutMs?: number;
  totalBudgetMs?: number;
  maxConsecutiveFailures?: number;
  baseFetch?: typeof fetch;
}

export interface BoundedSupabaseFetchHandle {
  fetch: typeof fetch;
  abort: () => void;
  cleanup: () => void;
}

/**
 * Wraps `fetch` with per-call deadlines, optional overall budget, and a
 * consecutive network-failure circuit breaker. Always throws on failure (never
 * returns synthetic 400/401 responses) so Supabase SSR does not purge valid
 * user session cookies during transient outages.
 */
export function createBoundedSupabaseFetch(
  options: BoundedSupabaseFetchOptions = {}
): BoundedSupabaseFetchHandle {
  const timeoutMs = options.timeoutMs ?? SERVER_AUTH_TIMEOUT_MS;
  const totalBudgetMs = options.totalBudgetMs;
  const maxConsecutiveFailures =
    options.maxConsecutiveFailures ?? DEFAULT_MAX_CONSECUTIVE_FAILURES;
  const baseFetch = options.baseFetch ?? globalThis.fetch;

  const budgetController = new AbortController();
  let budgetTimer: ReturnType<typeof setTimeout> | null = null;
  let consecutiveFailures = 0;

  const clearBudgetTimer = () => {
    if (budgetTimer !== null) {
      clearTimeout(budgetTimer);
      budgetTimer = null;
    }
  };

  const abort = () => {
    clearBudgetTimer();
    if (!budgetController.signal.aborted) {
      budgetController.abort(new Error('Supabase auth request aborted'));
    }
  };

  const boundedFetch: typeof fetch = async (input, init) => {
    if (budgetController.signal.aborted || consecutiveFailures >= maxConsecutiveFailures) {
      throw new Error(
        'Supabase auth request aborted after timeout or repeated network failures'
      );
    }

    if (totalBudgetMs !== undefined && budgetTimer === null) {
      budgetTimer = setTimeout(() => {
        if (!budgetController.signal.aborted) {
          budgetController.abort(new Error('Supabase request budget exceeded'));
        }
      }, totalBudgetMs);
    }

    const callController = new AbortController();
    const detachSignals = linkAbortSignals(
      [init?.signal, budgetController.signal],
      callController
    );
    const callTimer = setTimeout(() => {
      if (!callController.signal.aborted) {
        callController.abort(new Error('Supabase request timed out'));
      }
    }, timeoutMs);

    try {
      const response = await baseFetch(input, {
        ...init,
        signal: callController.signal,
      });
      consecutiveFailures = 0;
      return response;
    } catch (err) {
      consecutiveFailures += 1;
      if (consecutiveFailures >= maxConsecutiveFailures && !budgetController.signal.aborted) {
        budgetController.abort(err);
      }
      throw err;
    } finally {
      clearTimeout(callTimer);
      detachSignals();
    }
  };

  return {
    fetch: boundedFetch,
    abort,
    cleanup: clearBudgetTimer,
  };
}

export type TimeoutResult<T> = { timedOut: false; value: T } | { timedOut: true };

/**
 * Races an async operation against `timeoutMs`, silently absorbing any late
 * rejection if the timeout fires first so no UnhandledPromiseRejection occurs.
 */
export async function runWithTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  onTimeout?: () => void
): Promise<TimeoutResult<T>> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  const opPromise = Promise.resolve().then(operation);
  opPromise.catch(() => {
    // Prevent UnhandledPromiseRejection if timeout wins the race.
  });

  const timeoutPromise = new Promise<{ timedOut: true }>((resolve) => {
    timer = setTimeout(() => {
      finished = true;
      onTimeout?.();
      resolve({ timedOut: true });
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([
      opPromise.then((value): TimeoutResult<T> => ({ timedOut: false, value })),
      timeoutPromise,
    ]);
    return result;
  } finally {
    if (!finished && timer !== null) {
      clearTimeout(timer);
    }
  }
}
