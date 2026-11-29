import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { AgentSelf } from '../entities/agent-profile';

export interface AgentProfileRepository {
  /** GET /api/v1/agents/me. Single-flight: concurrent callers share one request. */
  me(): Promise<Result<AgentSelf, AppError>>;
  /** GET /api/v1/agents/me?format=csv: the statement as CSV text. */
  statementCsv(): Promise<Result<string, AppError>>;
}
