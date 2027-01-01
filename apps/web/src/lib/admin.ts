export const ADMIN_SECTIONS = [
  { slug: 'overview', label: 'Overview' },
  { slug: 'users', label: 'Users' },
  { slug: 'providers', label: 'AI providers' },
  { slug: 'queue', label: 'Job queue' },
  { slug: 'abuse', label: 'Abuse flags' },
  { slug: 'features', label: 'Feature flags' },
  { slug: 'announcement', label: 'Announcement' },
  { slug: 'feedback', label: 'Feedback' },
  { slug: 'audit', label: 'Audit log' },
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
  if (!value) return 'Never';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatLatency(ms: number | null): string {
  if (ms === null) return 'No data';
  return ms < 1000 ? `${String(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}
