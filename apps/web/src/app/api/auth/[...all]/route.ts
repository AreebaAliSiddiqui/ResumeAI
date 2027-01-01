import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { toNextJsHandler } from 'better-auth/next-js';
import { NextResponse, type NextRequest } from 'next/server';

import { auth } from '@/lib/auth';
import { verifyTurnstileToken } from '@/lib/turnstile';

const handler = toNextJsHandler(auth);

const TURNSTILE_PROTECTED_PATHS = new Set([
  '/api/auth/sign-up/email',
  '/api/auth/sign-in/email',
  '/api/auth/sign-in/magic-link',
  '/api/auth/request-password-reset',
  '/api/auth/forget-password',
]);

export const GET = handler.GET;

export async function POST(req: NextRequest) {
  if (TURNSTILE_PROTECTED_PATHS.has(req.nextUrl.pathname)) {
    const headerToken = req.headers.get('x-turnstile-token');
    let bodyToken: string | undefined;
    if (!headerToken) {
      try {
        const cloned = req.clone();
        const json = (await cloned.json()) as { turnstileToken?: string };
        bodyToken = json.turnstileToken;
      } catch {
        // Non-JSON or empty body
      }
    }
    const remoteIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
    const verification = await verifyTurnstileToken(headerToken ?? bodyToken, remoteIp);
    if (!verification.success) {
      return NextResponse.json(
        { message: translate('PageApiAuthAllRoute.securityCheckNotCompletedWaitFor') },
        { status: 400 },
      );
    }
  }
  return handler.POST(req);
}
