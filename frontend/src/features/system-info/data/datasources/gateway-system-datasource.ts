import type { HttpClient } from '@/core/data/http-client';
import type { AppError } from '@/core/domain/app-error';
import { err, ok, type Result } from '@/core/domain/result';
import type { SystemInfo } from '../../domain/entities/system-info';
import { toSystemInfo } from '../models/system-info-dto';

/** Raw call to GET /api/v1/system/info (Bearer; any signed-in user). */
export class GatewaySystemDataSource {
  constructor(private readonly http: HttpClient) {}

  async info(): Promise<Result<SystemInfo, AppError>> {
    const r = await this.http.request('/api/v1/system/info');
    if (!r.ok) return r;
    const info = toSystemInfo(r.value.data);
    return info ? ok(info) : err({ kind: 'unexpected', status: r.value.status });
  }
}
