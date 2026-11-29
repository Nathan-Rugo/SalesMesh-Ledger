import type { Metadata } from 'next';
import { StatementView } from '@/features/agent-profile/presentation/components/statement-view';
import { PageHeader } from '@/shared/presentation/ui/page-header';

export const metadata: Metadata = { title: 'Statement' };

export default function AgentStatementPage() {
  return (
    <>
      <PageHeader title="Statement" purpose="Your commission, payment by payment, with where each one stands." />
      <StatementView />
    </>
  );
}
