'use client';

/**
 * Kids phase 2: the eight preset child avatars (contract keys). No image assets and no photos: a circle on an orange tint with an existing
 * lucide icon. Unknown keys fall back to the nickname's first letter.
 */
import { Squirrel, PawPrint, Rabbit, Bird, Cat, Dog, Sun, Panda } from 'lucide-react';

export const AVATAR_KEYS = ['fox', 'bear', 'rabbit', 'owl', 'cat', 'dog', 'lion', 'panda'];

const AVATARS = {
  fox: { icon: Squirrel, bg: '#FFE3C7', fg: '#A84700' },
  bear: { icon: PawPrint, bg: '#F6E2D0', fg: '#7A4A1E' },
  rabbit: { icon: Rabbit, bg: '#FFF0DF', fg: '#A84700' },
  owl: { icon: Bird, bg: '#FBE7C6', fg: '#8A5A00' },
  cat: { icon: Cat, bg: '#FFE8D6', fg: '#A84700' },
  dog: { icon: Dog, bg: '#F9DFC4', fg: '#7A4A1E' },
  lion: { icon: Sun, bg: '#FFE9B8', fg: '#8A5A00' },
  panda: { icon: Panda, bg: '#F2EDE7', fg: '#3D2F24' },
};

const SIZES = { sm: 'size-10', md: 'size-14', xl: 'size-16', lg: 'size-20' };
const ICON = { sm: 'size-5', md: 'size-7', xl: 'size-9', lg: 'size-10' };

/** label: when set, the avatar is announced (role img); otherwise it is decorative next to a visible nickname. */
export function ChildAvatar({ avatarKey, nickname = '', size = 'md', className = '', label, testId }) {
  const a = AVATARS[avatarKey];
  const Icon = a?.icon;
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full ${SIZES[size]} ${className}`}
      style={{ backgroundColor: a?.bg ?? '#FFF0DF', color: a?.fg ?? '#A84700' }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}
      data-avatar={avatarKey || 'none'}
      data-testid={testId}
    >
      {Icon ? <Icon className={ICON[size]} strokeWidth={1.75} /> : <span className="text-lg font-bold">{(nickname.trim()[0] || '?').toUpperCase()}</span>}
    </span>
  );
}
