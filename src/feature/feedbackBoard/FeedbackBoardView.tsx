import { Button } from "assets/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "assets/components/ui/select";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import { LoadingSwap } from "components/LoadingSwap/LoadingSwap";
import { PAGE_CONTENT } from "components/PageShell/PageShell";
import { SearchInput } from "components/SearchInput/SearchInput";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import { KIND_ICON } from "feature/feedbackBoard/components/FeedbackBits";
import { FeedbackThreadPanel } from "feature/feedbackBoard/components/FeedbackThreadPanel";
import { FeedbackThreadRow } from "feature/feedbackBoard/components/FeedbackThreadRow";
import { useFeedbackBoard } from "feature/feedbackBoard/hooks/useFeedbackBoard";
import {
  FEEDBACK_KINDS,
  type FeedbackThreadSummary,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import type {
  FeedbackBoardState,
  FeedbackKindFilter,
} from "feature/feedbackBoard/utils/feedbackQuery";
import {
  readBoardQuery,
  writeBoardQuery,
} from "feature/feedbackBoard/utils/feedbackQuery";
import {
  FEEDBACK_SORTS,
  type FeedbackSort,
  isFeedbackSort,
  rankFeedbackThreads,
} from "feature/feedbackBoard/utils/feedbackSort";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useMediaQuery } from "hooks/useMediaQuery";
import { useTranslation } from "hooks/useTranslation";
import {
  ArrowUpDown,
  CircleCheck,
  CircleDot,
  Plus,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppSelector } from "store/hooks";

/** Room for the list and a thread side by side; below it a thread is a page of its own. */
const SPLIT_QUERY = "(min-width: 1280px)";

const ListSkeleton = () => (
  <div className='flex flex-col gap-2' aria-busy='true'>
    {Array.from({ length: 6 }, (_, index) => (
      <Skeleton key={index} variant='block' className='h-[76px]' />
    ))}
  </div>
);

