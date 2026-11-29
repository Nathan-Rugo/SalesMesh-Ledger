'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '@/core/domain/app-error';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import type { AgentDetail } from '../../domain/entities/agent-detail';

/** Failures after which no detail may stay on screen; any other keeps the last data, marked stale. */
const ENDS_SESSION: readonly AppError['kind'][] = ['unauthenticated', 'forbidden', 'pin_change_required'];

export interface AgentDetailState {
  readonly data: AgentDetail | null;
  readonly error: AppError | null;
  readonly loaded: boolean;
  /** The gateway answered 404: no agent has this code. */
  readonly notFound: boolean;
  /** `data` is older than the last attempt (offline / gateway unreachable). */
  readonly stale: boolean;
  refresh(): Promise<void>;
}

/** Loads one agent on mount and again on demand (no polling: the screen is for reading). A failed refresh keeps the last data, stale. */
export function useAgentDetail(code: string): AgentDetailState {
  const { container } = useSession();
  const [state, setState] = useState<Omit<AgentDetailState, 'refresh'>>({ data: null, error: null, loaded: false, notFound: false, stale: false });
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    const r = await container.getAgentDetail.execute(code);
    if (!alive.current) return;
    setState((s) => {
      if (r.ok) return { data: r.value, error: null, loaded: true, notFound: false, stale: false };
      if (r.error.kind === 'unexpected' && r.error.status === 404) return { data: null, error: r.error, loaded: true, notFound: true, stale: false };
      if (ENDS_SESSION.includes(r.error.kind)) return { data: null, error: r.error, loaded: true, notFound: false, stale: false };
      return { data: s.data, error: r.error, loaded: true, notFound: false, stale: s.data !== null };
    });
  }, [container, code]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  return { ...state, refresh };
}
