/**
 * @file admin_agents.routes.ts
 * @description GET /api/v1/admin/agents/:code (demo console, endpoint 4b). MERCHANT_ADMIN only, read-only,
 * mounted beside createAdminRouter at the same prefix (auth is per route, so no other route is intercepted).
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from '../auth/middleware';
import { errorMessage } from '../domain/unknown';
import { AdminAgentsController } from '../controllers/admin_agents.controller';

export function createAdminAgentsRouter(controller: AdminAgentsController = new AdminAgentsController()): Router {
  const router = Router();
  const noStore = (_req: Request, res: Response, next: NextFunction) => {
    res.set('Cache-Control', 'no-store');
    next();
  };

  router.get('/agents/:code', noStore, requireAuth(['MERCHANT_ADMIN']), (req, res, next) => {
    controller.detail(req, res).catch(next);
  });

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AdminAgents] request failed:', errorMessage(err));
    if (!res.headersSent) res.status(503).json({ error: 'temporarily_unavailable' });
  });

  return router;
}
