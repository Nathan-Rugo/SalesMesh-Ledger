'use client';

import { environmentLine } from '../../domain/entities/system-info';
import { useSystemInfo } from '../state/use-system-info';

/**
 * One slim line for the app shell, e.g. "Daraja sandbox | Fabric testnet | Model v1.1.0". It renders nothing
 * while loading and on any error: a status line must never block or break the page it sits on.
 */
export function EnvironmentBanner() {
  const { data, error } = useSystemInfo();
  if (!data || error) return null;
  return (
    <p aria-label="Environment" className="border-b border-line bg-inset px-4 py-1 text-center text-[12px] font-medium text-ink-muted">
      {environmentLine(data)}
    </p>
  );
}
