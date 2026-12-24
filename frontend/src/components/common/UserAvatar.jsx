import { memo, useState, useEffect } from 'react';
import { getInitials } from '../../constants/profile';

const UserAvatarBase = ({
  src,
  name,
  className = 'w-8 h-8 rounded-full',
  textClassName = 'text-xs font-semibold',
  alt,
  singleInitial = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !imgFailed;
  const fallbackText = singleInitial
    ? name?.trim()?.charAt(0)?.toUpperCase() || 'U'
    : getInitials(name);

  if (showImage) {
    return (
      <img
        src={src}
        alt={alt || (name ? `${name}'s profile photo` : 'Profile photo')}
        onError={() => setImgFailed(true)}
        decoding="async"
        className={`${className} object-cover object-center shrink-0 select-none`}
      />
    );
  }

  return (
    <div
      className={`${className} flex items-center justify-center shrink-0 select-none ${textClassName}`}
      aria-label={alt || name || 'User avatar'}
    >
      {fallbackText}
    </div>
  );
};

export const UserAvatar = memo(UserAvatarBase);
