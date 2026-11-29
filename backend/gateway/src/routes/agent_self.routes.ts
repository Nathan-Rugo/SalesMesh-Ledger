/**
 * @file agent_self.routes.ts
 * @description /api/v1/agents (demo console contract 5). SALES_AGENT only, read-only, works whether or not
 * PAYOUTS_ENABLED is set. The agent is taken from the token, never from the request.
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from '../auth/middleware';
import { errorMessage } from '../domain/unknown';
import { AgentSelfController } from '../controllers/agent_self.controller';

export function createAgentSelfRouter(controller: AgentSelfController = new AgentSelfController()): Router {
  const router = Router();
  const noStore = (_req: Request, res: Response, next: NextFunction) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const agent = requireAuth(['SALES_AGENT']);

  router.get('/me', noStore, agent, (req: Request, res: Response, next: NextFunction) => {
    controller.me(req, res).catch(next);
  });

  // A database failure -> 503; only the message is logged.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AgentSelf] request failed:', errorMessage(err));
    if (!res.headersSent) res.status(503).json({ error: 'temporarily_unavailable' });
  });

  return router;
}
