import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "assets/components/ui/tabs";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import {
  tabNavFadeClass,
  tabNavListClass,
  tabNavTriggerClass,
} from "components/PageTabs/tabNav";
import { useRailEdges } from "components/PageTabs/useRailEdges";
import { pageTitleClass } from "components/PageTitle/PageTitle";
import Chat from "feature/chat/Chat";
import { guildChatPath } from "feature/chat/services/chatService";
import { GuildBanner } from "feature/guilds/components/GuildBanner";
import { GuildBrowser } from "feature/guilds/components/GuildBrowser";
import { GuildCosmeticsTab } from "feature/guilds/components/GuildCosmeticsTab";
import { GuildCover } from "feature/guilds/components/GuildCover";
import { GuildMembersTab } from "feature/guilds/components/GuildMembersTab";
import { GuildQuestCard } from "feature/guilds/components/GuildQuestCard";
import { GuildQuestsTab } from "feature/guilds/components/GuildQuestsTab";
import { GuildRecordingPanel } from "feature/guilds/components/GuildRecordingPanel";
import { GuildStashTab } from "feature/guilds/components/GuildStashTab";
import { GuildStudioPanel } from "feature/guilds/components/GuildStudioPanel";
import { GuildUpgradesTab } from "feature/guilds/components/GuildUpgradesTab";
import { useGuilds } from "feature/guilds/hooks/useGuilds";
import type { Guild } from "feature/guilds/types/guild.types";
import { previewQuest } from "feature/guilds/utils/guildQuest.utils";
import type { GuildTab } from "feature/guilds/utils/guildTab";
import { parseGuildTab } from "feature/guilds/utils/guildTab";
import { useTranslation } from "hooks/useTranslation";
import type { LucideIcon } from "lucide-react";
import {
  Boxes,
  Coins,
  Lock,
  MessageSquare,
  Mic,
  Music,
  Palette,
  Shield,
  Target,
  Users,
} from "lucide-react";
import { useRouter } from "next/router";

const TABS: {
  id: GuildTab;
  /** Key in the `guilds` namespace. */
  label: string;
  icon: LucideIcon;
  /** Means nothing from outside a guild — worn with a lock until you are in one. */
  needsGuild: boolean;
  /**
   * Nobody else has anything to do there, so it is left out of the strip
   * entirely rather than shown with a lock: a lock says "not yet", and for a
   * member who is not the founder this one never opens.
   */
  foundersOnly?: boolean;
}[] = [
  { id: "browse", label: "tabs.browse", icon: Shield, needsGuild: false },
  { id: "members", label: "tabs.members", icon: Users, needsGuild: true },
  { id: "chat", label: "tabs.chat", icon: MessageSquare, needsGuild: true },
  { id: "stash", label: "tabs.stash", icon: Boxes, needsGuild: true },
  { id: "quests", label: "tabs.quests", icon: Target, needsGuild: true },
  { id: "studio", label: "tabs.studio", icon: Music, needsGuild: true },
  { id: "recording", label: "tabs.recording", icon: Mic, needsGuild: true },
  { id: "upgrades", label: "tabs.upgrades", icon: Coins, needsGuild: true },
  {
    id: "kit",
    label: "tabs.kit",
    icon: Palette,
    needsGuild: true,
    foundersOnly: true,
  },
];

/**
 * The module's own navigation, drawn the way the Arsenal draws its own — one
 * white pill on a dark strip. Two top-level tab bars that disagree read as two
 * different apps.
 */
/** Built once: the same example card every time the quest tab is locked. */
const PREVIEW_QUEST = previewQuest();

/** The tabs that are only open from inside a guild. */
type LockedTab = Exclude<GuildTab, "browse" | "kit">;

/**
 * Shown on the tabs that only mean anything from inside a guild — said as what
 * the tab gives you once you are in one, under the tab's own icon, rather than
 * the same shield and "join a guild first" seven times over.
 *
 * The quest tab, the one most worth wanting, also shows a real quest card: the
 * first quest on the ladder, part-way done, marked as an example and inert.
 */
