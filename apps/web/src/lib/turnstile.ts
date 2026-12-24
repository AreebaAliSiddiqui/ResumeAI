export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';

export interface TurnstileVerificationResult {
  success: boolean;
  errorCodes?: string[];
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      return { success: false, errorCodes: ['missing-input-secret'] };
    }
    return { success: true };
  }

  if (!token || !token.trim()) {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  const body = new URLSearchParams({
    secret,
    response: token.trim(),
  });
  if (remoteIp) {
    body.set('remoteip', remoteIp);
  }

  try {
    const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) {
      return { success: false, errorCodes: [`http-${String(response.status)}`] };
    }
    const payload = (await response.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };
    return {
      success: Boolean(payload.success),
      ...(payload['error-codes'] ? { errorCodes: payload['error-codes'] } : {}),
    };
  } catch {
    return { success: false, errorCodes: ['network-error'] };
  }
}
