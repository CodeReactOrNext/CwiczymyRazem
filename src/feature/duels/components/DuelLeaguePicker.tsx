import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import { DUEL_LEAGUES } from "feature/duels/data/duelLeagues";
import { useTranslation } from "hooks/useTranslation";

interface DuelLeaguePickerProps {
  value: DuelLeague;
  onChange: (next: DuelLeague) => void;
  disabled?: boolean;
}

/**
 * The player's league — easy, medium or hard — as the app's one switch for a
 * single choice, with a line under it saying what the picked one means: which
 * exercises it draws and who the player will meet.
 */
export const DuelLeaguePicker = ({
  value,
  onChange,
  disabled = false,
}: DuelLeaguePickerProps) => {
  const { t } = useTranslation("duels");
  return (
    <div className='flex flex-col gap-3'>
      <p className='text-sm font-semibold text-zinc-200'>{t("league.label")}</p>
      <SegmentedControl
        label={t("league.label")}
        options={DUEL_LEAGUES.map((league) => ({
          value: league,
          label: t(`league.${league}`),
        }))}
        selected={[value]}
        onSelect={(league) => {
          if (!disabled) onChange(league);
        }}
      />
      <p className='text-sm leading-relaxed text-zinc-400'>
        {t(`league.hint.${value}`)}
      </p>
    </div>
  );
};
