import type { AppError } from '@/core/domain/app-error';
import { err, type Result } from '@/core/domain/result';
import type { UseCase } from '@/core/domain/use-case';
import { isAgentCode, type DecisionFilter, type DecisionPage, type DecisionQuery, type Overview } from '../entities/admin-console';
import type { AdminConsoleRepository } from '../repositories/admin-console-repository';

export class GetOverviewUseCase implements UseCase<void, Overview> {
  constructor(private readonly repo: AdminConsoleRepository) {}

  execute(): Promise<Result<Overview, AppError>> {
    return this.repo.overview();
  }
}

/** Refuses a malformed agent code locally: the gateway would answer 400 for it anyway. */
const badAgent = (f: DecisionFilter): boolean => f.agent !== null && !isAgentCode(f.agent);

export class ListDecisionsUseCase implements UseCase<DecisionQuery, DecisionPage> {
  constructor(private readonly repo: AdminConsoleRepository) {}

  async execute(query: DecisionQuery): Promise<Result<DecisionPage, AppError>> {
    if (badAgent(query)) return err({ kind: 'invalid_request' });
    return this.repo.decisions(query);
  }
}

export class ExportDecisionsUseCase implements UseCase<DecisionFilter, string> {
  constructor(private readonly repo: AdminConsoleRepository) {}

  async execute(filter: DecisionFilter): Promise<Result<string, AppError>> {
    if (badAgent(filter)) return err({ kind: 'invalid_request' });
    return this.repo.exportDecisions(filter);
  }
}
