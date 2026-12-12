import { PRESSABLE_KEY } from "assets/components/ui/button";
import { DropdownMenuItem } from "assets/components/ui/dropdown-menu";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";

import { StateDot } from "../components/StateDot";
import { OpenAStringIcon } from "./OpenAStringIcon";
import { useStartByNoteSettings } from "./startByNoteStore";

const useSetting = () => {
  const isEnabled = useStartByNoteSettings((s) => s.enabled);
  const setEnabled = useStartByNoteSettings((s) => s.setEnabled);
  return { isEnabled, toggle: () => setEnabled(!isEnabled) };
};

/** The switch in the bar's "…" menu; the menu stays open to show the change. */
export const StartByNoteMenuItem = () => {
  const { t } = useTranslation("session");
  const { isEnabled, toggle } = useSetting();

  return (
    <DropdownMenuItem
      role='menuitemcheckbox'
      aria-checked={isEnabled}
      className='gap-3 py-2.5 font-semibold'
      onSelect={(event) => {
        event.preventDefault();
        toggle();
      }}>
      {/* Wrapped: the item squares its own svg children. */}
      <span className='flex shrink-0'>
        <OpenAStringIcon className='h-3.5 w-6' />
      </span>
      <span className='flex-1'>{t("start_note.setting")}</span>
      <StateDot on={isEnabled} />
    </DropdownMenuItem>
  );
};

/** The same switch as a key, in the phone session's drawer. */
export const StartByNoteToggle = () => {
  const { t } = useTranslation("session");
  const { isEnabled, toggle } = useSetting();

  return (
    <button
      type='button'
      role='switch'
      aria-checked={isEnabled}
      onClick={toggle}
      className={cn(
        PRESSABLE_KEY,
        "flex h-12 w-full items-center justify-between gap-2 rounded-lg px-3.5 transition-colors",
        isEnabled
          ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
          : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100",
      )}>
      <span className='flex items-center gap-2.5'>
        <OpenAStringIcon className='h-3.5 w-6' />
        <span className='text-[13px] font-medium'>{t("start_note.setting")}</span>
      </span>
      <StateDot on={isEnabled} />
    </button>
  );
};
