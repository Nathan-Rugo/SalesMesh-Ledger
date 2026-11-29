/**
 * @file system.repository.ts
 * @description Read-only ledger counters for GET /api/v1/system/info (demo console, docs/api/demo-console-contracts.md §1).
 * Outbox statuses (init_db.sql): PENDING (not yet delivered), DEAD (parked, needs `npm run ledger:requeue`),
 * DELIVERED, SUPERSEDED. Three small reads, no writes.
 */

import type { Db } from './db.types';

export interface LedgerSnapshot {
  pending: number;
  failed: number;
  oldestPendingAt: Date | null;
  committedEscrows: number;
  /** The escrow with the highest committed block; `at` is when its COMMIT outbox row was delivered (null if that row is gone). */
  lastCommitted: { blockNumber: number; txId: string; at: Date | null } | null;
}

export async function ledgerSnapshot(db: Db): Promise<LedgerSnapshot> {
  const [outbox, committed, last] = await Promise.all([
    db.query(
      `SELECT count(*) FILTER (WHERE status = 'PENDING')::int AS pending, count(*) FILTER (WHERE status = 'DEAD')::int AS failed,
              min(created_at) FILTER (WHERE status = 'PENDING') AS oldest_pending_at
         FROM ledger_outbox WHERE status IN ('PENDING', 'DEAD')`
    ),
    db.query(`SELECT count(*)::int AS n FROM escrow_accounts WHERE ledger_tx_id IS NOT NULL`),
    db.query(
      `SELECT e.ledger_block_number, e.ledger_tx_id,
              (SELECT o.delivered_at FROM ledger_outbox o
                WHERE o.escrow_id = e.escrow_id AND o.op = 'COMMIT' AND o.tx_id = e.ledger_tx_id
                ORDER BY o.outbox_id DESC LIMIT 1) AS committed_at
         FROM escrow_accounts e
        WHERE e.ledger_block_number IS NOT NULL AND e.ledger_tx_id IS NOT NULL
        ORDER BY e.ledger_block_number DESC, e.escrow_id
        LIMIT 1`
    ),
  ]);
  const o = outbox.rows[0];
  const l = last.rows[0];
  return {
    pending: o?.pending ?? 0,
    failed: o?.failed ?? 0,
    oldestPendingAt: o?.oldest_pending_at ?? null,
    committedEscrows: committed.rows[0]?.n ?? 0,
    // BIGINT arrives as a string; block heights stay far below 2^53.
    lastCommitted: l ? { blockNumber: Number(l.ledger_block_number), txId: l.ledger_tx_id, at: l.committed_at ?? null } : null,
  };
}
