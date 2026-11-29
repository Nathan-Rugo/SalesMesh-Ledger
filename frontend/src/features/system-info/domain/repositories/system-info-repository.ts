import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { SystemInfo } from '../entities/system-info';

export interface SystemInfoRepository {
  /** Single-flight: concurrent callers share one GET /api/v1/system/info. */
  info(): Promise<Result<SystemInfo, AppError>>;
}
