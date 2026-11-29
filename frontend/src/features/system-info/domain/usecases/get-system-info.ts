import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { UseCase } from '@/core/domain/use-case';
import type { SystemInfo } from '../entities/system-info';
import type { SystemInfoRepository } from '../repositories/system-info-repository';

export class GetSystemInfoUseCase implements UseCase<void, SystemInfo> {
  constructor(private readonly repo: SystemInfoRepository) {}

  execute(): Promise<Result<SystemInfo, AppError>> {
    return this.repo.info();
  }
}
