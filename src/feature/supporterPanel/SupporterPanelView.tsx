import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import { tabNavItemClass, tabNavListClass } from "components/PageTabs/tabNav";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import { GearBoardTab } from "feature/gearProposals/components/GearBoardTab";
import { GuildFoundingPanel } from "feature/guilds/components/GuildFoundingPanel";
import { RoadmapPerks } from "feature/roadmap/components/RoadmapPerks";
import { ShopWindowBank } from "feature/supporterPanel/components/ShopWindowBank";
import { SkinShopTab } from "feature/supporterPanel/components/SkinShopTab";
import { SupporterInfo } from "feature/supporterPanel/components/SupporterInfo";
import { SupporterPitch } from "feature/supporterPanel/components/SupporterPitch";
import { TokenWalletBar } from "feature/supporterPanel/components/TokenWalletBar";
import { useSupporterRoadmap } from "feature/supporterPanel/hooks/useSupporterRoadmap";
import { SupporterWall } from "feature/supportTeam/components/SupporterWall";
import { useSupportTeam } from "feature/supportTeam/hooks/useSupportTeam";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { Guitar, Heart, Info, Shield, Store } from "lucide-react";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useAppSelector } from "store/hooks";

type SupporterTab = "gear" | "shop" | "guild" | "wall" | "info";

/** Labels are keys in `supporter:panel.tabs`. The shop opens first (owner's call, 2026-12-06). */
const TABS: { id: SupporterTab; icon: typeof Heart }[] = [
  { id: "shop", icon: Store },
  { id: "gear", icon: Guitar },
  { id: "guild", icon: Shield },
  { id: "wall", icon: Heart },
  { id: "info", icon: Info },
];

/** What somebody without the badge can open: the ask, and the shop window. */
const VISITOR_TABS: { id: "support" | "shop"; icon: typeof Heart }[] = [
  { id: "support", icon: Heart },
  { id: "shop", icon: Store },
];

/** A tab somebody linked to — the gear board sends people back to its own. */
const isSupporterTab = (value: unknown): value is SupporterTab =>
  TABS.some((candidate) => candidate.id === value);

/**
 * The supporter panel: one shell, its surfaces and their prices, one wallet.
 *
 * The page wears the same full-bleed banner as Milestones and Arsenal, and the
 * wallet rides in it rather than in a card of its own: every tab here spends
 * the same wallet, so it is drawn once, above all of them.
 */
export const SupporterPanelView = () => {
  const { t } = useTranslation("supporter");
  const router = useRouter();
  const [tab, setTab] = useState<SupporterTab>(() =>
    isSupporterTab(router.query.tab) ? router.query.tab : "shop",
  );

  /**
   * The open tab lives in the URL as well as in state, so a page of its own —
   * writing a gear proposal — can send somebody back to the board they left.
   */
  // Player Roadmaps are a tab of the Roadmaps page now, and the roadmap board
  // of ideas became the feedback board (2026-12-06): old links to either tab
  // land on the page that holds it now.
  const movedTo =
    router.query.tab === "players"
      ? "/ai-coach"
      : router.query.tab === "roadmap"
        ? "/feedback?kind=feedback"
        : null;
  useEffect(() => {
    if (movedTo) void router.replace(movedTo);
  }, [movedTo, router]);

  // A visitor sees two tabs; a link to the shop lands on the window, anything
  // else on the ask. Read from the URL, not the state: the state defaults to
  // the supporter's first tab, the shop, and a visitor's first is the ask.
  const visitorTab = router.query.tab === "shop" ? "shop" : "support";

  /** "support" is a visitor's tab; in state it falls back to the shop, a supporter's first tab. */
  const openTab = (next: SupporterTab | "support") => {
    setTab(next === "support" ? "shop" : next);
    void router.replace(
      { pathname: router.pathname, query: { ...router.query, tab: next } },
      undefined,
      { shallow: true },
    );
  };

  const userAuth = useAppSelector(selectUserAuth);
  const { isSupport, isLoading: isRosterLoading } = useSupportTeam();
  const isSupporter = isSupport(userAuth);

  const { data: board } = useSupporterRoadmap(isSupporter);

  return (
    <div className='flex w-full flex-col'>
      <HeroBanner
        title={t("panel.title")}
        subtitle={t("panel.subtitle")}
        eyebrow={t("panel.eyebrow")}
        eyebrowClassName='text-amber-400/80'
        backgroundContent={<HeroPattern variant='heart' />}
        rightContent={
          isSupporter ? (
            board ? (
              <TokenWalletBar wallet={board.wallet} />
            ) : (
              <Skeleton className='h-[42px] w-[190px] max-w-full rounded-lg' />
            )
          ) : undefined
        }
      />

      {/* Horizontal padding matches the banner's, so the rail and every tab's
          content line up with the title above them. */}
      <div className={cn("flex w-full flex-col gap-6", PAGE_CONTENT)}>
        {isRosterLoading ? (
          // The roster answers "not a supporter" for everyone until it lands,
          // so waiting is what keeps a supporter off the sales pitch.
          <Skeleton variant='block' className='h-72' aria-busy />
        ) : !isSupporter ? (
          // The faces that used to sit under the pitch on their own wall are in
          // the pitch itself now, where they read as part of the ask.
          <>
            <div className={tabNavListClass}>
              {VISITOR_TABS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type='button'
                  onClick={() => openTab(id)}
                  aria-pressed={visitorTab === id}
                  className={tabNavItemClass(visitorTab === id)}>
                  <Icon size={16} className='shrink-0' />
                  {t(`panel.tabs.${id}`)}
                </button>
              ))}
            </div>

            {visitorTab === "support" ? (
              <div className='flex flex-col gap-16'>
                <SupporterPitch />
                {/* What the badge and the tokens bring, drawn rather than
                    listed — the same section the roadmap page shows. */}
                <RoadmapPerks showPanelLink={false} />
              </div>
            ) : (
              // The shop in the window: real shelves and prices, nothing to press.
              <section className='flex flex-col gap-7'>
                <ShopWindowBank />
                <SkinShopTab enabled={false} />
              </section>
            )}
          </>
        ) : (
          <>
            {/* The rail scrolls sideways on a phone rather than wrapping into
                rows of its own. */}
            <div className={tabNavListClass}>
              {TABS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type='button'
                  onClick={() => openTab(id)}
                  aria-pressed={tab === id}
                  className={tabNavItemClass(tab === id)}>
                  <Icon size={16} className='shrink-0' />
                  {t(`panel.tabs.${id}`)}
                </button>
              ))}
            </div>

            {tab === "gear" && <GearBoardTab enabled={isSupporter} />}

            {tab === "shop" && <SkinShopTab enabled={isSupporter} />}

            {tab === "guild" && (
              <GuildFoundingPanel
                wallet={board?.wallet}
                enabled={isSupporter}
              />
            )}

            {tab === "wall" && <SupporterWall />}

            {tab === "info" && <SupporterInfo />}
          </>
        )}
      </div>
    </div>
  );
};
