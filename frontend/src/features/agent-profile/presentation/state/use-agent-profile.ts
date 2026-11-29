'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '@/core/domain/app-error';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import type { AgentSelf } from '../../domain/entities/agent-profile';

/** Failures after which no profile may stay on screen; any other keeps the last data, marked stale. */
const ENDS_SESSION: readonly AppError['kind'][] = ['unauthenticated', 'forbidden', 'pin_change_required'];

export interface AgentProfileState {
  /** The last good answer (memory only), or null. */
  readonly data: AgentSelf | null;
  readonly error: AppError | null;
  /** The first fetch has answered (either way). */
  readonly loaded: boolean;
  /** `data` is older than the last attempt (offline / gateway unreachable). */
  readonly stale: boolean;
  refresh(): Promise<void>;
}

/** Loads GET /agents/me on mount, and again on demand, when the tab becomes visible or the network returns. */
export function useAgentProfile(): AgentProfileState {
  const { container } = useSession();
  const [state, setState] = useState<Omit<AgentProfileState, 'refresh'>>({ data: null, error: null, loaded: false, stale: false });
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    const r = await container.getAgentProfile.execute();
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
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      alive.current = false;
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [refresh]);

  return { ...state, refresh };
}
