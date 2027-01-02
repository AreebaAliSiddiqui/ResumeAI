import { translate } from '@/i18n/translate';

export const ADMIN_SECTIONS = [
  {
    slug: 'overview',
    get label() {
      return translate('LibAdmin.overview');
    },
  },
  {
    slug: 'users',
    get label() {
      return translate('LibAdmin.users');
    },
  },
  {
    slug: 'providers',
    get label() {
      return translate('LibAdmin.aiProviders');
    },
  },
  {
    slug: 'queue',
    get label() {
      return translate('LibAdmin.jobQueue');
    },
  },
  {
    slug: 'abuse',
    get label() {
      return translate('LibAdmin.abuseFlags');
    },
  },
  {
    slug: 'features',
    get label() {
      return translate('LibAdmin.featureFlags');
    },
  },
  {
    slug: 'announcement',
    get label() {
      return translate('LibAdmin.announcement');
    },
  },
  {
    slug: 'feedback',
    get label() {
      return translate('LibAdmin.feedback');
    },
  },
  {
    slug: 'audit',
    get label() {
      return translate('LibAdmin.auditLog');
    },
  },
] as const;

export type AdminSection = (typeof ADMIN_SECTIONS)[number]['slug'];

/** The section of /app/admin/[[...section]], or null when there is none at that address. */
export function findAdminSection(path: string[] = []): AdminSection | null {
  if (path.length === 0) return 'overview';
  const found = ADMIN_SECTIONS.find(({ slug }) => slug === path[0] && slug !== 'overview');
  return path.length === 1 && found ? found.slug : null;
}

export function adminHref(slug: AdminSection): string {
  return slug === 'overview' ? '/app/admin' : `/app/admin/${slug}`;
}

/** "admin.user_role_changed" becomes "User role changed". */
export function readableName(name: string): string {
  const text = name.replace(/^admin\./, '').replace(/[._]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatTime(value: string | null): string {
  if (!value) return translate('LibAdmin.never');
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatLatency(ms: number | null): string {
  if (ms === null) return translate('LibAdmin.noData');
  return ms < 1000 ? `${String(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}
