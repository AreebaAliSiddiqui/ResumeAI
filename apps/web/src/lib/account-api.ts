import { NextResponse } from 'next/server';

import { auth } from '@/lib/auth';

const REQUEST_TIMEOUT_MS = 30_000;

function getApiBaseUrl(): string {
  const url =
    process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  return url.replace(/\/$/, '');
}

export function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

/** Calls the FastAPI account endpoints as the signed-in user. Returns null if signed out. */
export async function callAccountApi(
  req: Request,
  path: string,
  init: { method: string; body?: unknown },
): Promise<Response | null> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return null;
  }
  const { token } = await auth.api.getToken({ headers: req.headers });
  const clientIp = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return fetch(`${getApiBaseUrl()}/v1/account${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(clientIp ? { 'X-Client-IP': clientIp } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}
