import { cn } from "assets/lib/utils";
import { GuildBanner } from "feature/guilds/components/GuildBanner";
import { GuildCrest } from "feature/guilds/components/GuildCrest";
import { GuildLevelRing } from "feature/guilds/components/GuildLevelRing";
import { GuildTagBadge } from "feature/guilds/components/GuildTagBadge";
import { HonorMark } from "feature/guilds/components/HonorMark";
import { GUILD_LAP_SIZE } from "feature/guilds/data/guildQuests";
import type { Guild } from "feature/guilds/types/guild.types";
import {
  accentHex,
  equippedItem,
  motifIcons,
} from "feature/guilds/utils/guildCosmetics.utils";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";
import { auth } from "utils/firebase/client/firebase.utils";

interface GuildCoverProps {
  guild: Guild;
  /** `md` for a card in the list, `lg` for the top of the page. */
  size?: "md" | "lg";
  /** Under the name: seats, streak, whatever the place wants said there. */
  meta?: ReactNode;
  /** Level with the name, on the right: the way in or out. */
  actions?: ReactNode;
  /** Goes on the block under the strip — for padding, mostly. */
  className?: string;
}

/** One figure under the page header's banner: the number, then what it counts. */
const CoverStat = ({
  label,
  title,
  footer,
  children,
}: {
  label: string;
  title?: string;
  /** Under the label — the level's lap bar. */
  footer?: ReactNode;
  children: ReactNode;
}) => (
  <div title={title} className='flex flex-col gap-0.5'>
    <span className='flex items-center gap-1.5 text-lg font-bold tabular-nums leading-tight text-zinc-100 sm:text-xl'>
      {children}
    </span>
    <span className='text-xs text-zinc-400'>{label}</span>
    {footer}
  </div>
);

/**
 * The top of a guild card: the banner across it, and the crest hanging off the
 * banner's lower edge with the name beside it.
 *
 * One component for the list, the kit's preview and the page header, so a
 * founder trying a banner on sees exactly the card everyone else will, and so
 * the three cannot drift apart over what a guild looks like.
 *
 * On the page header (lg) banner and crest are kept low — 64/80 px — so the
 * tabs and their content start above the fold instead of under a poster.
 *
 * The crest is pulled up over the strip by half its height and the row is
 * aligned to its top, so the crest always sits half on the banner whatever is
 * beside it. Everything else in the row is padded down past the strip's edge,
 * so a name — however long, however it wraps — starts under the banner and
 * grows downwards into the card rather than upwards into the pattern.
 */
