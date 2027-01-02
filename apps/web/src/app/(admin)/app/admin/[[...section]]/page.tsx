import { notFound } from 'next/navigation';

import { AdminConsole } from '@/components/admin/console';
import { findAdminSection } from '@/lib/admin';
import { requireAdmin } from '@/lib/require-admin';

/** One page for every section, so that none can be added without the check. */
export default async function AdminPage({ params }: { params: Promise<{ section?: string[] }> }) {
  await requireAdmin();
  const section = findAdminSection((await params).section);
  if (!section) notFound();
  return <AdminConsole section={section} />;
}
