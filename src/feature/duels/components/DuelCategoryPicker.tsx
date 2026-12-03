import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import type { DuelCategory } from "feature/duels/data/duelCategories";
import {
  DUEL_CATEGORIES,
  duelCategoryNeedsMic,
  isEveryDuelCategory,
} from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import { useTranslation } from "hooks/useTranslation";
import { Mic } from "lucide-react";

interface DuelCategoryPickerProps {
  value: DuelCategory[];
  onChange: (next: DuelCategory[]) => void;
  disabled?: boolean;
}

/**
 * The groups a player will duel in — a key per group, green when picked, the
 * way every picked switch in the app is. A mic on the key marks the groups
 * scored by the mic. The last picked key can't be turned off: a duel needs at
 * least one group to draw from.
 */
export const DuelCategoryPicker = ({
  value,
  onChange,
  disabled = false,
}: DuelCategoryPickerProps) => {
  const { t } = useTranslation("duels");
  const toggle = (category: DuelCategory) => {
    const isOn = value.includes(category);
    if (isOn && value.length === 1) return;
    onChange(
      DUEL_CATEGORIES.filter((each) =>
        each === category ? !isOn : value.includes(each),
      ),
    );
  };

  return (
    <div
      role='group'
      aria-label={t("pick.label")}
      className='flex flex-wrap gap-2'>
      {DUEL_CATEGORIES.map((category) => {
        const isOn = value.includes(category);
        return (
          <button
            key={category}
            type='button'
            aria-pressed={isOn}
            disabled={disabled}
            onClick={() => toggle(category)}
            className={cn(
              PRESSABLE_KEY,
              "flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm transition-colors disabled:opacity-60",
              isOn
                ? "bg-emerald-500/15 font-semibold text-emerald-300"
                : "bg-zinc-800 font-medium text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100",
            )}>
            {duelCategoryNeedsMic(category) && (
              <Mic
                size={14}
                aria-label={t("pick.mic")}
                className='shrink-0 opacity-70'
              />
            )}
            {t(`pool.${category}`)}
          </button>
        );
      })}
    </div>
  );
};

/**
 * "Easy league · Ear · Fretboard" — a pick as one quiet line: the league when
 * there is one, then the groups unless every group is in. Null when there is
 * nothing to say.
 */
export const useDuelPickLine = () => {
  const { t } = useTranslation("duels");
  return (
    categories: readonly DuelCategory[],
    league?: DuelLeague,
  ): string | null => {
    const parts = [
      ...(league ? [t(`league.name.${league}`)] : []),
      ...(isEveryDuelCategory(categories)
        ? []
        : categories.map((category) => t(`pool.${category}`))),
    ];
    return parts.length > 0 ? parts.join(" · ") : null;
  };
};
