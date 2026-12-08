import { cn } from "assets/lib/utils";
import Avatar from "components/UI/Avatar";
import { UserTooltip } from "components/UserTooltip/UserTooltip";
import { AvatarDecoration } from "feature/cosmetics/components/AvatarDecoration";
import { findAvatarEffect } from "feature/cosmetics/data/cosmeticsCatalog";
import { GuildTagBadge } from "feature/guilds/components/GuildTagBadge";
import type { GuildBadge } from "feature/guilds/types/guild.types";
import { SupportAvatarRing } from "feature/supportTeam/components/SupportAvatarRing";
import { useSupportTeam } from "feature/supportTeam/hooks/useSupportTeam";
import Link from "next/link";

interface UserLinkProps {
  uid: string | undefined;
  userName: string;
  avatarUrl?: string | null;
  /**
   * The guild kit this player wears, where the surface already has it — rows
   * that denormalise the author (recordings, chat) pass it, the rest leave it
   * out and the badge simply does not draw. Never fetched just for this: a list
   * of twenty names is not worth twenty extra reads for a tag.
   */
  guildBadge?: GuildBadge | null;
  /**
   * Id of the avatar decoration this player bought and wears. Passed only by
   * surfaces with room around the avatar (the activity feed) — the art
   * overflows it.
   */
  avatarEffect?: string | null;
  /** "xs" (32px) is for dense rows like cards; "sm" (40px) for the activity log. */
  size?: "xs" | "sm";
  /** Avatar-only, for rows that print the name elsewhere (e.g. a comment bubble). */
  showName?: boolean;
  className?: string;
  nameClassName?: string;
  /**
   * On the Avatar itself, e.g. `AVATAR_SHRINK` for a 32px avatar on phones. No
   * margins: inside the supporter ring they push the avatar off its centre.
   */
  avatarClassName?: string;
  /** e.g. `hidden sm:inline-flex` where a phone row has no room for the tag. */
  guildBadgeClassName?: string;
  /** A quiet line under the name, on phones only — where a wide row puts it beside the name. */
  phoneSubline?: React.ReactNode;
}

/**
 * Avatar + name that links to the profile and opens the shared stats hover card.
 * Supporters get the gold avatar ring here, so every surface showing a user gets
 * the same treatment without repeating the support-team lookup.
 */
export const UserLink = ({
  uid,
  userName,
  avatarUrl,
  guildBadge,
  avatarEffect,
  size = "sm",
  showName = true,
  className,
  nameClassName,
  avatarClassName,
  guildBadgeClassName,
  phoneSubline,
}: UserLinkProps) => {
  const { getSupportMember } = useSupportTeam();

  if (!uid) return <span className={nameClassName}>{userName}</span>;

  const supportMember = getSupportMember(uid);
  const decoration = findAvatarEffect(avatarEffect);

  const avatar = (
    <Avatar
      size={size}
      name={userName}
      avatarURL={avatarUrl || undefined}
      className={avatarClassName}
    />
  );

  const name = (
    <>
      {showName && (
        <span className={cn("truncate", nameClassName)}>{userName}</span>
      )}
      {/* Not a link of its own: this whole row already is one, and an anchor
          inside an anchor is markup the browser silently rearranges. */}
      <GuildTagBadge
        badge={guildBadge}
        linked={false}
        className={guildBadgeClassName}
      />
    </>
  );

  return (
    <UserTooltip userId={uid} avatarEffect={avatarEffect}>
      <Link
        className={cn(
          "flex min-h-11 min-w-0 items-center gap-2 text-white hover:underline",
          className,
        )}
        href={`/user/${uid}`}>
        {/* flex, not block: the avatar is inline-block, and a line box would add a
            descender's worth of height under it (an oval supporter ring). */}
        <div className={cn("flex shrink-0", decoration && "mx-1.5")}>
          <AvatarDecoration item={decoration}>
            {supportMember ? (
              <SupportAvatarRing>{avatar}</SupportAvatarRing>
            ) : (
              avatar
            )}
          </AvatarDecoration>
        </div>
        {phoneSubline ? (
          <span className='ml-1 flex min-w-0 flex-col sm:ml-0'>
            <span className='flex min-w-0 items-center gap-2'>{name}</span>
            <span className='truncate text-xs font-normal text-zinc-400 sm:hidden'>
              {phoneSubline}
            </span>
          </span>
        ) : (
          name
        )}
      </Link>
    </UserTooltip>
  );
};