const NeedsAGuild = ({
  tab,
  onBrowse,
}: {
  tab: LockedTab;
  onBrowse: () => void;
}) => {
  const { t } = useTranslation("guilds");
  const Icon = TABS.find((entry) => entry.id === tab)?.icon ?? Shield;
  const action = (
    <Button type='button' onClick={onBrowse}>
      {t("needs_guild.browse")}
    </Button>
  );

  if (tab !== "quests") {
    return (
      <EmptyState
        icon={<Icon />}
        title={t(`needs_guild.${tab}_title`)}
        description={t(`needs_guild.${tab}`)}
        action={action}
      />
    );
  }

  return (
    <section className='space-y-6 rounded-lg bg-zinc-800/40 p-6 sm:p-8'>
      <div className='max-w-xl space-y-1.5'>
        <h2 className='text-lg font-semibold text-zinc-100'>
          {t("needs_guild.quests_title")}
        </h2>
        <p className='text-sm leading-relaxed text-zinc-400'>
          {t("needs_guild.quests")}
        </p>
      </div>

      {/* One card level on a phone: there the example loses its own surface
          and sits straight on this one. */}
      <div className='space-y-2'>
        <p className='text-xs text-zinc-500'>{t("needs_guild.example")}</p>
        <div
          aria-hidden
          inert
          className='max-sm:[&>article]:bg-transparent max-sm:[&>article]:p-0 pointer-events-none select-none'>
          <GuildQuestCard quest={PREVIEW_QUEST} members={[]} />
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
        {action}
        <span className='text-sm text-zinc-500'>{t("needs_guild.free")}</span>
      </div>
    </section>
  );
};

/**
 * The top of the page for a member: the guild's own card, at full size — its
 * banner across the top, the crest hanging off it, and level, honor and seats
 * as figures beside the name.
 */
const GuildHeader = ({ guild }: { guild: Guild }) => {
  const { t } = useTranslation("guilds");
  return (
    <GuildCover
      guild={guild}
      size='lg'
      className='pb-5 sm:px-6'
      meta={
        <p className='line-clamp-2 text-sm text-zinc-400'>
          {guild.description ||
            t("header.founded_by", { name: guild.founderName })}
        </p>
      }
    />
  );
};

/**
 * The same shape for somebody not in a guild yet, so the page does not change
 * height the moment they join one: a strip in the app's own cyan, and a shield
 * where the crest will go.
 */
