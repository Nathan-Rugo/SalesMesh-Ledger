# Demo console: read-only API contracts

Five new read-only endpoints and one additive extension of `GET /api/v1/admin/agents`. They exist so the merchant admin and the sales agent screens can show what the system already knows. **Nothing here writes data, adds a table or changes a migration.**

## Conventions (all endpoints)

- JSON keys are `snake_case`. Money is `amount` in KES as a decimal number (the same as `GET /admin/frozen-payouts`), never cents. Timestamps are ISO-8601 UTC strings (`2026-11-30T06:45:00.000Z`); the PWA formats them as Nairobi time.
- Phones are always masked with `maskMsisdn` (`domain/payout_destination`). Never return a raw phone, a phone hash, a PIN, a token or a key.
- Every response sets `Cache-Control: no-store`. Auth uses `requireAuth([...])` exactly as `admin.routes.ts` does. Errors: 401 and 403 from the middleware; unknown agent code 404 `{ "error": "not_found" }`; a database failure 503 `{ "error": "temporarily_unavailable" }` with nothing logged except the error message.
- Queries are plain parameterised SQL through the existing `pool`, in a repository file under `src/repositories/`. All reads. Never string-concatenate user input into SQL.
- Escrow statuses in the database (`escrow_accounts.escrow_status`) are `HELD`, `CLAIMED`, `QUARANTINED`, `RELEASED`, `REMITTED`. `verification_events.decision` is `CLEAR`, `QUARANTINE` or `REVIEW`.
- The "window" is the last 7 days. A "day" is a calendar day in `Africa/Nairobi`.

## 1. `GET /api/v1/system/info` (any signed-in user)

```json
{
  "environment": { "daraja": "sandbox", "stk_enabled": true, "payouts_enabled": true, "fabric_enabled": true, "region": "eu-north-1" },
  "build": { "gateway_version": "1.0.0", "node": "v24.9.0" },
  "model": {
    "version": "v1.1.0", "sha256": "a845…", "loaded": true,
    "thresholds": { "quarantine_isolation_threshold": 0.72, "quarantine_xgb_threshold": 0.85, "filter_isolation_threshold": 0.45, "review_xgb_threshold": 0.5 },
    "feature_columns": ["velocity_v_i", "…"],
    "library_versions": { "scikit-learn": "1.6.1", "xgboost": "2.1.3" },
    "trained_at": "2026-11-11T12:15:00Z", "dataset_rows": 86528, "shap_units": "xgboost_log_odds_margin_uncalibrated"
  },
  "ledger": {
    "enabled": true, "status": "ok", "channel": "commissionchannel",
    "outbox": { "pending": 0, "failed": 0, "oldest_pending_at": null },
    "last_committed": { "block_number": 42, "tx_id": "ab12…", "at": "2026-11-29T20:00:00.000Z" },
    "committed_escrows": 9
  },
  "generated_at": "2026-11-30T03:00:00.000Z"
}
```

- `model` is `null` when the ML engine does not answer within 2 seconds (call its `GET /model/info`; cache the answer for 60 seconds in memory). Map from the engine's `ModelInfoResponse` (`thresholds`, `review_xgb_threshold`, `feature_columns`, `library_versions`, `training_metadata`, `model_version`, `model_sha256`). Read `trained_at` and `dataset_rows` from `training_metadata` if present, else `null`.
- `ledger.status`: `disabled` when Fabric is off; `degraded` when `outbox.failed > 0` or the oldest pending row is older than 10 minutes; else `ok`. `last_committed` comes from the highest `ledger_block_number` in `escrow_accounts` (and its `ledger_tx_id`), `null` if none. `committed_escrows` counts escrows with a `ledger_tx_id`. `outbox` counts `ledger_outbox` rows by status (find the status values in `ledger.worker.ts` and `ledger_outbox` code; pending means not yet delivered).
- `environment.daraja` is `production` only when the Daraja base URL is the production host; otherwise `sandbox`. Use the existing config readers (`stkEnabled`, `payoutsEnabled`, `FABRIC_ENABLED`); do not invent new environment variables except an optional `AWS_REGION`.

## 2. `GET /api/v1/admin/overview` (MERCHANT_ADMIN)

```json
{
  "generated_at": "…", "window_days": 7,
  "agents": { "total": 4, "activated": 3, "disabled": 0 },
  "transactions": { "today": { "count": 3, "amount": 12.0 }, "window": { "count": 20, "amount": 200.0 } },
  "decisions": {
    "window": { "clear": 14, "quarantine": 5, "review": 1, "fail_safe": 0 },
    "by_day": [ { "date": "2026-11-24", "clear": 2, "quarantine": 1, "review": 0 } ]
  },
  "escrow": {
    "held": { "count": 3, "amount": 3.0 },
    "quarantined": { "count": 6, "amount": 6.0 },
    "released_window": { "count": 2, "amount": 2.0 },
    "claimed_window": { "count": 1, "amount": 1.0 }
  },
  "risk": { "avg_xgb_prob_window": 0.41 },
  "payouts": { "paid_window": { "count": 0, "amount": 0 }, "unresolved": 0 }
}
```

`by_day` has exactly 7 entries, oldest first, zero-filled. `decisions` counts the latest `INITIAL`-kind verification event per transaction in the window (look at `verification_events.kind`); `fail_safe` counts `is_fail_safe`. `amount` is the sum of `transactions.amount` or `escrow_accounts.gross_commission` as named. `avg_xgb_prob_window` is `null` when there is no scored event.

## 3. `GET /api/v1/admin/decisions` (MERCHANT_ADMIN)

