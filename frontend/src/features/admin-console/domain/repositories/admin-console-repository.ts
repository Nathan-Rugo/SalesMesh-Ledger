import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { DecisionFilter, DecisionPage, DecisionQuery, Overview } from '../entities/admin-console';

export interface AdminConsoleRepository {
  /** GET /api/v1/admin/overview. */
  overview(): Promise<Result<Overview, AppError>>;
  /** One page of GET /api/v1/admin/decisions, newest first. */
  decisions(query: DecisionQuery): Promise<Result<DecisionPage, AppError>>;
  /** The filtered log as CSV text (GET /api/v1/admin/decisions?format=csv). */
  exportDecisions(filter: DecisionFilter): Promise<Result<string, AppError>>;
}
