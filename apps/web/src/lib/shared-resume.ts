import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';

/** Server-side access to shared resumes, for the public pages under /r. */

const REQUEST_TIMEOUT_MS = 15_000;
const SLUG = /^[\w-]{1,32}$/;
// Link previews and crawlers open the page without anyone reading it.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|curl|wget/i;
// The social image has only Latin letters. Others would be fetched from an outside font service.
const CARD_TEXT = /^[\p{Script=Latin}\p{M}\d\s.,'’&/()+|:–—-]+$/u;

export const SHARE_COOKIE = 'share_access';

export interface SharedResume {
  name: string;
  headline: string;
  locale: string;
  html: string;
  css: string;
  allow_indexing: boolean;
}

export type SharedResumeResult = { locked: true } | { locked: false; resume: SharedResume };

export function isShareSlug(slug: string): boolean {
  return SLUG.test(slug);
}

export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}

/** Text for the social image, or null if the image cannot draw it. */
export function cardText(text: string, maxLength: number): string | null {
  const value = text.trim();
  if (!CARD_TEXT.test(value)) return null;
  return value.length > maxLength ? `${value.slice(0, maxLength - 1).trimEnd()}…` : value;
}

/** Calls the public API as the visitor, so that rate limits apply to them and not to us. */
export function callShareApi(
  slug: string,
  path: string,
  visitor: { headers: Headers; token?: string | undefined },
  init: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const base =
    process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const clientIp = visitor.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return fetch(`${base.replace(/\/$/, '')}/v1/public/shares/${slug}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(clientIp ? { 'X-Client-IP': clientIp } : {}),
      ...(visitor.token ? { 'X-Share-Token': visitor.token } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** Returns null for a link that is unknown, expired or revoked. */
export async function fetchSharedResume(
  slug: string,
  visitor: { headers: Headers; token?: string | undefined },
  countView: boolean,
): Promise<SharedResumeResult | null> {
  if (!isShareSlug(slug)) return null;
  const response = await callShareApi(slug, countView ? '?count_view=true' : '', visitor);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(
      translate('LibSharedResume.theSharedResumeCouldNotBe', { status: response.status }),
    );
  }
  return (await response.json()) as SharedResumeResult;
}
