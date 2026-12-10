import { Card } from "assets/components/ui/card";
import { Switch } from "assets/components/ui/switch";
import { Kostek } from "components/Mascot/Kostek";
import { SectionHeader } from "components/SectionHeader/SectionHeader";
import { StreakHolidaySettings } from "feature/settings/components/StreakHoliday";
import { firebaseUpdateStreakRestDays } from "feature/settings/services/settings.service";
import {
  selectCurrentUserStats,
  setStreakRestDays,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";
import { hasRestDays } from "utils/gameLogic";

/**
 * Settings → Profile. The streak's rest day (one missed day a week does not
 * break it) is on for everyone; this is the one place to switch it off. The
 * switch flips at once and goes back if the write fails. Below it, holidays:
 * days planned ahead that carry the streak while the player is away.
 */
export const StreakSettings = () => {
  const { t } = useTranslation("settings");
  const dispatch = useAppDispatch();
  const enabled = useAppSelector((state) =>
    hasRestDays(selectCurrentUserStats(state)),
  );

  const toggle = async () => {
    const next = !enabled;
    dispatch(setStreakRestDays(next));
    try {
      await firebaseUpdateStreakRestDays(next);
    } catch {
      dispatch(setStreakRestDays(enabled));
      toast.error(t("streak.error"));
    }
  };

  return (
    <Card>
      <SectionHeader title={t("streak.title")} description={t("streak.subtitle")} />
      <div className='flex flex-col gap-3'>
        <div className='flex items-center justify-between gap-6 rounded-lg bg-zinc-900/40 px-4 py-3'>
          {/* With the rest day on, Kostek shows what it means: kicking back, hands
              behind its head, content — resting, not gone. */}
          <Kostek mood={enabled ? "chill" : "idle"} className='hidden h-14 shrink-0 sm:block' />
          <div className='min-w-0 flex-1'>
            <p className='text-sm font-semibold text-zinc-200'>
              {t("streak.label")}
            </p>
            <p className='mt-1 text-sm text-zinc-400'>
              {t("streak.description")}
            </p>
          </div>
          <Switch
            checked={enabled}
            onChange={toggle}
            aria-label={t("streak.label")}
          />
        </div>
        <StreakHolidaySettings />
      </div>
    </Card>
  );
};
