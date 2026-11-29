import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { UseCase } from '@/core/domain/use-case';
import type { AgentSelf } from '../entities/agent-profile';
import type { AgentProfileRepository } from '../repositories/agent-profile-repository';

export class GetAgentProfileUseCase implements UseCase<void, AgentSelf> {
  constructor(private readonly repo: AgentProfileRepository) {}

  execute(): Promise<Result<AgentSelf, AppError>> {
    return this.repo.me();
  }
}

export class ExportStatementUseCase implements UseCase<void, string> {
  constructor(private readonly repo: AgentProfileRepository) {}

  execute(): Promise<Result<string, AppError>> {
    return this.repo.statementCsv();
  }
}
