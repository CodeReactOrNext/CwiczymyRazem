import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { cn } from "assets/lib/utils";
import Avatar from "components/UI/Avatar";
import { useTranslation } from "hooks/useTranslation";
import Link from "next/link";

export interface Voter {
  id: string;
  name: string;
  avatar?: string | null;
}

interface VoterStackProps {
  /** In the order they voted. */
  voters: Voter[];
  /** The signed-in player, listed as "You". */
  currentUserId?: string | null;
  /** How many faces show before the rest fold into "+N". */
  max?: number;
  className?: string;
}

/**
 * Who voted for this: their faces, and on a click the whole list by name, each
 * one leading to the profile. A menu rather than a hover card, so it opens on
 * a phone too.
 */
export const VoterStack = ({
  voters,
  currentUserId,
  max = 3,
  className,
}: VoterStackProps) => {
  const { t } = useTranslation("ui");
  if (voters.length === 0) return null;

  const shown = voters.slice(0, max);
  const overflow = voters.length - shown.length;
  const nameOf = (voter: Voter) =>
    voter.id === currentUserId ? t("voters.you") : voter.name;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type='button'
          aria-label={t("voters.show", { count: voters.length })}
          title={t("voters.title")}
          className={cn(
            "flex min-h-11 shrink-0 items-center -space-x-1.5 rounded-lg px-2 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-white/5",
            className,
          )}>
          {shown.map((voter) => (
            <Avatar
              key={voter.id}
              size='xs'
              name={voter.name}
              avatarURL={voter.avatar || undefined}
              className='flex rounded-full ring-2 ring-zinc-900 [&>span]:h-6 [&>span]:w-6'
            />
          ))}
          {overflow > 0 && (
            <span className='relative z-10 flex h-6 items-center rounded-full bg-zinc-800 px-2 text-[11px] font-bold tabular-nums text-zinc-300 ring-2 ring-zinc-900'>
              +{overflow}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className='max-h-72 w-56 overflow-y-auto'>
        <p className='px-2 py-1.5 text-xs font-medium text-zinc-400'>
          {t("voters.title")}
        </p>
        {voters.map((voter) => (
          <DropdownMenuItem key={voter.id} asChild className='min-h-10'>
            <Link href={`/user/${voter.id}`}>
              <Avatar
                size='2xs'
                name={voter.name}
                avatarURL={voter.avatar || undefined}
                className='flex shrink-0'
              />
              <span translate='no' className='min-w-0 truncate'>
                {nameOf(voter)}
              </span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
