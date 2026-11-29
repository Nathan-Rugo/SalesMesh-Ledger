/**
 * @file admin_console.routes.ts
 * @description /api/v1/admin/overview and /decisions (demo console, read-only). MERCHANT_ADMIN only, mounted
 * beside createAdminRouter at the same prefix; a path that is not one of these falls through to it.
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from '../auth/middleware';
import { errorMessage } from '../domain/unknown';
import { AdminConsoleController } from '../controllers/admin_console.controller';

export function createAdminConsoleRouter(controller: AdminConsoleController = new AdminConsoleController()): Router {
  const router = Router();
  const noStore = (_req: Request, res: Response, next: NextFunction) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const admin = requireAuth(['MERCHANT_ADMIN']);
  const wrap = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

  router.get('/overview', noStore, admin, wrap((req, res) => controller.overview(req, res)));
  router.get('/decisions', noStore, admin, wrap((req, res) => controller.decisions(req, res)));

  // A database failure: 503, only the message logged (no query text, no values).
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AdminConsole] request failed:', errorMessage(err));
    if (!res.headersSent) res.status(503).json({ error: 'temporarily_unavailable' });
  });

  return router;
}
