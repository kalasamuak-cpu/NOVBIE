import React, { useEffect, useState } from 'react';

export const AVATAR_PRESETS: Record<string, { label: string; gradient: string }> = {
  'preset:crimson-electric': {
    label: 'Crimson Electric',
    gradient: 'linear-gradient(135deg, #E83F59 0%, #3478FF 100%)',
  },
  'preset:deep-ocean': {
    label: 'Deep Blue',
    gradient: 'linear-gradient(135deg, #173B83 0%, #3478FF 100%)',
  },
  'preset:coral-pulse': {
    label: 'Soft Coral',
    gradient: 'linear-gradient(135deg, #E83F59 0%, #FF7185 100%)',
  },
  'preset:midnight-navy': {
    label: 'Midnight Navy',
    gradient: 'linear-gradient(135deg, #101A2D 0%, #173B83 100%)',
  },
};

interface AvatarProps {
  name: string;
  photoURL?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  photoURL,
  size = 'md',
  online,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoURL]);

  const initials = (name || 'N')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'N';

  const preset = photoURL && AVATAR_PRESETS[photoURL] ? AVATAR_PRESETS[photoURL] : null;
  const showImage = Boolean(photoURL && !preset && !imgFailed && /^https?:\/\//i.test(photoURL));

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {showImage ? (
        <img
          src={photoURL}
          alt={`${name} avatar`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${SIZE_MAP[size]} rounded-full object-cover border border-slate-200 dark:border-white/15 bg-[#101A2D]`}
        />
      ) : (
        <div
          style={{
            background: preset
              ? preset.gradient
              : 'linear-gradient(135deg, #E83F59 0%, #3478FF 100%)',
          }}
          className={`${SIZE_MAP[size]} rounded-full flex items-center justify-center font-display font-bold text-[#F5F6FC] select-none border border-white/15`}
        >
          {initials}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-sky-400 ring-2 ring-white dark:ring-[#080D19]"
        />
      )}
    </div>
  );
};
