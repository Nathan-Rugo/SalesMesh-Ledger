'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '@/core/domain/app-error';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import type { Overview } from '../../domain/entities/admin-console';

export const OVERVIEW_POLL_MS = 30_000;
/** Failures after which no figures may stay on screen; any other keeps the last ones, marked stale. */
const ENDS_SESSION: readonly AppError['kind'][] = ['unauthenticated', 'forbidden', 'pin_change_required'];

export interface OverviewState {
  readonly data: Overview | null;
  readonly error: AppError | null;
  readonly loaded: boolean;
  /** `data` is older than the last attempt (offline / gateway unreachable). */
  readonly stale: boolean;
  refresh(): Promise<void>;
}

/** The 7-day overview, polled while the page is visible (same rules as the risk queue). */
export function useOverview(pollMs: number = OVERVIEW_POLL_MS): OverviewState {
  const { container } = useSession();
  const [state, setState] = useState<Omit<OverviewState, 'refresh'>>({ data: null, error: null, loaded: false, stale: false });
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    const r = await container.getOverview.execute();
    if (!alive.current) return;
    setState((s) => {
      if (r.ok) return { data: r.value, error: null, loaded: true, stale: false };
      if (ENDS_SESSION.includes(r.error.kind)) return { data: null, error: r.error, loaded: true, stale: false };
      return { data: s.data, error: r.error, loaded: true, stale: s.data !== null };
    });
  }, [container]);

  useEffect(() => {
    alive.current = true;
    const wake = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    void refresh();
    const poll = setInterval(wake, pollMs);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    return () => {
      alive.current = false;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, [refresh, pollMs]);

  return { ...state, refresh };
}
