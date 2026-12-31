import { API_ORIGIN } from './config.js';
import type { JobRequest } from './job.js';

export interface Token {
  token: string;
  expires_at: string;
}

export interface SavedJob {
  id: string;
  title: string;
  usedAi: boolean;
}

/** An error whose message can be shown to the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

// The API allows one minute for the AI, and prepares the job for Match Radar after that.
const TIMEOUT_MS = 120_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function send(
  method: string,
  path: string,
  { token, body }: { token?: string; body?: unknown },
): Promise<Record<string, unknown>> {
  let response: Response;
  let data: unknown = null;
  try {
    response = await fetch(`${API_ORIGIN}/v1/extension/${path}`, {
      method,
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status !== 204) data = await response.json().catch(() => null);
  } catch (error) {
    throw new ApiError(
      error instanceof DOMException && error.name === 'TimeoutError'
        ? 'Tailor took too long to answer. The job may be in your library already, so check there before you try again.'
        : 'Could not reach Tailor. Check your connection and try again.',
    );
  }
  if (response.status === 429) {
    throw new ApiError('Too many requests. Wait a minute and try again.', 429);
  }
  const fields = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  if (!response.ok) {
    const detail = response.status < 500 && typeof fields.detail === 'string' ? fields.detail : '';
    throw new ApiError(detail || 'Something went wrong at Tailor. Try again.', response.status);
  }
  return fields;
}

export async function exchangeCode(code: string, verifier: string): Promise<Token> {
  const data = await send('POST', 'token', { body: { code, code_verifier: verifier } });
  if (typeof data.token !== 'string' || typeof data.expires_at !== 'string') {
    throw new ApiError('Tailor sent an unexpected answer. Try again.');
  }
  return { token: data.token, expires_at: data.expires_at };
}

export async function saveJob(job: JobRequest, token: string): Promise<SavedJob> {
  const data = await send('POST', 'jobs', { token, body: job });
  if (typeof data.id !== 'string' || !UUID.test(data.id) || typeof data.title !== 'string') {
    throw new ApiError(
      'Tailor sent an unexpected answer. Check your library before you try again.',
    );
  }
  // The API reports what it sent to the AI, and nothing when it did not use the AI's answer.
  return { id: data.id, title: data.title, usedAi: Boolean(data.privacy) };
}

export async function revokeToken(token: string): Promise<void> {
  await send('DELETE', 'token', { token });
}
