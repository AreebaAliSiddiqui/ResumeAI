import { requestJson } from './resumes-api';

export interface ExtensionConnection {
  id: string;
  created_at: string;
  expires_at: string;
}

/** Approves the extension that made this challenge. The code works once, for a minute. */
export async function createExtensionCode(challenge: string): Promise<string> {
  const { code } = await requestJson<{ code: string }>('/extension/codes', {
    method: 'POST',
    body: { code_challenge: challenge },
  });
  return code;
}

export function listExtensionConnections(): Promise<ExtensionConnection[]> {
  return requestJson<ExtensionConnection[]>('/extension/connections');
}

export async function revokeExtensionConnection(id: string): Promise<void> {
  await requestJson<undefined>(`/extension/connections/${id}`, { method: 'DELETE' });
}
