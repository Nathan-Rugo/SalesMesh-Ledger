/**
 * @file agent_self.controller.ts
 * @description GET /api/v1/agents/me (demo console contract 5), SALES_AGENT, own data only. The agent is resolved
 * from the token (findAgentForUser); nothing in the query string or body selects whose rows are read.
 *
 *   GET /me               -> 200 {profile, trust: {rating, scored_txn_count, history[10]}, summary, statement[50]}
 *   GET /me?format=csv    -> 200 text/csv: the same 50-row statement, formula-safe cells
 * 404 not_found when the user has no agent row; 403 account_disabled for a disabled user.
 */

import type { Request, Response } from 'express';
import pool from '../config/db';
import { agentProfile, agentStatement, agentTrustHistory, type StatementRow } from '../repositories/agent_self.repository';
import { findAgentForUser } from '../repositories/agent.repository';
import type { Db } from '../repositories/db.types';
import { toCsv } from '../utils/csv';

const STATEMENT_JSON_ROWS = 50;
const TRUST_HISTORY_ROWS = 10;

const iso = (d: Date) => new Date(d).toISOString();

const statementView = (r: StatementRow) => ({
  at: iso(r.at),
  receipt: r.receipt,
  amount: r.amount,
  status: r.status,
  release_due_at: iso(r.releaseDueAt),
  quarantine_reason: r.quarantineReason,
  decision: r.decision,
});

export class AgentSelfController {
  constructor(private readonly db: Db = pool) {}

  async me(req: Request, res: Response): Promise<void> {
    const agent = await findAgentForUser(this.db, req.auth!.userId);
    if (!agent) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (agent.userDisabled) {
      res.status(403).json({ error: 'account_disabled' });
      return;
    }

    if (req.query.format === 'csv') {
      const rows = (await agentStatement(this.db, agent.agentId, STATEMENT_JSON_ROWS)).map(statementView);
      const header = ['at', 'receipt', 'amount', 'status', 'release_due_at', 'quarantine_reason', 'decision'] as const;
      res.status(200);
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="statement-${new Date().toISOString().slice(0, 10)}.csv"`,
      });
      res.send(toCsv(header, rows.map((r) => header.map((k) => r[k]))));
      return;
    }

    const [profile, history, statement] = await Promise.all([
      agentProfile(this.db, agent.agentId),
      agentTrustHistory(this.db, agent.agentId, TRUST_HISTORY_ROWS),
      agentStatement(this.db, agent.agentId, STATEMENT_JSON_ROWS),
    ]);
    if (!profile) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.status(200).json({
      profile: {
        agent_code: profile.agentCode,
        full_name: profile.fullName,
        outlet: { code: profile.outlet.code, region: profile.outlet.region },
        member_since: iso(profile.memberSince),
      },
      trust: {
        rating: profile.trust.rating,
        scored_txn_count: profile.trust.scoredTxnCount,
        history: history.map((h) => ({ at: iso(h.at), cause: h.cause, delta: h.delta, new: h.newRating })),
      },
      summary: {
        earned_total: profile.summary.earnedTotal,
        held: profile.summary.held,
        quarantined: profile.summary.quarantined,
        released: profile.summary.released,
        paid_total: profile.summary.paidTotal,
      },
      statement: statement.map(statementView),
    });
  }
}
