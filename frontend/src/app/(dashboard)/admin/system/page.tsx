import type { Metadata } from 'next';
import { SystemView } from '@/features/system-info/presentation/components/system-view';
import { PageHeader } from '@/shared/presentation/ui/page-header';

export const metadata: Metadata = { title: 'System' };

export default function AdminSystemPage() {
  return (
    <>
      <PageHeader title="System" purpose="The environment this demo runs in, the fraud model's card and the health of the ledger." />
      <SystemView />
    </>
  );
}
