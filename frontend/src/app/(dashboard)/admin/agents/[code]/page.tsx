import type { Metadata } from 'next';
import { AgentDetailView } from '@/features/admin-agents/presentation/components/agent-detail-view';
import { PageHeader } from '@/shared/presentation/ui/page-header';

export const metadata: Metadata = { title: 'Agent' };

// Next 16: `params` is a Promise. The agent code is also validated by the gateway (an unknown or malformed code is a 404 screen).
export default async function AdminAgentDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <>
      <PageHeader title="Agent" purpose="One sales agent: profile, trust, commission, payouts and the latest risk decisions." />
      <AgentDetailView code={code} />
    </>
  );
}
