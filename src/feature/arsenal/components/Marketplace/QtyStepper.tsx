import { Button } from "assets/components/ui/button";
import { useTranslation } from "hooks/useTranslation";
import { Minus, Plus } from "lucide-react";

interface QtyStepperProps {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
}

/** Minus, the number, plus — for the part request dialogs. */
export const QtyStepper = ({ value, min = 1, max, onChange }: QtyStepperProps) => {
  const { t } = useTranslation("arsenal");

  return (
    <div className='flex items-center gap-3'>
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label={t("trader.one_fewer")}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus />
      </Button>
      <span className='min-w-[2ch] text-center text-lg font-bold tabular-nums text-zinc-100'>
        {value}
      </span>
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label={t("trader.one_more")}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus />
      </Button>
    </div>
  );
};
