import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { UseCase } from '@/core/domain/use-case';
import type { AgentDetail } from '../entities/agent-detail';
import type { AgentsRepository } from '../repositories/agents-repository';

/** One agent's profile, trust history, commission, payouts and recent decisions, by agent code. */
export class GetAgentDetailUseCase implements UseCase<string, AgentDetail> {
  constructor(private readonly repo: AgentsRepository) {}

  execute(code: string): Promise<Result<AgentDetail, AppError>> {
    return this.repo.detail(code);
  }
}
