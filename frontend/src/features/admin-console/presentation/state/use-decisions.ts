'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '@/core/domain/app-error';
import { useSession } from '@/features/auth/presentation/state/session-provider';
import type { DecisionEntry, DecisionFilter } from '../../domain/entities/admin-console';

const ENDS_SESSION: readonly AppError['kind'][] = ['unauthenticated', 'forbidden', 'pin_change_required'];

export interface DecisionsState {
  readonly rows: readonly DecisionEntry[];
  readonly nextBefore: string | null;
  readonly loaded: boolean;
  /** The first page (or a refresh) failed; with rows on screen they are the last good ones, marked stale. */
  readonly error: AppError | null;
  readonly stale: boolean;
  readonly loadingMore: boolean;
  /** "Load more" failed: the rows so far stay, and the button retries the same page. */
  readonly moreError: AppError | null;
  loadMore(): Promise<void>;
  refresh(): Promise<void>;
}

const START = {
  rows: [] as readonly DecisionEntry[],
  nextBefore: null as string | null,
  loaded: false,
  error: null as AppError | null,
  stale: false,
  loadingMore: false,
  moreError: null as AppError | null,
};

/**
 * The decision log for one filter, newest first, a page at a time. A different filter is a different
 * mount (the caller keys this hook's component on it), so rows of one filter never show under another.
 */
export function useDecisions(filter: DecisionFilter): DecisionsState {
  const { container } = useSession();
  const [state, setState] = useState(START);
  const alive = useRef(true);
  const busy = useRef(false);
  const { decision, agent } = filter;

  const refresh = useCallback(async () => {
    const r = await container.listDecisions.execute({ decision, agent, before: null });
    if (!alive.current) return;
    setState((s) => {
      if (r.ok) return { ...START, rows: r.value.decisions, nextBefore: r.value.nextBefore, loaded: true };
      if (ENDS_SESSION.includes(r.error.kind)) return { ...START, loaded: true, error: r.error };
      return { ...s, loaded: true, error: r.error, stale: s.rows.length > 0 };
    });
  }, [container, decision, agent]);

  const loadMore = useCallback(async () => {
    const before = state.nextBefore;
    if (before === null || busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, loadingMore: true, moreError: null }));
    const r = await container.listDecisions.execute({ decision, agent, before });
    busy.current = false;
    if (!alive.current) return;
    setState((s) => {
      if (!r.ok) return { ...s, loadingMore: false, moreError: r.error };
      const seen = new Set(s.rows.map((x) => x.id));
      return { ...s, rows: [...s.rows, ...r.value.decisions.filter((x) => !seen.has(x.id))], nextBefore: r.value.nextBefore, loadingMore: false };
    });
  }, [container, decision, agent, state.nextBefore]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  return { ...state, loadMore, refresh };
}
