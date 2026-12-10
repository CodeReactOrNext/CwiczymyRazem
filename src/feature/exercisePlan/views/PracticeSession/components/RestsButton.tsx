import { Button, PRESSABLE_KEY } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { RestsField } from "feature/exercisePlan/components/RestsField";
import { useTranslation } from "hooks/useTranslation";
import { Hourglass } from "lucide-react";
import { useState } from "react";

import { formatClock } from "../../../utils/rests";
import { useRests } from "../contexts/RestsContext";
import { StateDot } from "./StateDot";

/**
 * Plays the exercise in rounds with a rest between them, for a hand that tires.
 * Renders nothing where the session can't stop the run on its own (an exam, a
 * video, a hunt).
 */
export const RestsButton = ({ wide = false }: { wide?: boolean }) => {
  const { t } = useTranslation("session");
  const rests = useRests();
  const [isOpen, setIsOpen] = useState(false);
  if (!rests) return null;

  const { setting, onChange, minutes } = rests;
  const isOn = setting !== null;

  return (
    <>
      <button
        type='button'
        onClick={() => setIsOpen(true)}
        title={t("rests.hint")}
        className={cn(
          PRESSABLE_KEY,
          "flex items-center gap-2 rounded-lg font-medium transition-colors",
          wide ? "h-12 w-full justify-between px-3.5" : "h-9 px-2.5",
          isOn
            ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
            : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100",
        )}>
        <span className='flex items-center gap-2'>
          <Hourglass className='h-4 w-4 shrink-0' />
          <span className='text-[13px] font-medium'>{t("rests.key")}</span>
        </span>
        <span className='flex items-center gap-2'>
          {setting && (
            <span className='text-[13px] font-semibold tabular-nums'>
              {formatClock(setting.playSeconds)} / {formatClock(setting.restSeconds)}
            </span>
          )}
          <StateDot on={isOn} />
        </span>
      </button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        {/* Over the session's full-screen layer, backdrop included. */}
        <DialogContent
          hideCloseButton
          aria-describedby={undefined}
          className='z-[99999999] sm:max-w-sm'
          overlayClassName='z-[99999998]'>
          <DialogTitle className='sr-only'>{t("rests.key")}</DialogTitle>
          <RestsField value={setting} onChange={onChange} minutes={minutes} />
          <Button size='lg' className='mt-2 w-full' onClick={() => setIsOpen(false)}>
            {t("rests.done")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
};