export const GuildCover = ({
  guild,
  size = "md",
  meta,
  actions,
  className,
}: GuildCoverProps) => {
  const { t } = useTranslation("guilds");
  const hex = accentHex(guild.cosmetics);
  const banner = equippedItem(guild.cosmetics, "banner");
  const large = size === "lg";
  const Heading = large ? "h1" : "h3";

  // The caller's own uid never comes back from the API — see `GuildsState` —
  // so "am I a member here" is asked of the signed-in user against the
  // roster, the same way the rest of the client finds its own row. Honor is
  // per member and this badge is deliberately not the guild's total: it is
  // the one number on the banner that answers "what have *I* put in", so it
  // only ever shows for a guild the viewer actually belongs to.
  const myUid = auth.currentUser?.uid ?? null;
  const isMember =
    myUid !== null && guild.members.some((member) => member.uid === myUid);
  // A member with nothing put in yet still gets the badge, at zero — the
  // absence of an entry on the guild document is not a reason to hide it.
  const myHonor = isMember
    ? (guild.honor[myUid!] ?? { earned: 0, spent: 0, balance: 0 })
    : null;

  const level = Math.max(0, Math.floor(Number(guild.level) || 0));
  const onLap = level % GUILD_LAP_SIZE;
  const lapPercent = (onLap / GUILD_LAP_SIZE) * 100;
  // An older guild document may predate the treasury.
  const treasuryFame = Math.max(
    0,
    Math.floor(Number(guild.treasury?.fame) || 0),
  );

  return (
    <>
      {/* On a card the level rides the banner's right-hand side, with my own
          honor beside it. At the top of the page the banner is left to be a
          banner: the same figures are set under it on the plain card, each
          with its name, where nothing has to be read off a pattern. */}
      <div className='relative'>
        <GuildBanner
          bannerId={banner.id}
          hex={hex}
          icons={motifIcons(guild.cosmetics)}
          className={large ? "h-16 sm:h-20" : "h-24 sm:h-28"}
        />
        {!large && (
          <div className='absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2'>
            {myHonor && (
              <span
                title={t("cover.your_honor", {
                  earned: myHonor.earned.toLocaleString(),
                  balance: myHonor.balance.toLocaleString(),
                })}
                className='flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950/75 px-2 py-1.5 text-sm font-bold tabular-nums text-purple-200'>
                <HonorMark size={16} />
                {myHonor.earned.toLocaleString()}
              </span>
            )}
            <GuildLevelRing level={guild.level} size={48} />
          </div>
        )}
      </div>

      {/* The crest is the guild's face and is drawn at a size that says so:
          96px on a card, 80px at the top of the page (kept short so the tabs stay in view), half of it hanging
          over the banner. The paddings under it keep the name just below the
          banner's edge at either size. */}
      <div className={cn("relative z-10 px-5", className)}>
        <div
          className={cn(
            "flex flex-col gap-x-5 gap-y-3 sm:flex-row sm:items-start sm:justify-between",
            large ? "-mt-8 sm:-mt-10" : "-mt-10 sm:-mt-12",
          )}>
          <div className='flex min-w-0 flex-1 items-start gap-5'>
            <GuildCrest
              logo={guild.logo}
              tag={guild.tag}
              accentHex={hex}
              className={
                large
                  ? "h-16 w-16 text-lg sm:h-20 sm:w-20 sm:text-xl"
                  : "h-20 w-20 text-lg sm:h-24 sm:w-24 sm:text-xl"
              }
            />

            <div
              className={cn(
                "min-w-0 flex-1",
                large ? "pt-10 sm:pt-12" : "pt-12 sm:pt-14",
              )}>
              <Heading
                className={cn(
                  "flex flex-wrap items-center gap-2 font-bold text-zinc-100",
                  large ? "text-xl sm:text-2xl" : "text-base",
                )}>
                <span className='min-w-0 break-words'>{guild.name}</span>
                {/* The crest has taken the tag's square, so the tag says itself
                    here — drawn by the same badge the leaderboard uses, so a
                    guild sees exactly what everyone else sees next to its
                    members' names. Behind a crest that already *is* the tag, a
                    second copy would be the same three letters printed twice. */}
                {guild.logo && (
                  <GuildTagBadge
                    badge={{
                      guildId: guild.id,
                      tag: guild.tag,
                      accent: guild.cosmetics.accent,
                      frame: guild.cosmetics.frame,
                      level: guild.level,
                    }}
                    size={large ? "md" : "sm"}
                    linked={false}
                  />
                )}
              </Heading>
              {meta && <div className='mt-1 text-xs text-zinc-500'>{meta}</div>}
            </div>
          </div>

          {/* Level with the name from sm up; on a phone the row is stacked and
              the actions sit under the name, with no banner to clear. */}
          {actions && (
            <div
              className={cn(
                "flex shrink-0 items-center gap-2",
                large ? "sm:pt-12" : "sm:pt-14",
              )}>
              {actions}
            </div>
          )}

          {large && (
            <div className='flex w-full shrink-0 items-start justify-between gap-3 sm:w-auto sm:justify-start sm:gap-8 sm:pt-12'>
              <CoverStat
                label={t("level")}
                title={t("level_ring", {
                  level,
                  done: onLap,
                  lap: GUILD_LAP_SIZE,
                })}
                footer={
                  // The lap drawn as the same thick, glossy bar the Milestones
                  // goal uses — a hairline read as decoration, not progress.
                  <span className='mt-2 flex items-center gap-2'>
                    <span className='relative block h-3 w-14 overflow-hidden rounded-full bg-zinc-800 sm:w-24'>
                      <span
                        className='absolute inset-y-0 left-0 rounded-full bg-cyan-400 transition-[width] duration-slow ease-out'
                        style={{ width: `${lapPercent}%` }}
                      />
                      {onLap > 0 && (
                        <span
                          aria-hidden
                          className='light-hide absolute left-1.5 top-[3px] h-[3px] rounded-full bg-white/30'
                          style={{ width: `calc(${lapPercent}% - 12px)` }}
                        />
                      )}
                    </span>
                    <span className='hidden text-xs tabular-nums text-zinc-500 sm:inline'>
                      {onLap}/{GUILD_LAP_SIZE}
                    </span>
                  </span>
                }>
                {level}
              </CoverStat>
              {/* The guild's own purse — what its members have put in. */}
              <CoverStat
                label={t("cover.treasury", "Guild Fame")}
                title={t("treasury.title")}>
                <img
                  src='/images/tokens/coin.png'
                  alt=''
                  className='h-[18px] w-[18px] object-contain'
                />
                {treasuryFame.toLocaleString()}
              </CoverStat>
              {/* What I can spend, under the same name the shelf uses for it —
                  the header is on every tab, so it answers "can I take that".
                  The lifetime total is the line under it; the roster tab is
                  where it ranks anybody. */}
              {myHonor && (
                <CoverStat
                  label={t("honor.to_spend")}
                  title={t("cover.your_honor", {
                    earned: myHonor.earned.toLocaleString(),
                    balance: myHonor.balance.toLocaleString(),
                  })}
                  footer={
                    <span className='mt-1 text-xs tabular-nums text-zinc-500'>
                      {t("honor.earned_total", {
                        amount: myHonor.earned.toLocaleString(),
                      })}
                    </span>
                  }>
                  <HonorMark size={18} />
                  <span className='text-purple-300'>
                    {myHonor.balance.toLocaleString()}
                  </span>
                </CoverStat>
              )}
              <CoverStat
                label={t("tabs.members")}
                title={t("seats_taken", {
                  count: guild.memberCount,
                  limit: guild.memberLimit,
                })}>
                {guild.memberCount}
                <span className='text-base font-semibold text-zinc-500'>
                  / {guild.memberLimit}
                </span>
              </CoverStat>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
