import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { AgentDetail } from '../entities/agent-detail';
import type { DirectoryAgent } from '../entities/agent';

export interface AgentsRepository {
  /** GET /api/v1/admin/agents. Nothing is cached. */
  list(): Promise<Result<DirectoryAgent[], AppError>>;
  /** GET /api/v1/admin/agents/:code. An unknown code comes back as `{ kind: 'unexpected', status: 404 }`. */
  detail(code: string): Promise<Result<AgentDetail, AppError>>;
}
