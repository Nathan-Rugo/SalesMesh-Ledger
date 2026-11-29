/** The payout destination an agent is paid to; the number is masked by the gateway. */
export interface AgentPayout {
  readonly status: string;
  readonly msisdn: string;
}

/** One sales agent on the merchant account (admin directory, read-only). */
export interface DirectoryAgent {
  readonly agentCode: string | null;
  readonly name: string;
  /** Masked by the gateway; the raw number never reaches the client. */
  readonly msisdn: string;
  /** The agent has replaced the one-time PIN with their own. */
  readonly activated: boolean;
  readonly disabled: boolean;
  readonly payout: AgentPayout | null;
  // Demo console (4a). Optional: a gateway that does not send them leaves them undefined; read them with `?? null`.
  /** Outcome-based rating, 0 to 1. */
  readonly trustRating?: number | null;
  readonly scoredTxnCount?: number;
  readonly outlet?: { readonly code: string; readonly region: string } | null;
  /** ISO time of the agent's latest transaction. */
  readonly lastActivityAt?: string | null;
  readonly escrow?: { readonly held: number; readonly quarantined: number };
  /** Gross commission over every escrow of the agent, in integer cents. */
  readonly lifetimeCommissionCents?: number;
}

// ---- Directory search, order and totals (pure) ----

export type AgentStatus = 'active' | 'pending' | 'disabled';
export type AgentSort = 'name' | 'code' | 'frozen' | 'status';
export type AgentStatusFilter = 'all' | AgentStatus | 'no-payout';

export const AGENT_SORTS: readonly { readonly key: AgentSort; readonly label: string }[] = [
  { key: 'name', label: 'Name A to Z' },
  { key: 'code', label: 'Agent code' },
  { key: 'frozen', label: 'Most frozen value' },
  { key: 'status', label: 'Status' },
];

/** Disabled outranks everything; an agent who has not replaced the one-time PIN is still pending. */
export const agentStatus = (a: DirectoryAgent): AgentStatus => (a.disabled ? 'disabled' : a.activated ? 'active' : 'pending');

/** Commission currently frozen for one agent. */
export interface FrozenTotals {
  readonly count: number;
  readonly cents: number;
}

export interface AgentQuery {
  /** Matched against the name, the code and the masked numbers, ignoring case. */
  readonly search: string;
  readonly status: AgentStatusFilter;
}

const hasPayoutLine = (a: DirectoryAgent) => a.payout?.status === 'ACTIVE';

export function filterAgents(agents: readonly DirectoryAgent[], q: AgentQuery): DirectoryAgent[] {
  const needle = q.search.trim().toLowerCase();
  return agents.filter((a) => {
    if (q.status === 'no-payout' ? hasPayoutLine(a) : q.status !== 'all' && agentStatus(a) !== q.status) return false;
    if (!needle) return true;
    return [a.name, a.agentCode ?? '', a.msisdn, a.payout?.msisdn ?? ''].some((v) => v.toLowerCase().includes(needle));
  });
}

const STATUS_RANK: Record<AgentStatus, number> = { active: 0, pending: 1, disabled: 2 };

/** A copy in the chosen order; every order ends on the name, then the code, so it never reshuffles. */
export function sortAgents(agents: readonly DirectoryAgent[], sort: AgentSort, frozenOf: (a: DirectoryAgent) => FrozenTotals | undefined): DirectoryAgent[] {
  const code = (a: DirectoryAgent) => a.agentCode ?? '\uffff';
  const order: Record<AgentSort, (a: DirectoryAgent, b: DirectoryAgent) => number> = {
    name: () => 0,
    code: (a, b) => code(a).localeCompare(code(b)),
    frozen: (a, b) => (frozenOf(b)?.cents ?? 0) - (frozenOf(a)?.cents ?? 0),
    status: (a, b) => STATUS_RANK[agentStatus(a)] - STATUS_RANK[agentStatus(b)],
  };
  return [...agents].sort((a, b) => order[sort](a, b) || a.name.localeCompare(b.name) || code(a).localeCompare(code(b)));
}

export interface DirectorySummary {
  readonly total: number;
  readonly active: number;
  readonly pending: number;
  readonly disabled: number;
  /** Agents without a verified (ACTIVE) payout line: they cannot claim yet. */
  readonly noPayoutLine: number;
}

export function directorySummary(agents: readonly DirectoryAgent[]): DirectorySummary {
  const count = (s: AgentStatus) => agents.filter((a) => agentStatus(a) === s).length;
  return { total: agents.length, active: count('active'), pending: count('pending'), disabled: count('disabled'), noPayoutLine: agents.filter((a) => !hasPayoutLine(a)).length };
}
