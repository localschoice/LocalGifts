'use client';

/**
 * LocalGifts for Kids phase 2: the child's avatar in child mode. Same eight presets as My family (components/family/ChildAvatar.jsx),
 * so a child looks the same to the parent and in the Kids world; here it is announced with the avatar's name.
 */
import { useLocalization } from '@/providers/LocalizationProvider';
import { AVATAR_KEYS, ChildAvatar as FamilyAvatar } from '@/components/family/ChildAvatar';

export function ChildAvatar({ avatarKey, nickname = '', className = 'ring-4 ring-background' }) {
  const { t } = useLocalization();
  const known = AVATAR_KEYS.includes(avatarKey);
  return (
    <FamilyAvatar
      avatarKey={avatarKey}
      nickname={nickname}
      size="xl"
      className={className}
      label={known ? t(`kidsc.avatar.${avatarKey}`, avatarKey) : nickname || '?'}
      testId="kids-child-avatar"
    />
  );
}
