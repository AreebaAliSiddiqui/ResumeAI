import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { callShareApi, isShareSlug, SHARE_COOKIE } from '@/lib/shared-resume';

function openPage(slug: string, error?: string, cookie?: string): Response {
  const location = `/r/${slug}${error ? `?error=${error}` : ''}`;
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      'Cache-Control': 'no-store',
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    },
  });
}

/** Receives the password form, and goes back to the page with a cookie or an error. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  if (!isShareSlug(slug))
    return new Response(translate('PageRSlugUnlockRoute.notFound'), { status: 404 });
  const form = await request.formData().catch(() => null);
  const password = form?.get('password');
  if (typeof password !== 'string' || password.length > 1000) return openPage(slug, 'wrong');

  const response = await callShareApi(
    slug,
    '/unlock',
    { headers: request.headers },
    { method: 'POST', body: { password } },
  ).catch(() => null);
  if (response?.ok) {
    const { token, expires_in } = (await response.json()) as { token: string; expires_in: number };
    const isHttps =
      request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https:');
    const attributes = [
      `${SHARE_COOKIE}=${token}`,
      `Path=/r/${slug}`,
      `Max-Age=${String(expires_in)}`,
      'HttpOnly',
      'SameSite=Lax',
      // A cookie attribute, not a text to translate.
      ...(isHttps ? ['Secure'] : []),
    ];
    return openPage(slug, undefined, attributes.join('; '));
  }
  // The page itself answers for a link that is gone or that has no password.
  if (response?.status === 404 || response?.status === 409) return openPage(slug);
  if (response?.status === 403) return openPage(slug, 'wrong');
  return openPage(slug, response?.status === 429 ? 'limited' : 'unavailable');
}
