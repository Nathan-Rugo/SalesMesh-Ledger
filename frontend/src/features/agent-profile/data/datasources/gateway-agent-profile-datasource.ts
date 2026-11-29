import type { HttpClient } from '@/core/data/http-client';
import type { AppError } from '@/core/domain/app-error';
import { err, ok, type Result } from '@/core/domain/result';
import type { AgentSelf } from '../../domain/entities/agent-profile';
import { toAgentSelf } from '../models/agent-profile-dto';

const ME = '/api/v1/agents/me';

/** Raw calls to /api/v1/agents/me (Bearer, through the container's HttpClient). */
export class GatewayAgentProfileDataSource {
  constructor(private readonly http: HttpClient) {}

  async me(): Promise<Result<AgentSelf, AppError>> {
    const r = await this.http.request(ME);
    if (!r.ok) return r;
    const value = toAgentSelf(r.value.data);
    return value === null ? err({ kind: 'unexpected', status: r.value.status }) : ok(value);
  }

  async statementCsv(): Promise<Result<string, AppError>> {
    const r = await this.http.request<unknown>(`${ME}?format=csv`, { text: true, headers: { Accept: 'text/csv' } });
    if (!r.ok) return r;
    return typeof r.value.data === 'string' ? ok(r.value.data) : err({ kind: 'unexpected', status: r.value.status });
  }
}
