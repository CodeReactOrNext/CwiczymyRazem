import { Button } from "assets/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { Kostek } from "components/Mascot/Kostek";
import type { RoadTone } from "components/RoadPath/RoadPathNode";
import { RoadPathNode } from "components/RoadPath/RoadPathNode";
import { Check, ExternalLink, FileAudio, Play, Square, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { FaYoutube } from "react-icons/fa6";

import { JAM_SOURCES, JAM_STEPS } from "../data/jamChecklist";
import { useJamText } from "../hooks/useJamText";
import { LevelPips } from "./JamStepBubble";

const PAGES = ["level", "play", "ears", "path", "step", "tick"] as const;
type Page = (typeof PAGES)[number];

const noop = () => undefined;

const Stop = ({ tone, children, label }: { tone: RoadTone; children: ReactNode; label: string }) => (
  <RoadPathNode tone={tone} icon={children} title={label} size='sm' halo='none' onClick={noop} />
);

/** A small picture of each page, built from the real pieces of the room. */
const Picture = ({ page }: { page: Page }) => {
  const { t, styleName, stepTitle, stepDoneWhen } = useJamText();

  switch (page) {
    case "level":
      return (
        <div className='flex items-end justify-center gap-6'>
          <Kostek mood='wave' className='h-24' />
          <div className='w-56 space-y-1.5 text-left'>
            {[
              { icon: <span className='text-xs font-bold'>A7</span>, name: `${styleName("juke")} · A7`, meta: t("source.generate") },
              { icon: <FaYoutube className='h-4 w-4' />, name: "Funk jam in E", meta: t("source.youtube") },
              { icon: <FileAudio className='h-4 w-4' />, name: "My loop", meta: t("source.file") },
            ].map((row, i) => (
              <div key={row.name} className={cn("flex items-center gap-2.5 rounded-lg p-2", i === 0 ? "bg-emerald-500/15" : "bg-zinc-800/50")}>
                <span className='flex h-8 w-8 items-center justify-center rounded bg-zinc-800 text-zinc-200'>{row.icon}</span>
                <span className='min-w-0'>
                  <span className='block truncate text-xs font-semibold text-zinc-100'>{row.name}</span>
                  <span className='block text-[11px] text-zinc-400'>{row.meta}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    case "play":
      return (
        <div className='mx-auto w-64 space-y-3 rounded-lg bg-zinc-800/50 p-4 text-left'>
          <p className='text-xs text-zinc-400'>{`${styleName("juke")} · 90 BPM`}</p>
          <p className='text-sm font-bold text-zinc-100'>A7 | D7 | A7 | A7 | D7 …</p>
          <Button size='sm' className='pointer-events-none w-full' tabIndex={-1}>
            <Play />
            <span>{t("track.play")}</span>
          </Button>
        </div>
      );
    case "ears":
      // What the player sees while the band plays: the track and Stop. The
      // chord, the bar and the notes stay unsaid — they are for the ears.
      return (
        <div className='mx-auto w-64 space-y-3 rounded-lg bg-zinc-800/50 p-4 text-left'>
          <div className='flex items-center justify-between gap-3'>
            <p className='text-xs text-zinc-400'>{`${styleName("juke")} · 90 BPM`}</p>
            <Button size='sm' className='pointer-events-none' tabIndex={-1}>
              <Square />
              <span>{t("track.stop")}</span>
            </Button>
          </div>
          <div className='grid grid-cols-3 gap-1.5'>
            {(["chord", "bar", "notes"] as const).map((what) => (
              <span key={what} className='rounded bg-zinc-900 px-2 py-1.5 text-center text-[11px] text-zinc-400'>
                {t(`guide.unsaid.${what}`)}
              </span>
            ))}
          </div>
        </div>
      );
    case "path":
      return (
        <div className='flex items-center justify-center gap-1'>
          {([
            ["done", 5],
            ["done", 6],
            ["current", 9],
            ["open", 11],
          ] as const).map(([tone, id], i) => (
            <div key={id} className='flex flex-col items-center gap-1.5' style={{ transform: `translateY(${[0, -10, -14, -10][i]}px)` }}>
              <Stop tone={tone} label={stepTitle(JAM_STEPS[id])}>
                {tone === "done" ? <Check size={20} strokeWidth={3} /> : <span className='text-base font-bold'>{i + 1}</span>}
              </Stop>
              <LevelPips level={JAM_STEPS[id].level} />
            </div>
          ))}
          <div className='flex flex-col items-center gap-1.5'>
            <Stop tone='locked' label={t("unit.trophy_left", { count: 2 })}>
              <Trophy size={18} />
            </Stop>
            <span className='h-3.5' />
          </div>
        </div>
      );
    case "step": {
      const step = JAM_STEPS[11];
      return (
        <div className='mx-auto w-72 space-y-3 rounded-lg bg-zinc-800/50 p-4 text-left'>
          <p className='text-sm font-bold text-zinc-50'>{stepTitle(step)}</p>
          <div className='rounded-lg bg-zinc-800 px-3 py-2'>
            <p className='text-[11px] font-semibold text-zinc-400'>{t("step.done_when")}</p>
            <p className='text-xs text-zinc-100'>{stepDoneWhen(step)}</p>
          </div>
          <span className='inline-flex items-center gap-1 rounded bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200'>
            {JAM_SOURCES.guitarWorld.label}
            <ExternalLink className='h-3 w-3' />
          </span>
        </div>
      );
    }
    default:
      return (
        <div className='flex items-center justify-center gap-5'>
          <Button size='sm' className='pointer-events-none' tabIndex={-1}>
            <Check />
            <span>{t("step.mark_done")}</span>
          </Button>
          <span aria-hidden className='text-zinc-400'>→</span>
          <Stop tone='done' label={t("step.done")}>
            <Check size={20} strokeWidth={3} />
          </Stop>
          <Stop tone='streak' label={t("unit.trophy_done", { n: 2 })}>
            <Trophy size={18} />
          </Stop>
        </div>
      );
  }
};

interface JamGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** What the Jam Room is and how a track is worked through, one idea a page. */
export const JamGuideDialog = ({ open, onOpenChange }: JamGuideDialogProps) => {
  const { t } = useJamText();
  const [index, setIndex] = useState(0);
  const page = PAGES[index];
  const last = index === PAGES.length - 1;

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setIndex(0);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className='sm:max-w-md'>
        <p className='text-xs font-medium text-zinc-400'>{t("guide.title")}</p>
        <div className='flex h-40 items-center justify-center rounded-lg bg-zinc-900 px-4'>
          <Picture page={page} />
        </div>
        <div className='space-y-2'>
          <DialogTitle className='text-xl font-bold leading-tight text-zinc-50'>{t(`guide.pages.${page}.title`)}</DialogTitle>
          <DialogDescription className='text-sm leading-relaxed text-zinc-300'>{t(`guide.pages.${page}.body`)}</DialogDescription>
        </div>
        <div className='flex items-center justify-between gap-3 pt-2'>
          <div className='flex gap-1.5' aria-label={t("guide.page", { n: index + 1, total: PAGES.length })}>
            {PAGES.map((id, i) => (
              <span key={id} aria-hidden className={cn("h-1.5 rounded-full transition-all", i === index ? "w-5 bg-zinc-100" : "w-1.5 bg-zinc-700")} />
            ))}
          </div>
          <div className='flex gap-2'>
            {index > 0 && (
              <Button variant='ghost' onClick={() => setIndex(index - 1)}>
                {t("guide.back")}
              </Button>
            )}
            <Button onClick={() => (last ? close(false) : setIndex(index + 1))}>{last ? t("guide.done") : t("guide.next")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