const NoGuildHeader = ({ isLoading }: { isLoading: boolean }) => {
  const { t } = useTranslation("guilds");
  return (
    <>
      <GuildBanner
        bannerId='banner:wash'
        hex='#22d3ee'
        className='h-16 sm:h-20'
      />
      <div className='px-5 pb-5 sm:px-6'>
        <div className='-mt-8 flex items-start gap-5 sm:-mt-10'>
          <span className='flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-cyan-400 sm:h-20 sm:w-20'>
            <Shield size={32} />
          </span>
          <div className='min-w-0 flex-1 pt-10 sm:pt-12'>
            <h1 className={pageTitleClass}>{t("tabs.browse")}</h1>
            {isLoading ? (
              <Skeleton className='mt-2 h-4 w-64 max-w-full' />
            ) : (
              <p className='mt-1 text-sm text-zinc-400'>{t("header.intro")}</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export const GuildsView = () => {
  const { t } = useTranslation("guilds");
  // URL-driven (?tab=quests) so links from elsewhere — What Next, notifications —
  // can open the right tab.
  const router = useRouter();
  const tab = parseGuildTab(router.query.tab);
  const setTab = (next: GuildTab) =>
    router.replace({ query: { ...router.query, tab: next } }, undefined, {
      shallow: true,
    });
  const { ref: railRef, edges } = useRailEdges<HTMLDivElement>();
  const { data, isLoading } = useGuilds(true);

  const myGuild = data?.guilds.find((guild) => guild.id === data.myGuildId);

  // The strip a founder sees has one tab more than everybody else's. `active`
  // rather than `tab` is what the strip runs on, so a founder who leaves the
  // guild while standing on the kit lands back on the list instead of on a tab
  // that is no longer drawn.
  const isFounder = data?.isFounder ?? false;
  const tabs = TABS.filter((entry) => !entry.foundersOnly || isFounder);
  const active = tabs.some((entry) => entry.id === tab) ? tab : "browse";

  return (
    <div className={cn("flex flex-col gap-6", PAGE_CONTENT)}>
      <header className='overflow-hidden rounded-lg bg-zinc-800/40'>
        {myGuild ? (
          <GuildHeader guild={myGuild} />
        ) : (
          <NoGuildHeader isLoading={isLoading} />
        )}
      </header>

      <Tabs
        value={active}
        onValueChange={(next) => setTab(next as GuildTab)}
        className='space-y-6'>
        <TabsList
          ref={railRef}
          className={cn(tabNavListClass, tabNavFadeClass(edges))}>
          {tabs.map(({ id, label, icon: Icon, needsGuild }) => {
            const locked = needsGuild && !myGuild;

            return (
              <TabsTrigger
                key={id}
                value={id}
                title={locked ? t("tab_locked", { label: t(label) }) : t(label)}
                className={cn(tabNavTriggerClass, locked && "text-zinc-500")}>
                {locked ? <Lock size={14} /> : <Icon size={16} />}
                {/* On a phone only the open tab carries its label, so all six
                    stay on one strip; from sm up every one is named. */}
                <span className={tab === id ? "inline" : "hidden sm:inline"}>
                  {t(label)}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        <TabsContent value='browse' className='mt-0'>
          <GuildBrowser data={data} isLoading={isLoading} />
        </TabsContent>

        <TabsContent value='members' className='mt-0'>
          {myGuild ? (
            <GuildMembersTab guild={myGuild} board={data?.quests ?? null} />
          ) : (
            <NeedsAGuild tab='members' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='chat' className='mt-0'>
          {myGuild ? (
            // The room is the guild's own subcollection; membership is checked
            // in the security rules against the caller's own guildId. A box of
            // its own height, so the room scrolls inside it and the composer
            // stays on screen instead of the page growing with the talk.
            <div className='h-[75dvh] max-h-[800px] min-h-[420px]'>
              <Chat chatPath={guildChatPath(myGuild.id)} />
            </div>
          ) : (
            <NeedsAGuild tab='chat' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='stash' className='mt-0'>
          {myGuild && data ? (
            <GuildStashTab enabled guild={myGuild} />
          ) : (
            <NeedsAGuild tab='stash' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='quests' className='mt-0'>
          {myGuild && data?.quests ? (
            <GuildQuestsTab board={data.quests} members={myGuild.members} />
          ) : (
            <NeedsAGuild tab='quests' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='studio' className='mt-0'>
          {myGuild ? (
            <GuildStudioPanel />
          ) : (
            <NeedsAGuild tab='studio' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='recording' className='mt-0'>
          {myGuild ? (
            <GuildRecordingPanel onOpenStudio={() => setTab("studio")} />
          ) : (
            <NeedsAGuild tab='recording' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        <TabsContent value='upgrades' className='mt-0'>
          {myGuild && data ? (
            <GuildUpgradesTab
              guild={myGuild}
              board={data.quests}
              fame={data.fame}
              tokensLeft={data.tokensLeft}
            />
          ) : (
            <NeedsAGuild tab='upgrades' onBrowse={() => setTab("browse")} />
          )}
        </TabsContent>

        {/* Only ever mounted for the founder — the tab it belongs to is not on
            anybody else's strip, and the server refuses anybody else anyway. */}
        {myGuild && isFounder && (
          <TabsContent value='kit' className='mt-0'>
            <GuildCosmeticsTab guild={myGuild} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
};
