import * as React from 'react';

/**
 * Custom SVG illustrations matching docs/design/light.jpeg and dark.jpeg.
 * Never cropped from mockups.
 */

export function RobotIllustration({
  mood = 'happy',
  className = '',
}: {
  mood?: 'happy' | 'sad';
  className?: string;
}): React.ReactElement {
  return (
    <svg
      viewBox="0 0 220 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="botBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5F6F2" />
          <stop offset="100%" stopColor="#C8D1CA" />
        </linearGradient>
        <linearGradient id="botScreen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1D2B24" />
          <stop offset="100%" stopColor="#0E1713" />
        </linearGradient>
      </defs>

      {/* Shadow */}
      <ellipse cx="110" cy="182" rx="54" ry="9" fill="#0F1C16" fillOpacity="0.18" />

      {/* Warning triangle for 500 error mood */}
      {mood === 'sad' ? (
        <g transform="translate(152, 22)">
          <path
            d="M22 4L40 36C41.2 38.2 39.6 41 37 41H7C4.4 41 2.8 38.2 4 36L22 4Z"
            fill="#D8B979"
            stroke="#B9914C"
            strokeWidth="2"
          />
          <rect x="20" y="15" width="4" height="12" rx="2" fill="#101A16" />
          <circle cx="22" cy="33" r="2.4" fill="#101A16" />
        </g>
      ) : null}

      {/* Antenna */}
      <line
        x1="110"
        y1="30"
        x2="110"
        y2="48"
        stroke="#9EA9A2"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="110" cy="26" r="6" fill="#D8B979" />

      {/* Ears */}
      <rect x="52" y="76" width="12" height="24" rx="6" fill="#9AA69E" />
      <rect x="156" y="76" width="12" height="24" rx="6" fill="#9AA69E" />

      {/* Head */}
      <rect
        x="62"
        y="46"
        width="96"
        height="72"
        rx="24"
        fill="url(#botBody)"
        stroke="#B4BEB7"
        strokeWidth="2"
      />

      {/* Face screen */}
      <rect x="74" y="60" width="72" height="44" rx="14" fill="url(#botScreen)" />

      {/* Eyes */}
      {mood === 'happy' ? (
        <>
          <circle cx="96" cy="79" r="5" fill="#F1F0E8" />
          <circle cx="124" cy="79" r="5" fill="#F1F0E8" />
          <path
            d="M100 92C105 97 115 97 120 92"
            stroke="#79B994"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M90 79C93 74 99 74 102 79"
            stroke="#F1F0E8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M118 79C121 74 127 74 130 79"
            stroke="#F1F0E8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M101 95C106 90 114 90 119 95"
            stroke="#D8B979"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Arms */}
      {mood === 'happy' ? (
        <>
          <path
            d="M72 134C54 128 46 116 42 104"
            stroke="url(#botBody)"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path
            d="M148 134C164 140 172 148 176 156"
            stroke="url(#botBody)"
            strokeWidth="16"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M72 136C58 144 54 156 56 168"
            stroke="url(#botBody)"
            strokeWidth="15"
            strokeLinecap="round"
          />
          <path
            d="M148 136C162 144 166 156 164 168"
            stroke="url(#botBody)"
            strokeWidth="15"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Body */}
      <rect
        x="72"
        y="122"
        width="76"
        height="52"
        rx="20"
        fill="url(#botBody)"
        stroke="#B4BEB7"
        strokeWidth="2"
      />
      <rect x="94" y="138" width="32" height="16" rx="8" fill="#1D3328" fillOpacity="0.16" />
      <circle cx="104" cy="146" r="3" fill="#287653" />
      <circle cx="116" cy="146" r="3" fill="#D2AD72" />

      {/* Feet */}
      <rect x="82" y="168" width="22" height="13" rx="6.5" fill="#9AA69E" />
      <rect x="116" y="168" width="22" height="13" rx="6.5" fill="#9AA69E" />
    </svg>
  );
}

export function ShieldLockIllustration({
  className = '',
}: {
  className?: string;
}): React.ReactElement {
  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <circle cx="110" cy="110" r="96" fill="var(--color-sage)" fillOpacity="0.16" />
      <circle cx="110" cy="110" r="72" fill="var(--color-sage)" fillOpacity="0.2" />
      <path
        d="M110 34L170 58V108C170 148 144 178 110 192C76 178 50 148 50 108V58L110 34Z"
        fill="#164534"
        stroke="#A9C7A9"
        strokeWidth="3"
      />
      <path
        d="M110 48L158 67V107C158 139 138 164 110 176C82 164 62 139 62 107V67L110 48Z"
        fill="#1F5843"
        fillOpacity="0.7"
      />
      {/* Padlock */}
      <path
        d="M92 105V92C92 82.1 100.1 74 110 74C119.9 74 128 82.1 128 92V105"
        stroke="#F1F0E8"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <rect x="82" y="102" width="56" height="44" rx="10" fill="#F1F0E8" />
      <circle cx="110" cy="121" r="6" fill="#164534" />
      <rect x="107.5" y="124" width="5" height="10" rx="2.5" fill="#164534" />
    </svg>
  );
}

export function TermsDocumentIllustration({
  className = '',
}: {
  className?: string;
}): React.ReactElement {
  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <circle cx="110" cy="112" r="90" fill="var(--color-sage)" fillOpacity="0.18" />
      <g transform="rotate(9 110 110)">
        <rect
          x="58"
          y="38"
          width="108"
          height="140"
          rx="16"
          fill="#F5F3EB"
          stroke="#C8CFC4"
          strokeWidth="2"
        />
        <rect x="76" y="66" width="58" height="8" rx="4" fill="#9EB09E" />
        <rect x="76" y="86" width="72" height="7" rx="3.5" fill="#CBD3C8" />
        <rect x="76" y="104" width="66" height="7" rx="3.5" fill="#CBD3C8" />
        <rect x="76" y="122" width="72" height="7" rx="3.5" fill="#CBD3C8" />
        <rect x="76" y="140" width="46" height="7" rx="3.5" fill="#CBD3C8" />
      </g>
      <circle cx="148" cy="154" r="24" fill="#164534" stroke="#F1F0E8" strokeWidth="4" />
      <path
        d="M138 154.5L145 161.5L159 147"
        stroke="#F1F0E8"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandscapeSilhouette({
  className = '',
}: {
  className?: string;
}): React.ReactElement {
  return (
    <svg
      viewBox="0 0 1200 220"
      fill="none"
      preserveAspectRatio="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M0 150C160 90 320 110 480 148C660 190 860 80 1050 120C1120 135 1170 145 1200 138V220H0V150Z"
        fill="var(--color-sage)"
        fillOpacity="0.28"
      />
      <path
        d="M0 176C200 132 390 198 610 158C820 120 980 156 1200 142V220H0V176Z"
        fill="var(--color-secondary)"
        fillOpacity="0.26"
      />
      {/* Pine trees left */}
      <g fill="var(--color-primary)" fillOpacity="0.65">
        <path d="M90 185L108 130L126 185H90Z" />
        <path d="M96 155L108 115L120 155H96Z" />
        <path d="M132 192L146 148L160 192H132Z" />
      </g>
      {/* Pine trees right */}
      <g fill="var(--color-primary)" fillOpacity="0.65">
        <path d="M1010 190L1028 132L1046 190H1010Z" />
        <path d="M1050 188L1072 114L1094 188H1050Z" />
        <path d="M1058 152L1072 98L1086 152H1058Z" />
        <path d="M1098 192L1112 150L1126 192H1098Z" />
      </g>
    </svg>
  );
}

export function SparkleIcon({ className = '' }: { className?: string }): React.ReactElement {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M18 2C19.6 11.4 24.6 16.4 34 18C24.6 19.6 19.6 24.6 18 34C16.4 24.6 11.4 19.6 2 18C11.4 16.4 16.4 11.4 18 2Z"
        fill="var(--color-gold)"
      />
    </svg>
  );
}