const SortSelect = ({
  value,
  onChange,
}: {
  value: FeedbackSort;
  onChange: (sort: FeedbackSort) => void;
}) => {
  const { t } = useTranslation("feedback");
  return (
    <Select
      value={value}
      onValueChange={(next) => isFeedbackSort(next) && onChange(next)}>
      <SelectTrigger
        aria-label={t("board.sort.label")}
        className='h-10 w-full gap-2 px-3 text-sm font-semibold text-zinc-200 sm:w-48'>
        <span className='flex items-center text-zinc-500'>
          <ArrowUpDown size={14} aria-hidden />
        </span>
        <SelectValue>{t(`board.sort.${value}`)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {FEEDBACK_SORTS.map((sort) => (
          <SelectItem key={sort} value={sort}>
            {t(`board.sort.${sort}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

/**
 * Each thread's place in the list, settled until the order or the set of
 * threads changes, not on every count: a like given from the list must not
 * send its row somewhere else under the pointer.
 */
const useSettledRank = (
  threads: FeedbackThreadSummary[],
  sort: FeedbackSort,
): Map<number, number> => {
  const key = `${sort}:${threads.map((thread) => thread.number).join(",")}`;
  const [settled, setSettled] = useState(() => ({
    key,
    rank: rankFeedbackThreads(threads, sort),
  }));
  if (settled.key === key) return settled.rank;
  const next = { key, rank: rankFeedbackThreads(threads, sort) };
  setSettled(next);
  return next.rank;
};

/**
 * /feedback — the board: every bug report, question and idea, open or closed,
 * filed by players and answered in the open. GitHub Issues is the model: two
 * states, a label each, a thumbs-up to say "me too". On a wide screen a thread
 * opens beside the list, as in GitLab, so reading ten of them is ten clicks.
 */
export const FeedbackBoardView = () => {
  const { t } = useTranslation("feedback");
  const router = useRouter();
  const userAuth = useAppSelector(selectUserAuth);

  // State, label and the open thread live in the URL, so a reload or coming
  // back from a thread's page lands on the same view.
  const view = readBoardQuery(router.query);
  const { status, kind, sort, mine, thread: selected } = view;
  const [search, setSearch] = useState("");
  const canSplit = useMediaQuery(SPLIT_QUERY);
  const isSplit = canSplit && selected !== null;

  const {
    data: board,
    isLoading,
    isFetching,
  } = useFeedbackBoard(status, !!userAuth);

  const setQuery = (next: Partial<FeedbackBoardState>) => {
    const query = writeBoardQuery({ ...view, ...next });
    void router.replace({ pathname: router.pathname, query }, undefined, {
      shallow: true,
    });
  };

  // A link to the split view opened on a phone, or a window made too narrow for
  // it. Asks the window itself: during hydration the hook still says "narrow".
  useEffect(() => {
    if (selected === null || window.matchMedia(SPLIT_QUERY).matches) return;
    void router.replace(`/feedback/${selected}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the router object changes on every navigation
  }, [selected, canSplit]);

  // Opening and closing the panel changes the list's width and with it every
  // row's height. Keep the row it was about on screen either way.
  const listRef = useRef<HTMLDivElement>(null);
  const lastSelected = useRef<number | null>(null);
  const hasBoard = !!board;
  useLayoutEffect(() => {
    const number = selected ?? lastSelected.current;
    lastSelected.current = selected;
    if (number === null) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-thread="${number}"]`,
    );
    row?.scrollIntoView({ block: "nearest" });
    // The close button is gone, so the keyboard goes back to the list.
    if (selected === null) {
      row?.querySelector("a")?.focus({ preventScroll: true });
    }
  }, [selected, isSplit, hasBoard]);

  const allThreads = useMemo(() => board?.threads ?? [], [board]);
  // Each control counts what it would leave on the list with the other one as it is.
  const kindCounts = useMemo(() => {
    const counts: Record<FeedbackKindFilter, number> = {
      all: 0,
      bug: 0,
      question: 0,
      feedback: 0,
    };
    for (const thread of allThreads) {
      if (mine && thread.author.uid !== userAuth) continue;
      counts.all += 1;
      counts[thread.kind] += 1;
    }
    return counts;
  }, [allThreads, mine, userAuth]);

  const authorCounts = useMemo(() => {
    const ofKind = allThreads.filter(
      (thread) => kind === "all" || thread.kind === kind,
    );
    return {
      everyone: ofKind.length,
      mine: ofKind.filter((thread) => thread.author.uid === userAuth).length,
    };
  }, [allThreads, kind, userAuth]);

  const rank = useSettledRank(allThreads, sort);

  const threads = useMemo(() => {
    const term = search.trim().toLowerCase().replace(/^#/, "");
    return allThreads
      .filter((thread) => kind === "all" || thread.kind === kind)
      .filter((thread) => !mine || thread.author.uid === userAuth)
      .filter(
        (thread) =>
          !term ||
          thread.title.toLowerCase().includes(term) ||
          String(thread.number) === term,
      )
      .sort((a, b) => (rank.get(a.number) ?? 0) - (rank.get(b.number) ?? 0));
  }, [allThreads, kind, mine, userAuth, search, rank]);

  const isFiltered = !!search || kind !== "all" || mine;

  const newHref =
    kind === "all" ? "/feedback/new" : `/feedback/new?kind=${kind}`;

  return (
    <div className='flex w-full flex-col'>
      <HeroBanner
        eyebrow={t("board.eyebrow")}
        eyebrowClassName='text-cyan-400/80'
        title={t("board.title")}
        subtitle={t("board.subtitle")}
        backgroundContent={<HeroPattern variant='community' />}
        rightContent={
          <Button asChild size='lg'>
            <Link href={newHref}>
              <Plus />
              {t("board.new_thread")}
            </Link>
          </Button>
        }
      />

      <div className={cn("flex w-full flex-col gap-6", PAGE_CONTENT)}>
        <div className='flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between'>
          <div className='flex flex-wrap items-center gap-3'>
            <SegmentedControl
              label={t("board.filters.status")}
              selected={[status]}
              onSelect={(next) => setQuery({ status: next })}
              isLoading={isFetching && !isLoading}
              options={[
                {
                  value: "open",
                  label: t("board.status.open"),
                  icon: <CircleDot className='h-3.5 w-3.5' aria-hidden />,
                  count: board?.counts.open,
                },
                {
                  value: "closed",
                  label: t("board.status.closed"),
                  icon: <CircleCheck className='h-3.5 w-3.5' aria-hidden />,
                  count: board?.counts.closed,
                },
              ]}
            />
            <SegmentedControl
              label={t("board.filters.kind")}
              selected={[kind]}
              onSelect={(next) => setQuery({ kind: next })}
              options={[
                {
                  value: "all" as FeedbackKindFilter,
                  label: t("board.filters.all"),
                  count: board ? kindCounts.all : undefined,
                },
                ...FEEDBACK_KINDS.map((value) => {
                  const Icon = KIND_ICON[value];
                  return {
                    value: value as FeedbackKindFilter,
                    label: t(`board.kinds.${value}.plural`),
                    icon: <Icon className='h-3.5 w-3.5' aria-hidden />,
                    count: board ? kindCounts[value] : undefined,
                  };
                }),
              ]}
            />
            <SegmentedControl
              label={t("board.filters.author")}
              selected={[mine ? "mine" : "everyone"]}
              onSelect={(next) => setQuery({ mine: next === "mine" })}
              options={[
                {
                  value: "everyone",
                  label: t("board.filters.everyone"),
                  count: board ? authorCounts.everyone : undefined,
                },
                {
                  value: "mine",
                  label: t("board.filters.mine"),
                  icon: <UserRound className='h-3.5 w-3.5' aria-hidden />,
                  count: board ? authorCounts.mine : undefined,
                },
              ]}
            />
          </div>

          <div className='flex flex-col gap-3 sm:flex-row sm:items-center'>
            <SearchInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClear={() => setSearch("")}
              clearLabel={t("board.clear_search")}
              placeholder={t("board.search")}
              aria-label={t("board.search")}
              containerClassName='sm:w-64'
            />
            <SortSelect
              value={sort}
              onChange={(next) => setQuery({ sort: next })}
            />
          </div>
        </div>

        <div
          className={cn(
            isSplit &&
              "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-6 2xl:gap-8",
          )}>
          <div ref={listRef} className='min-w-0'>
            <LoadingSwap
              isLoading={isLoading || !board}
              skeleton={<ListSkeleton />}>
              {threads.length === 0 ? (
                <EmptyState
                  title={
                    isFiltered
                      ? t("board.empty.filtered_title")
                      : t(`board.empty.${status}_title`)
                  }
                  description={
                    isFiltered
                      ? t("board.empty.filtered_body")
                      : t(`board.empty.${status}_body`)
                  }
                  action={
                    status === "open" ? (
                      <Button asChild>
                        <Link href={newHref}>
                          <Plus />
                          {t("board.new_thread")}
                        </Link>
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className='flex flex-col gap-2'>
                  {threads.map((thread) => (
                    <FeedbackThreadRow
                      key={thread.number}
                      thread={thread}
                      selected={isSplit && thread.number === selected}
                      narrow={isSplit}
                      onSelect={
                        canSplit
                          ? (number) => setQuery({ thread: number })
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}
            </LoadingSwap>
          </div>

          {isSplit && (
            <FeedbackThreadPanel
              number={selected}
              onClose={() => setQuery({ thread: null })}
            />
          )}
        </div>
      </div>
    </div>
  );
};