Query: `limit` (default 50, max 200; 1000 when `format=csv`), `before` (ISO timestamp, keyset pagination on `evaluated_at`), `decision` (`CLEAR|QUARANTINE|REVIEW`), `agent` (agent code), `format` (`json` default, or `csv`).

```json
{ "decisions": [ {
    "verification_id": "uuid", "evaluated_at": "…", "receipt": "SGH12ABC34",
    "agent_code": "AG101", "agent_name": "Wanjiku Mwangi", "amount": 1.0,
    "decision": "QUARANTINE", "triggered_layer": 2, "layer2_adjudicated": true,
    "iso_score": 0.62, "xgb_prob": 1.0, "model_version": "v1.1.0",
    "is_fail_safe": false, "fail_safe_cause": null, "reason": "Layer 2 calibrated …",
    "escrow_status": "QUARANTINED", "quarantine_reason": "model_decision", "hold_hours": null
  } ],
  "next_before": "2026-11-29T20:00:00.000Z" }
```

`next_before` is `null` on the last page. CSV: header row, same columns in the same order, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="decisions-YYYY-MM-DD.csv"`. **CSV injection guard:** prefix any cell starting with `=`, `+`, `-` or `@` with a single quote, and quote cells containing a comma, quote or newline (RFC 4180). Unit-test both.

## 4. Admin agents: extend the list, add the detail (MERCHANT_ADMIN)

### 4a. `GET /api/v1/admin/agents` (existing; additive only)

Keep every existing field. Add, per agent: `"trust_rating": 0.5` (or `null`), `"scored_txn_count": 3`, `"outlet": { "code": "OUT-NBI-01", "region": "Nairobi" }` (or `null`), `"last_activity_at": "…"` (latest transaction, or `null`), `"escrow": { "held": 1, "quarantined": 2 }`, `"lifetime_commission": 12.5`. Existing tests and the existing frontend must keep passing unchanged.

### 4b. `GET /api/v1/admin/agents/:code`

```json
{
  "agent": { "agent_code": "AG101", "full_name": "…", "msisdn": "2547******78", "activated": true, "disabled": false, "member_since": "…",
             "outlet": { "code": "OUT-NBI-01", "region": "Nairobi", "monthly_baseline": 150000 } },
  "trust": { "rating": 0.5, "scored_txn_count": 3,
             "history": [ { "at": "…", "cause": "OPERATOR_ADJUST", "old": 0.5, "new": 0.1, "delta": -0.4, "detail": "demo: low-trust scenario" } ] },
  "escrow": { "held": { "count": 1, "amount": 1.0 }, "quarantined": { "count": 1, "amount": 2.0 }, "released": { "count": 0, "amount": 0 }, "claimed": { "count": 0, "amount": 0 }, "remitted": { "count": 0, "amount": 0 } },
  "payouts": { "paid_total": 0, "last_paid_at": null, "unresolved": 0 },
  "recent_decisions": [ "…up to 15 rows, same shape as the decisions endpoint…" ]
}
```

`trust.history` is the 25 most recent `agent_trust_events`, newest first. The agent code is matched upper-cased. An unknown code is 404.

## 5. `GET /api/v1/agents/me` (SALES_AGENT, own data only)

The agent comes from the token (`findAgentForUser`), never from the request. Query: `format=csv` returns the statement as CSV (same guard as above).

```json
{
  "profile": { "agent_code": "AG101", "full_name": "Wanjiku Mwangi", "outlet": { "code": "OUT-NBI-01", "region": "Nairobi" }, "member_since": "…" },
  "trust": { "rating": 0.5, "scored_txn_count": 3,
             "history": [ { "at": "…", "cause": "HOLD_MATURED_CLEAN", "delta": 0.025, "new": 0.525 } ] },
  "summary": { "earned_total": 12.5, "held": 3.0, "quarantined": 2.0, "released": 5.0, "paid_total": 0 },
  "statement": [ { "at": "…", "receipt": "SGH12ABC34", "amount": 1.0, "status": "HELD", "release_due_at": "…", "quarantine_reason": null, "decision": "CLEAR" } ]
}
```

`trust.history`: the 10 most recent, newest first, without the `detail` text (it can be operator notes). `statement`: the 50 most recent transactions that have an escrow, newest first. An agent never sees another agent's rows.

## Frontend rules (every slice)

- Follow the existing clean-architecture layout: `domain/entities`, `domain/repositories`, `domain/usecases`, `data/datasources`, `data/models` (DTO to entity mapper), `data/repositories`, `presentation/components`, `presentation/state`. Read `features/admin-oversight` and `features/admin-agents` first and copy their patterns, including how DTOs reject malformed bodies.
- Tailwind classes and shared parts come from `shared/presentation/ui` (`Receipt`, `ReceiptRow`, `Money`, `StatusPill`, `Button`, `PageHeader`) and the "Cleared M" receipt look. No new visual style. Plain, corporate, legible.
- Every timestamp goes through `formatNairobi` in `shared/domain/format-time.ts`.
- Pages live under `app/(dashboard)/...` and are thin, like the existing ones. **Do not add items to `adminNav` or `agentNav`** (the mobile tab bar allows five). Link to new pages from existing screens instead.
- Every new view needs loading, error with retry, empty and stale states like the existing views, and tests using `fakeFetch` and `renderApp`. Put your own test fixtures in `src/test/fixtures/<slice>.ts`; do not edit `src/test/fake-gateway.ts`.
- Shared wiring files have anchor comments named `DEMO-CONSOLE-*`. Edit those files **only** by replacing the anchor line with your new lines plus the same anchor line, with the Edit tool. Never rewrite the file.
