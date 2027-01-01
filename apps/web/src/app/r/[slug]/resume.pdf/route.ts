import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { cookies } from 'next/headers';

import { callShareApi, isShareSlug, SHARE_COOKIE } from '@/lib/shared-resume';

const POLL_MS = 1000;
const WAIT_MS = 25_000;

/** Waits for the PDF, since a page without JavaScript cannot ask for it again. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const notFound = new Response(translate('PageRSlugResumePdfRoute.thisLinkIsNotAvailable'), {
    status: 404,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
  if (!isShareSlug(slug)) return notFound;
  const visitor = { headers: request.headers, token: (await cookies()).get(SHARE_COOKIE)?.value };
  const deadline = Date.now() + WAIT_MS;
  let response = await callShareApi(slug, '/pdf', visitor).catch(() => null);
  while (response?.status === 202 && Date.now() < deadline && !request.signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    response = await callShareApi(slug, '/pdf', visitor).catch(() => null);
  }
  if (response?.status === 404) return notFound;
  // Read in full first. Passing on the stream would tie our request, and its time limit, to the
  // connection of the visitor, and cut off slow downloads.
  const pdf = response?.status === 200 ? await response.arrayBuffer().catch(() => null) : null;
  if (!response || !pdf) {
    // The page asks for the password, or explains that the PDF is not ready.
    const query = response?.status === 403 ? '' : '?error=pdf';
    return new Response(null, {
      status: 303,
      headers: { Location: `/r/${slug}${query}`, 'Cache-Control': 'no-store' },
    });
  }
  return new Response(pdf, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': response.headers.get('content-disposition') ?? 'attachment',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
