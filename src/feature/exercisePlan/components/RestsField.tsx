import { Switch } from "assets/components/ui/switch";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import type { RestSetting } from "feature/exercisePlan/types/exercise.types";
import { countRounds, DEFAULT_RESTS, formatClock, PLAY_SECONDS, REST_SECONDS } from "feature/exercisePlan/utils/rests";
import { useTranslation } from "hooks/useTranslation";

interface RestsFieldProps {
  value: RestSetting | null;
  onChange: (value: RestSetting | null) => void;
  /** How long the exercise runs, to show what the rounds come to. */
  minutes: number | null;
}

const asOptions = (seconds: number[]) =>
  seconds.map((value) => ({ value: String(value), label: formatClock(value) }));

/**
 * Playing and resting in turns: the switch, then how long each lasts, and the
 * exercise drawn out as it will go. Shared by the plan builder's time dialog
 * and the session's own.
 */
export const RestsField = ({ value, onChange, minutes }: RestsFieldProps) => {
  const { t } = useTranslation("plans");
  const rounds = value && minutes ? countRounds(value.playSeconds, minutes * 60) : 1;
  const restSeconds = value ? (rounds - 1) * value.restSeconds : 0;

  return (
    <div className='space-y-4'>
      <div className='flex items-center justify-between gap-4'>
        <label htmlFor='rests-switch' className='min-w-0 cursor-pointer'>
          <span className='block text-sm font-semibold text-zinc-200'>{t("rests.title")}</span>
          <span className='mt-0.5 block text-xs text-zinc-400'>{t("rests.hint")}</span>
        </label>
        <Switch
          id='rests-switch'
          tone='emerald'
          aria-label={t("rests.title")}
          checked={!!value}
          onChange={() => onChange(value ? null : DEFAULT_RESTS)}
        />
      </div>

      {value && (
        <div className='space-y-4 rounded-lg bg-zinc-900/60 p-4'>
          <div className='grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3'>
            <span className='text-sm text-zinc-400'>{t("rests.play")}</span>
            <SegmentedControl
              label={t("rests.play")}
              options={asOptions(PLAY_SECONDS)}
              selected={[String(value.playSeconds)]}
              onSelect={(seconds) => onChange({ ...value, playSeconds: Number(seconds) })}
            />
            <span className='text-sm text-zinc-400'>{t("rests.rest")}</span>
            <SegmentedControl
              label={t("rests.rest")}
              options={asOptions(REST_SECONDS)}
              selected={[String(value.restSeconds)]}
              onSelect={(seconds) => onChange({ ...value, restSeconds: Number(seconds) })}
            />
          </div>

          {minutes !== null && (
            <div className='space-y-2'>
              <div aria-hidden className='flex h-3 gap-0.5 overflow-hidden rounded-full'>
                {Array.from({ length: rounds }, (_, i) => {
                  const played = i < rounds - 1 ? value.playSeconds : minutes * 60 - i * value.playSeconds;
                  return (
                    <span key={i} className='contents'>
                      <span className='bg-emerald-500' style={{ flexGrow: played }} />
                      {i < rounds - 1 && <span className='bg-zinc-700' style={{ flexGrow: value.restSeconds }} />}
                    </span>
                  );
                })}
              </div>
              <p className='text-xs tabular-nums text-zinc-400'>
                {rounds === 1
                  ? t("rests.too_short")
                  : t("rests.total", { play: formatClock(minutes * 60), rest: formatClock(restSeconds) })}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
