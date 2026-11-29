/**
 * @file system.controller.ts
 * @description GET /api/v1/system/info (demo console, docs/api/demo-console-contracts.md §1) — HTTP mapping only.
 * The model card never blocks the ledger counters: the model call cannot throw and times out at 2 s.
 *   -> 200 {environment, build, model | null, ledger, generated_at}; a database failure propagates (router: 503).
 */

import type { Request, Response } from 'express';
import pool from '../config/db';
import type { Db } from '../repositories/db.types';
import { ledgerSnapshot } from '../repositories/system.repository';
import { ModelInfoClient, modelInfoClient, systemInfo } from '../services/system_info.service';

export class SystemController {
  constructor(
    private readonly db: Db = pool,
    private readonly model: Pick<ModelInfoClient, 'get'> = modelInfoClient
  ) {}

  async info(_req: Request, res: Response): Promise<void> {
    const [snap, model] = await Promise.all([ledgerSnapshot(this.db), this.model.get()]);
    res.status(200).json(systemInfo(snap, model));
  }
}
