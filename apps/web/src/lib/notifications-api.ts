import { translate } from '@/i18n/translate';
import { API_BASE, requestJson } from './resumes-api';

export interface AppNotification {
  id: string;
  type: 'follow_up_reminder';
  application_id: string | null;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
}

export interface NotificationList {
  unread_count: number;
  /** The newest, up to 50. */
  items: AppNotification[];
}

export interface NotificationPreferences {
  /** IANA name. The API uses UTC while it is null. */
  time_zone: string | null;
  follow_up_email: boolean;
  follow_up_in_app: boolean;
}

export function listNotifications(): Promise<NotificationList> {
  return requestJson<NotificationList>('/notifications');
}

export function markNotification(id: string, read: boolean): Promise<AppNotification> {
  return requestJson<AppNotification>(`/notifications/${id}`, { method: 'PATCH', body: { read } });
}

export function markAllNotificationsRead(): Promise<NotificationList> {
  return requestJson<NotificationList>('/notifications/read-all', { method: 'POST' });
}

export function getPreferences(): Promise<NotificationPreferences> {
  return requestJson<NotificationPreferences>('/notifications/preferences');
}

export function updatePreferences(
  change: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  return requestJson<NotificationPreferences>('/notifications/preferences', {
    method: 'PATCH',
    body: change,
  });
}

/** Works without signing in. The token in the link says who and which emails. */
export async function unsubscribe(token: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/v1/notifications/unsubscribe?token=${encodeURIComponent(token)}`,
    // Without cookies the API needs no CSRF token.
    { method: 'POST', credentials: 'omit' },
  );
  if (response.ok) return;
  throw new Error(
    response.status === 400 || response.status === 422
      ? translate('LibNotificationsApi.thisUnsubscribeLinkIsNotValid')
      : translate('LibNotificationsApi.couldNotUnsubscribeYouPleaseTry'),
  );
}
