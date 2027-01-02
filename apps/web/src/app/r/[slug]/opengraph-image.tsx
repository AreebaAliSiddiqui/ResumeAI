import { headers } from 'next/headers';
import { ImageResponse } from 'next/og';

import { messages } from '@/i18n/server-messages';
import { cardText, fetchSharedResume } from '@/lib/shared-resume';

const text = messages.PageRSlugOpengraphImage;

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = text.alt;

/** Previews are fetched without the password, so a protected resume gets a neutral image. */
export default async function SharedResumeImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Response> {
  const page = await fetchSharedResume((await params).slug, { headers: await headers() }, false);
  if (page === null) return new Response(text.notFound, { status: 404 });
  const name = page.locked ? null : cardText(page.resume.name, 60);
  const headline = page.locked ? null : cardText(page.resume.headline, 110);
  const title = page.locked ? text.protected : (name ?? text.shared);
  const subtitle = page.locked ? text.enterPassword : headline;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#101A16',
        borderLeft: '24px solid #D8B979',
        padding: '72px',
        color: '#F1F0E8',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', fontSize: '30px', letterSpacing: '0.1em', color: '#D8B979' }}>
        {text.resume}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', fontSize: '76px', lineHeight: 1.1 }}>{title}</div>
        {subtitle ? (
          <div style={{ display: 'flex', fontSize: '34px', color: '#B0B9AF', lineHeight: 1.35 }}>
            {subtitle}
          </div>
        ) : null}
      </div>
      <div style={{ display: 'flex', fontSize: '26px', color: '#A9C7A9' }}>{text.sharedWith}</div>
    </div>,
    // A revoked link must not leave its picture in shared caches.
    { ...size, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } },
  );
}
