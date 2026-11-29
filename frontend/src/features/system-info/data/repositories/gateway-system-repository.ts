import type { AppError } from '@/core/domain/app-error';
import type { Result } from '@/core/domain/result';
import type { SystemInfo } from '../../domain/entities/system-info';
import type { SystemInfoRepository } from '../../domain/repositories/system-info-repository';
import type { GatewaySystemDataSource } from '../datasources/gateway-system-datasource';

/** Nothing is cached: the banner and the System page share one in-flight GET, never a stored copy. */
export class GatewaySystemRepository implements SystemInfoRepository {
  private inflight: Promise<Result<SystemInfo, AppError>> | null = null;

  constructor(private readonly ds: GatewaySystemDataSource) {}

  info(): Promise<Result<SystemInfo, AppError>> {
    if (this.inflight) return this.inflight;
    const p = this.ds.info().finally(() => {
      if (this.inflight === p) this.inflight = null;
    });
    this.inflight = p;
    return p;
  }
}
