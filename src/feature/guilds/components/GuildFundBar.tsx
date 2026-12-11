import Avatar from "components/UI/Avatar";
import { SupportToken } from "components/UI/SupportToken/SupportToken";
import {
  GuildSpendPanel,
  PledgeButton,
} from "feature/guilds/components/GuildSpendPanel";
import type { GuildFund, GuildMember } from "feature/guilds/types/guild.types";
import { pledgeOffers } from "feature/guilds/utils/guildUpgrades.utils";
import { useTranslation } from "hooks/useTranslation";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The pot for something the guild is outgrowing, and the way to put into it.
 *
 * One panel for both tracks — seats and shelf rows — because they are the same
 * bargain: a price that climbs with every step, paid by whoever in the room has
 * tokens spare this month. The bar is the point of the whole mechanic. A button
 * that says "buy" asks one member to carry a purchase alone; a bar that says
 * "seven of twelve" asks the guild, and anybody can be the one who finishes it.
 *
 * Amounts are offered rather than typed (see `pledgeOffers`): the largest is
 * what finishes the pot, or the whole wallet when that cannot. The wallet itself
 * is said beside the keys, not left to a tooltip a phone never shows.
 *
 * Drawn as a `GuildSpendPanel`, the same box every other place a guild pays
 * into wears, so an upgrade is recognised as an upgrade wherever it sits.
 */

interface GuildFundBarProps {
  fund: GuildFund;
  icon?: LucideIcon;
  /** What the track is, as the panel's title: "More seats", "Another shelf row". */
  title: ReactNode;
  /** The line under the title on what the next step adds: "Next step: +3 seats". */
  next: string;
  /** Said in place of the bar once the track has nowhere left to go. */
  maxed: string;
  /** The roster, to put names to the pledges. */
  members: GuildMember[];
  tokensLeft: number;
  busy: boolean;
  onPledge: (tokens: number) => void;
  className?: string;
}

/** How many patrons get a chip of their own before the rest are counted. */
const PATRONS_SHOWN = 6;

/**
 * Who has put in, as chips — face, name, and what they gave next to the token
 * it was given in — so the row reads as thanks rather than a list of numbers.
 */
const Patrons = ({
  pledges,
  members,
}: {
  pledges: Record<string, number>;
  members: GuildMember[];
}) => {
  const { t } = useTranslation("guilds");
  const paid = Object.entries(pledges)
    .filter(([, tokens]) => tokens > 0)
    .sort((a, b) => b[1] - a[1]);

  if (paid.length === 0) return null;

  const memberOf = (uid: string) =>
    members.find((member) => member.uid === uid);

  return (
    <ul aria-label={t("fund.paid_by")} className='flex flex-wrap gap-2'>
      {paid.slice(0, PATRONS_SHOWN).map(([uid, tokens]) => {
        const member = memberOf(uid);
        const name = member?.displayName ?? t("fund.member_left");
        return (
          <li
            key={uid}
            className='flex min-w-0 items-center gap-1.5 rounded-full bg-zinc-950/40 py-1 pl-1 pr-2.5 text-xs text-zinc-300'>
            <Avatar
              name={name}
              avatarURL={member?.avatar ?? undefined}
              size='2xs'
              className='shrink-0'
            />
            <span className='max-w-[8rem] truncate'>{name}</span>
            <SupportToken size={12} />
            <span className='font-bold tabular-nums text-zinc-100'>
              {tokens.toLocaleString()}
            </span>
          </li>
        );
      })}
      {paid.length > PATRONS_SHOWN && (
        <li className='flex items-center px-1 text-xs text-zinc-500'>
          {t("fund.and_more", { count: paid.length - PATRONS_SHOWN })}
        </li>
      )}
    </ul>
  );
};

/** What is in the caller's wallet, beside the keys that spend it. */
const Wallet = ({ tokensLeft }: { tokensLeft: number }) => {
  const { t } = useTranslation("guilds");

  if (tokensLeft <= 0) {
    return (
      <p className='flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-500'>
        {t("fund.wallet_empty")}
        <Link
          href='/supporter'
          className='text-cyan-400 underline underline-offset-2 transition-colors hover:text-cyan-300'>
          {t("browser.tokens_where")}
        </Link>
      </p>
    );
  }

  return (
    <p className='flex items-center gap-1.5 text-sm text-zinc-400'>
      <SupportToken size={14} />
      {t("fund.wallet", { count: tokensLeft })}
    </p>
  );
};

export const GuildFundBar = ({
  fund,
  icon,
  title,
  next,
  maxed,
  members,
  tokensLeft,
  busy,
  onPledge,
  className,
}: GuildFundBarProps) => {
  const { t } = useTranslation("guilds");
  if (fund.cost === null) {
    return (
      <GuildSpendPanel
        currency='tokens'
        icon={icon}
        title={title}
        blurb={t("fund.maxed", { maxed })}
        have={fund.pot}
        need={null}
        className={className}>
        <Patrons pledges={fund.pledges} members={members} />
      </GuildSpendPanel>
    );
  }

  const owed = Math.max(0, fund.cost - fund.pot);
  const offers = pledgeOffers(owed, tokensLeft);

  return (
    <GuildSpendPanel
      currency='tokens'
      icon={icon}
      title={title}
      blurb={next}
      have={fund.pot}
      need={fund.cost}
      className={className}>
      <Patrons pledges={fund.pledges} members={members} />

      {/* The keys on the left, the wallet they come out of on the right —
          `ml-auto` so it still lands right when there are no keys at all. */}
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        {offers.length > 0 && (
          <div className='flex flex-wrap items-center gap-2'>
            {offers.map(({ amount, kind }) => (
              <PledgeButton
                key={amount}
                currency='tokens'
                amount={amount}
                finishes={kind === "finish"}
                allIn={kind === "allIn"}
                disabled={busy}
                onClick={() => onPledge(amount)}
              />
            ))}
          </div>
        )}
        <div className={offers.length > 0 ? "ml-auto" : undefined}>
          <Wallet tokensLeft={tokensLeft} />
        </div>
      </div>
    </GuildSpendPanel>
  );
};
