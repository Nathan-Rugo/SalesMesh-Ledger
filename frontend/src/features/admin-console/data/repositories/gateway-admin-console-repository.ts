import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { DecisionFilter, DecisionPage, DecisionQuery, Overview } from '../../domain/entities/admin-console';
import type { AdminConsoleRepository } from '../../domain/repositories/admin-console-repository';
import type { GatewayAdminConsoleDataSource } from '../datasources/gateway-admin-console-datasource';

/** Nothing is cached: the console lives only in the caller's memory, never in storage. */
export class GatewayAdminConsoleRepository implements AdminConsoleRepository {
  constructor(private readonly ds: GatewayAdminConsoleDataSource) {}

  overview(): Promise<Result<Overview, AppError>> {
    return this.ds.overview();
  }

  decisions(query: DecisionQuery): Promise<Result<DecisionPage, AppError>> {
    return this.ds.decisions(query);
  }

  exportDecisions(filter: DecisionFilter): Promise<Result<string, AppError>> {
    return this.ds.exportDecisions(filter);
  }
}
