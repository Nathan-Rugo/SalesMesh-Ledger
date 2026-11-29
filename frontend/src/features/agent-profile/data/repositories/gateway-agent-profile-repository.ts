import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { AgentSelf } from '../../domain/entities/agent-profile';
import type { AgentProfileRepository } from '../../domain/repositories/agent-profile-repository';
import type { GatewayAgentProfileDataSource } from '../datasources/gateway-agent-profile-datasource';

/** Nothing is cached: the profile lives only in the caller's memory, never in storage. */
export class GatewayAgentProfileRepository implements AgentProfileRepository {
  private inflight: Promise<Result<AgentSelf, AppError>> | null = null;

  constructor(private readonly ds: GatewayAgentProfileDataSource) {}

  me(): Promise<Result<AgentSelf, AppError>> {
    this.inflight ??= this.ds.me().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  statementCsv(): Promise<Result<string, AppError>> {
    return this.ds.statementCsv();
  }
}
