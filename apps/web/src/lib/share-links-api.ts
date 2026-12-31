import { requestJson } from './resumes-api';

/** The limits of the API (schemas/share_link.py). */
export const SHARE_PASSWORD_LENGTH = { min: 6, max: 128 } as const;

export interface ShareLink {
  id: string;
  resume_id: string;
  slug: string;
  has_password: boolean;
  allow_indexing: boolean;
  expires_at: string | null;
  is_expired: boolean;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
}

export interface ShareLinkOptions {
  expires_at: string | null;
  password: string | null;
  allow_indexing: boolean;
}

export function listShareLinks(resumeId: string): Promise<ShareLink[]> {
  return requestJson<ShareLink[]>(`/resumes/${resumeId}/share-links`);
}

export function createShareLink(resumeId: string, options: ShareLinkOptions): Promise<ShareLink> {
  return requestJson<ShareLink>(`/resumes/${resumeId}/share-links`, {
    method: 'POST',
    body: options,
  });
}

export async function revokeShareLink(id: string): Promise<void> {
  await requestJson<undefined>(`/share-links/${id}`, { method: 'DELETE' });
}
