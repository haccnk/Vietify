import React, { useId } from 'react';

interface VietifyLogoProps {
  size?: number;
  adaptive?: boolean;
  className?: string;
}

export const VietifyLogo: React.FC<VietifyLogoProps> = ({
  size = 26,
  adaptive = false,
  className,
}) => {
  const uid = useId().replace(/:/g, '');
  const discGradId = `vtf-flag-${uid}`;

  const discStart = adaptive ? 'var(--accent)' : '#E11D24';
  const discEnd = adaptive ? 'var(--accent-2)' : '#B51218';
  const waveStroke = adaptive ? 'var(--accent-contrast)' : '#FFCC00';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Vietify"
    >
      <defs>
        <linearGradient id={discGradId} x1="15%" y1="12%" x2="85%" y2="88%">
          <stop
            offset="0%"
            stopColor={discStart}
            style={{ transition: 'stop-color 700ms ease' }}
          />
          <stop
            offset="100%"
            stopColor={discEnd}
            style={{ transition: 'stop-color 700ms ease' }}
          />
        </linearGradient>
      </defs>

      <circle cx="50" cy="50" r="48" fill={`url(#${discGradId})`} />

      <g
        transform="rotate(9 50 50)"
        stroke={waveStroke}
        strokeLinecap="round"
        fill="none"
        style={{ transition: 'stroke 700ms ease' }}
      >
        <path d="M 21.5 36.5 A 68 68 0 0 1 78.5 36.5" strokeWidth="8.8" />
        <path d="M 25.7 50.8 A 54 54 0 0 1 74.3 50.8" strokeWidth="7.5" />
        <path d="M 30.5 64.2 A 41 41 0 0 1 69.5 64.2" strokeWidth="6.2" />
      </g>
    </svg>
  );
};
