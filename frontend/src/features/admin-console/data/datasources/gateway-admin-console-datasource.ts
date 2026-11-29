import type { HttpClient } from '@/core/data/http-client';
import type { AppError } from '@/core/domain/app-error';
import { err, ok, type Result } from '@/core/domain/result';
import type { DecisionFilter, DecisionPage, DecisionQuery, Overview } from '../../domain/entities/admin-console';
import { toDecisionPage, toOverview } from '../models/admin-console-dto';

const ADMIN = '/api/v1/admin';
/** 50 rows a page: the gateway's default, stated so a change there does not change the screen. */
export const PAGE_SIZE = 50;

function params(f: DecisionFilter, extra: Record<string, string>): string {
  const q = new URLSearchParams(extra);
  if (f.decision !== 'all') q.set('decision', f.decision);
  if (f.agent) q.set('agent', f.agent);
  return q.toString();
}

/** Raw calls to the read-only console endpoints (Bearer, MERCHANT_ADMIN, through the container's HttpClient). */
export class GatewayAdminConsoleDataSource {
  constructor(private readonly http: HttpClient) {}

  async overview(): Promise<Result<Overview, AppError>> {
    const r = await this.http.request(`${ADMIN}/overview`);
    if (!r.ok) return r;
    const o = toOverview(r.value.data);
    return o ? ok(o) : err({ kind: 'unexpected', status: r.value.status });
  }

  async decisions(q: DecisionQuery): Promise<Result<DecisionPage, AppError>> {
    const r = await this.http.request(`${ADMIN}/decisions?${params(q, { limit: String(PAGE_SIZE), ...(q.before ? { before: q.before } : {}) })}`);
    if (!r.ok) return r;
    const page = toDecisionPage(r.value.data);
    return page ? ok(page) : err({ kind: 'unexpected', status: r.value.status });
  }

  async exportDecisions(f: DecisionFilter): Promise<Result<string, AppError>> {
    const r = await this.http.request(`${ADMIN}/decisions?${params(f, { format: 'csv' })}`, { text: true, headers: { Accept: 'text/csv' } });
    if (!r.ok) return r;
    return typeof r.value.data === 'string' ? ok(r.value.data) : err({ kind: 'unexpected', status: r.value.status });
  }
}
