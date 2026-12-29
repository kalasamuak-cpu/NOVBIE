import React from 'react';

interface NovbieLogoProps {
  size?: number;
  className?: string;
}

export const NovbieLogo: React.FC<NovbieLogoProps> = ({ size = 36, className = '' }) => {
  const gradId = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={`${gradId}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#101A2D" />
          <stop offset="100%" stopColor="#080D19" />
        </linearGradient>
        <linearGradient id={`${gradId}-rb`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E83F59" />
          <stop offset="52%" stopColor="#FF7185" />
          <stop offset="100%" stopColor="#3478FF" />
        </linearGradient>
        <linearGradient id={`${gradId}-n`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5F6FC" />
          <stop offset="100%" stopColor="#B8D0FF" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#${gradId}-bg)`}
        stroke={`url(#${gradId}-rb)`}
        strokeWidth="2"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="22"
        ry="9"
        transform="rotate(-24 32 32)"
        stroke={`url(#${gradId}-rb)`}
        strokeWidth="2.4"
        opacity="0.92"
      />
      <path
        d="M20 44V20h5.8l12.4 16.5V20H44v24h-5.8L25.8 27.5V44H20z"
        fill={`url(#${gradId}-n)`}
      />
      <path
        d="M45.5 40c4.4 0 8 2.8 8 6.2 0 3.5-3.6 6.3-8 6.3-1.2 0-2.4-.2-3.4-.6L38 53.5l1.3-3.1c-1.1-1.1-1.8-2.6-1.8-4.2 0-3.4 3.6-6.2 8-6.2z"
        fill={`url(#${gradId}-rb)`}
      />
      <circle cx="43" cy="46.2" r="1" fill="#F5F6FC" />
      <circle cx="45.5" cy="46.2" r="1" fill="#F5F6FC" />
      <circle cx="48" cy="46.2" r="1" fill="#F5F6FC" />
    </svg>
  );
};
