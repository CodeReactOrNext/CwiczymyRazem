import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { useTranslation } from "hooks/useTranslation";
import { Keyboard } from "lucide-react";

const Key = ({ children }: { children: string }) => (
  <kbd className='inline-flex h-[22px] min-w-[22px] items-center justify-center rounded border-b-2 border-black/45 bg-zinc-800 px-1.5 text-[11px] font-semibold text-zinc-200'>
    {children}
  </kbd>
);

const ROWS: { keys: string[]; label: string }[] = [
  { keys: ["space"], label: "k_space" },
  { keys: ["drag"], label: "k_drag" },
  { keys: ["Alt"], label: "k_alt" },
  { keys: ["Shift", "drag"], label: "k_shift" },
  { keys: ["T"], label: "k_t" },
  { keys: ["←", "→"], label: "k_arrows" },
  { keys: ["Delete"], label: "k_delete" },
  { keys: ["wheel"], label: "k_wheel" },
  { keys: ["Ctrl", "Z"], label: "k_undo" },
];

/** What the keyboard and the mouse do in the sync tool. */
export function ShortcutsMenu() {
  const { t } = useTranslation("backing_track");
  const keyName = (key: string) =>
    key === "space" || key === "drag" || key === "wheel"
      ? t(`sync.key_${key}`)
      : key;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant='ghost'>
          <Keyboard />
          {t("sync.shortcuts")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        side='top'
        sideOffset={10}
        className='z-[80] w-[380px] p-4'>
        <div className='mb-3 text-sm font-semibold text-zinc-100'>
          {t("sync.shortcuts")}
        </div>
        <dl className='grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-[13px] text-zinc-400'>
          {ROWS.map((row) => (
            <div key={row.label} className='contents'>
              <dt className='flex justify-end gap-1'>
                {row.keys.map((key) => (
                  <Key key={key}>{keyName(key)}</Key>
                ))}
              </dt>
              <dd>{t(`sync.${row.label}`)}</dd>
            </div>
          ))}
        </dl>
        <p className='mt-4 text-xs leading-relaxed text-zinc-500'>
          {t("sync.keys_foot")}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
