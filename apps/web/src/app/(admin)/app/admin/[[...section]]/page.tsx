import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';

import { AdminConsole } from '@/components/admin/console';
import { clientMessages } from '@/i18n/client-messages';
import { I18nProvider } from '@/i18n/provider';
import { findAdminSection } from '@/lib/admin';
import { requireAdmin } from '@/lib/require-admin';

/** One page for every section, so that none can be added without the check. */
export default async function AdminPage({ params }: { params: Promise<{ section?: string[] }> }) {
  await requireAdmin();
  const section = findAdminSection((await params).section);
  if (!section) notFound();
  return (
    <I18nProvider locale={await getLocale()} messages={clientMessages.admin}>
      <AdminConsole section={section} />
    </I18nProvider>
  );
}
