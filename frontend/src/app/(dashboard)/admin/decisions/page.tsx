import type { Metadata } from 'next';
import { DecisionsView } from '@/features/admin-console/presentation/components/decisions-view';
import { PageHeader } from '@/shared/presentation/ui/page-header';

export const metadata: Metadata = { title: 'Decision log' };

export default function AdminDecisionsPage() {
  return (
    <>
      <PageHeader title="Decision log" purpose="Every payment the risk model has scored, newest first, with the layer that decided and the reason." />
      <DecisionsView />
    </>
  );
}
