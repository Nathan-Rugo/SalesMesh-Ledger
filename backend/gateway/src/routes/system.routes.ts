/**
 * @file system.routes.ts
 * @description /api/v1/system (demo console, docs/api/demo-console-contracts.md §1). Any signed-in user
 * (SALES_AGENT or MERCHANT_ADMIN); read-only, never cached.
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from '../auth/middleware';
import { errorMessage } from '../domain/unknown';
import { SystemController } from '../controllers/system.controller';

export function createSystemRouter(controller: SystemController = new SystemController()): Router {
  const router = Router();
  const noStore = (_req: Request, res: Response, next: NextFunction) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const signedIn = requireAuth(['SALES_AGENT', 'MERCHANT_ADMIN']);

  router.get('/info', noStore, signedIn, (req, res, next) => {
    controller.info(req, res).catch(next);
  });

  // A database failure -> 503, with only the message logged.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[System] request failed:', errorMessage(err));
    if (!res.headersSent) res.status(503).json({ error: 'temporarily_unavailable' });
  });

  return router;
}
