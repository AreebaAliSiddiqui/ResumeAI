import { ImageResponse } from 'next/og';

export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';
export const alt = 'Tailor — Tailor Your Documents with Precision';

export default function OpenGraphImage(): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#101A16',
        padding: '72px',
        color: '#F1F0E8',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            border: '3px solid #D8B979',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '24px',
            fontWeight: 800,
            color: '#D8B979',
          }}
        >
          T
        </div>
        <span
          style={{
            fontSize: '30px',
            fontWeight: 800,
            letterSpacing: '0.1em',
          }}
        >
          TAILOR
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '880px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            fontSize: '68px',
            fontWeight: 800,
            lineHeight: 1.06,
          }}
        >
          <span style={{ marginRight: '18px' }}>Tailor Your Documents with</span>
          <span style={{ color: '#A9C7A9' }}>Precision</span>
        </div>
        <div style={{ display: 'flex', fontSize: '28px', color: '#B0B9AF', lineHeight: 1.4 }}>
          Align every resume bullet to the target role and export clean PDF and DOCX documents.
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', fontSize: '22px' }}>
        <div
          style={{
            display: 'flex',
            backgroundColor: '#D8B979',
            color: '#101A16',
            padding: '12px 28px',
            borderRadius: '9999px',
            fontWeight: 700,
          }}
        >
          Start Working Free
        </div>
      </div>
    </div>,
    { ...size },
  );
}
