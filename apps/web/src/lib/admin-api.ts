import type { components } from '@resumeai/api-client';

import { requestJson } from './resumes-api';

type Schemas = components['schemas'];
export type AdminUser = Schemas['AdminUser'];
export type Usage = Schemas['UsageResponse'];
export type Provider = Schemas['ProviderStatus'];
export type Queue = Schemas['QueueResponse'];
export type AbuseFlag = Schemas['AdminAbuseFlag'];
export type FeatureFlag = Schemas['AdminFeatureFlag'];
export type Feedback = Schemas['AdminFeedback'];
export type AuditEvent = Schemas['AdminAuditEvent'];

export const PAGE_SIZE = 25;

export interface Page<T> {
  total: number;
  items: T[];
}

/** Empty values are left out, and mean "all". */
function list<T>(path: string, page: number, filters: Record<string, string> = {}): Promise<T> {
  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
  });
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  return requestJson<T>(`/admin/${path}?${query.toString()}`);
}

export const getUsage = (days: number): Promise<Usage> =>
  requestJson(`/admin/usage?days=${String(days)}`);

export const getProviders = (): Promise<Schemas['ProvidersResponse']> =>
  requestJson('/admin/providers');

export const getQueue = (page: number, status: string): Promise<Queue> =>
  list('queue', page, { status });

export const getUsers = (page: number, search: string, sort: string): Promise<Page<AdminUser>> =>
  list('users', page, { search, sort });

export const setUserRole = (id: string, role: AdminUser['role']): Promise<AdminUser> =>
  requestJson(`/admin/users/${id}`, { method: 'PATCH', body: { role } });

export const getAbuseFlags = (page: number, status: string): Promise<Page<AbuseFlag>> =>
  list('abuse-flags', page, { status });

export const flagUser = (userId: string, detail: string): Promise<AbuseFlag> =>
  requestJson('/admin/abuse-flags', { method: 'POST', body: { user_id: userId, detail } });

export const setAbuseFlagStatus = (id: string, status: AbuseFlag['status']): Promise<AbuseFlag> =>
  requestJson(`/admin/abuse-flags/${id}`, { method: 'PATCH', body: { status } });

export const getFeatureFlags = (): Promise<FeatureFlag[]> => requestJson('/admin/feature-flags');

export const saveFeatureFlag = ({
  key,
  ...body
}: Omit<FeatureFlag, 'updated_at'>): Promise<FeatureFlag> =>
  requestJson(`/admin/feature-flags/${encodeURIComponent(key)}`, { method: 'PUT', body });

export const deleteFeatureFlag = (key: string): Promise<void> =>
  requestJson(`/admin/feature-flags/${encodeURIComponent(key)}`, { method: 'DELETE' });

export const publishAnnouncement = (
  body: Schemas['PublishAnnouncementRequest'],
): Promise<Schemas['AnnouncementResponse']> =>
  requestJson('/admin/announcement', { method: 'PUT', body });

export const removeAnnouncement = (): Promise<void> =>
  requestJson('/admin/announcement', { method: 'DELETE' });

export const getFeedback = (page: number, status: string): Promise<Page<Feedback>> =>
  list('feedback', page, { status });

export const setFeedbackStatus = (id: string, status: Feedback['status']): Promise<Feedback> =>
  requestJson(`/admin/feedback/${id}`, { method: 'PATCH', body: { status } });

export const getAuditEvents = (page: number, adminOnly: boolean): Promise<Page<AuditEvent>> =>
  list('audit-events', page, { admin_only: String(adminOnly) });
