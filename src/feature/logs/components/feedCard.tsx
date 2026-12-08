import { buttonVariants } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { formatLogTime } from "feature/logs/utils/formatLogTime";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale } from "lib/i18n/dateLocale";
import { TOUCH_TARGET } from "utils/touchTarget";

/** The shape every card of the feed shares, whatever it reports. */
export const FEED_CARD = "feed-card my-4 rounded-[14px]";

/** A small key inside a feed card: the plain ghost key's face is the card's own shade. */
export const FEED_CARD_KEY = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "bg-zinc-700/60 hover:bg-zinc-700",
);

/** A thing a feed sentence names — what was practiced, bought, passed. */
export const FEED_OBJECT = "font-bold text-white";
export const FEED_OBJECT_LINK = cn(
  TOUCH_TARGET,
  FEED_OBJECT,
  "group/link transition-colors hover:text-cyan-400 hover:underline",
);

/** How long ago a card happened, as every card words it. */
export const FeedTime = ({ at }: { at: string | number | Date }) => {
  const { t } = useTranslation("feed");
  const locale = useDateFnsLocale();

  return (
    <>
      {formatLogTime(new Date(at), new Date(), {
        locale,
        justNow: t("just_now"),
        short: true,
      })}
    </>
  );
};
