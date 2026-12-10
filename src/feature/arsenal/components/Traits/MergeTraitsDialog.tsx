import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "assets/components/ui/alert-dialog";
import { cn } from "assets/lib/utils";
import { formatTraitValue, getItemTraits } from "feature/arsenal/data/traits";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import type {
  MergeOffer,
  MergeTraitChoice,
  MergeTraitOption,
  MergeTraitRef,
} from "feature/arsenal/types/arsenal.types";
import { useState } from "react";

const refOf = ({ itemId, trait }: MergeTraitOption): MergeTraitRef => ({
  itemId,
  traitId: trait.id,
});

const isSameRef = (a: MergeTraitRef, b: MergeTraitRef): boolean =>
  a.itemId === b.itemId && a.traitId === b.traitId;

/** What stays if the player just presses Merge: what the best copy has now. */
const defaultPick = ({ options, slots }: MergeTraitChoice): MergeTraitRef[] =>
  options
    .map(refOf)
    .filter(
      (ref, i, refs) => refs.findIndex((r) => r.traitId === ref.traitId) === i,
    )
    .slice(0, slots);

interface MergeTraitsDialogProps {
  itemName: string;
  offer: MergeOffer;
  choice: MergeTraitChoice;
  onConfirm: (keep: MergeTraitRef[]) => void;
  onCancel: () => void;
}

/**
 * Before a merge of two copies that both have traits: which of them the merged
 * copy keeps. The best copy's own are picked to start with, so going straight
 * through loses nothing it had.
 */
export const MergeTraitsDialog = ({
  itemName,
  offer,
  choice,
  onConfirm,
  onCancel,
}: MergeTraitsDialogProps) => {
  const labels = useArsenalLabels();
  const { t } = labels;
  const { options, slots } = choice;
  const [picked, setPicked] = useState(() => defaultPick(choice));

  // A new pick pushes out the same trait off the other copy, then the oldest
  // pick, so with one place to fill this is a plain radio list.
  const toggle = (ref: MergeTraitRef) =>
    setPicked((current) =>
      current.some((r) => isSameRef(r, ref))
        ? slots > 1
          ? current.filter((r) => !isSameRef(r, ref))
          : current
        : [...current.filter((r) => r.traitId !== ref.traitId), ref].slice(
            -slots,
          ),
    );

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}>
      {/* Above the case opening, which is where half of these are asked. */}
      <AlertDialogContent
        overlayClassName='z-[1100]'
        className='z-[1100] flex max-h-[85vh] max-w-md flex-col gap-6'>
        <AlertDialogHeader className='space-y-2'>
          <AlertDialogTitle className='text-lg font-bold text-white'>
            {t("merge_traits.title", { count: slots })}
          </AlertDialogTitle>
          <AlertDialogDescription className='text-sm text-zinc-400'>
            {t("merge_traits.body", { name: itemName, count: slots })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div
          role={slots > 1 ? "group" : "radiogroup"}
          aria-label={t("merge_traits.title", { count: slots })}
          className='flex min-h-0 flex-col gap-2 overflow-y-auto'>
          {options.map((option) => {
            const ref = refOf(option);
            const selected = picked.some((r) => isSameRef(r, ref));
            const [trait] = getItemTraits({ traits: [option.trait] });
            if (!trait) return null;
            return (
              <button
                key={`${ref.itemId}:${ref.traitId}`}
                type='button'
                role={slots > 1 ? "checkbox" : "radio"}
                aria-checked={selected}
                onClick={() => toggle(ref)}
                className={cn(
                  "flex items-center gap-4 rounded-lg px-4 py-3 text-left transition-colors",
                  selected
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "bg-zinc-800/50 text-zinc-200 hover:bg-zinc-800",
                )}>
                <span
                  aria-hidden
                  className={cn(
                    "h-2.5 w-2.5 shrink-0 rounded-full",
                    selected ? "bg-emerald-400" : "bg-zinc-700",
                  )}
                />
                <span className='flex min-w-0 flex-1 flex-col gap-1'>
                  <span className='text-sm font-semibold'>
                    {labels.traitLabel(trait)}
                  </span>
                  <span className='text-xs leading-snug text-zinc-400'>
                    {labels.traitDescription(trait)}
                  </span>
                  <span className='text-xs text-zinc-500'>
                    {ref.itemId === offer.targetId
                      ? t("merge_traits.on_best")
                      : t("merge_traits.on_duplicate")}
                  </span>
                </span>
                <span className='shrink-0 text-sm font-bold tabular-nums text-emerald-300'>
                  {formatTraitValue(trait.value)} Fame/h
                </span>
              </button>
            );
          })}
        </div>

        <AlertDialogFooter className='gap-2 sm:space-x-0'>
          <AlertDialogCancel className='mt-0 sm:flex-1'>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              // Closing would read as a cancel; the merge closes it itself.
              e.preventDefault();
              onConfirm(picked);
            }}
            disabled={picked.length !== slots}
            className='sm:flex-1'>
            {t("stash.menu.merge", { gain: offer.gain })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
