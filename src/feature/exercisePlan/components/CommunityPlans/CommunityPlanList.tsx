import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { SearchInput } from "components/SearchInput/SearchInput";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import {
  formatPlanAge,
  localizedText,
} from "feature/exercisePlan/components/CommunityPlans/communityPlanFormat";
import {
  COMMUNITY_ROW_GRID,
  CommunityPlanRow,
  type CommunityPlanRowData,
} from "feature/exercisePlan/components/CommunityPlans/CommunityPlanRow";
import { useLocalizePlan } from "feature/exercisePlan/hooks/useLocalizedExercises";
import type {
  CommunityPlan,
  CommunityPlanSort,
} from "feature/exercisePlan/types/planStats.types";
import { planCreatedMs, sortCommunityPlans } from "feature/exercisePlan/utils/planStats";
import { displayPlanTitle } from "feature/exercisePlan/utils/planTitle";
import { useTranslation } from "hooks/useTranslation";
import { useIntlLocale, useIntlWordLocale } from "lib/i18n/dateLocale";
import { useState } from "react";

const CATEGORY_ORDER = ["technique", "theory", "creativity", "hearing", "mixed"] as const;

interface CommunityPlanListProps {
  plans: CommunityPlan[];
  currentUserId: string | null;
  onPreview: (plan: CommunityPlan) => void;
  onStart: (planId: string) => void;
  loadingPlanId?: string | null;
}

/**
 * The Community tab: every published plan on one ranked list instead of a
 * wall of cards. Popular (most plays, then most views) by default, Top rated
 * and New one switch away; a search and the category filter narrow it.
 */
export const CommunityPlanList = ({
  plans,
  currentUserId,
  onPreview,
  onStart,
  loadingPlanId,
}: CommunityPlanListProps) => {
  const { t } = useTranslation(["practice_hub", "exercises", "common"]);
  const localizePlan = useLocalizePlan();
  const numberLocale = useIntlLocale();
  const wordLocale = useIntlWordLocale();
  // Read once: the ages on the list do not need to tick.
  const [now] = useState(() => Date.now());

  const [sort, setSort] = useState<CommunityPlanSort>("popular");
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");

  const categories = CATEGORY_ORDER.filter((cat) => plans.some((p) => p.category === cat));
  const query = search.trim().toLocaleLowerCase();

  const rows: CommunityPlanRowData[] = sortCommunityPlans(
    plans.filter((plan) => category === "all" || plan.category === category),
    sort,
  )
    .map((plan) => ({
      plan,
      title: displayPlanTitle(localizedText(localizePlan(plan).title)),
      authorName: plan.authorUsername ?? "",
    }))
    .filter(
      ({ title, authorName }) =>
        !query ||
        title.toLocaleLowerCase().includes(query) ||
        authorName.toLocaleLowerCase().includes(query),
    )
    .map((entry, index) => ({
      ...entry,
      place: index + 1,
      isMine: !!currentUserId && entry.plan.userId === currentUserId,
      categoryLabel: t(`exercises:categories.${entry.plan.category}` as never),
      minutes: Math.round(
        entry.plan.exercises.reduce((sum, exercise) => sum + exercise.timeInMinutes, 0),
      ),
      age: formatPlanAge(planCreatedMs(entry.plan), now, wordLocale),
    }));

  return (
    <div className='space-y-6'>
      <div className='flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center'>
        <SearchInput
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onClear={() => setSearch("")}
          clearLabel={t("community_plans.clear_search")}
          placeholder={t("community_plans.search")}
          aria-label={t("community_plans.search")}
          containerClassName='lg:w-64'
        />
        <SegmentedControl<CommunityPlanSort>
          label={t("community_plans.sort")}
          selected={[sort]}
          onSelect={setSort}
          options={[
            { value: "popular", label: t("community_plans.sort_popular") },
            { value: "top", label: t("community_plans.sort_top") },
            { value: "new", label: t("community_plans.sort_new") },
          ]}
        />
        {categories.length > 1 && (
          <SegmentedControl
            label={t("common:filters.category", "Category")}
            selected={[category]}
            onSelect={setCategory}
            options={[
              { value: "all", label: t("common:filters.all", "All"), count: plans.length },
              ...categories.map((cat) => ({
                value: cat as string,
                label: t(`exercises:categories.${cat}` as never),
                count: plans.filter((p) => p.category === cat).length,
              })),
            ]}
          />
        )}
      </div>

      <div className='space-y-2'>
        {/* The column labels, once, over the numbers of every row. */}
        <div
          aria-hidden
          className={cn(
            "hidden gap-4 px-4 text-xs font-semibold text-zinc-400 md:grid",
            COMMUNITY_ROW_GRID,
          )}>
          <span className='text-center'>#</span>
          <span className='hidden lg:block' />
          <span>{t("community_plans.col_plan")}</span>
          <span className='hidden text-right lg:block'>{t("community_plans.col_length")}</span>
          <span className={cn("text-right", sort === "popular" && "text-zinc-100")}>
            {t("community_plans.col_plays")}
          </span>
          <span className={cn("text-right", sort === "top" && "text-zinc-100")}>
            {t("community_plans.col_rating")}
          </span>
          <span />
        </div>

        {rows.length > 0 ? (
          <ol className='flex flex-col gap-1.5'>
            {rows.map((row) => (
              <CommunityPlanRow
                key={row.plan.id}
                row={row}
                sort={sort}
                numberLocale={numberLocale}
                onPreview={() => onPreview(row.plan)}
                onStart={() => onStart(row.plan.id)}
                isLoading={loadingPlanId === row.plan.id}
              />
            ))}
          </ol>
        ) : (
          <p className='rounded-lg bg-zinc-800/40 p-10 text-center text-sm text-zinc-400'>
            {t("community_plans.no_match")}
          </p>
        )}
      </div>
    </div>
  );
};

/** Stands in for the list while the plans load: the toolbar, then rows. */
export const CommunityPlanListSkeleton = () => (
  <div className='space-y-6' aria-busy='true'>
    <Skeleton variant='block' className='h-10 w-full max-w-md' />
    <div className='flex flex-col gap-1.5'>
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} variant='block' className='h-16' />
      ))}
    </div>
  </div>
);
