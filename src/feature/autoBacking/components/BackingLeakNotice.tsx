import { Button } from "assets/components/ui/button";
import { usesMicrophone } from "feature/exercisePlan/views/PracticeSession/components/CalibrationWizard/inputSource";
import { useTranslation } from "hooks/useTranslation";
import Image from "next/image";
import { useState } from "react";

import { useAutoBackingStore } from "../store/autoBackingStore";

/**
 * Whether the "your mic can hear the backing" note applies: the backing is
 * about to play, the mic is on, and the guitar comes in through a microphone.
 * An interface takes the guitar's signal by cable and never hears the
 * speakers, so it is left alone — as is everyone who has read the note.
 */
export function useBackingLeakNotice(micOn: boolean): boolean {
  const available = useAutoBackingStore((state) => state.available);
  const enabled = useAutoBackingStore((state) => state.enabled);
  const dismissed = useAutoBackingStore((state) => state.leakNoticeDismissed);
  // Read once: the answer only changes inside the input setup, which the gate isn't open over.
  const [throughMic] = useState(usesMicrophone);
  return micOn && available && enabled && !dismissed && throughMic;
}

/**
 * Shown on the start gate, before the clock runs — it used to be a toast that
 * popped up over the tab the moment the player started playing. One low strip
 * as wide as the mic answers over it: the gate stands in a tab capped at
 * 360 px, and the old card (big picture, four lines) pushed its own keys off
 * the bottom. It says what to do (headphones); what the symptom looks like
 * waits in the title, for a player whose notes are being misread later.
 */
export const BackingLeakNotice = () => {
  const { t } = useTranslation("session");
  const dismiss = useAutoBackingStore((state) => state.dismissLeakNotice);
  const setEnabled = useAutoBackingStore((state) => state.setEnabled);

  return (
    <div
      role='note'
      title={t("auto_backing.leak_notice.body")}
      className='flex w-full max-w-xl items-start gap-3 rounded-xl bg-zinc-900 py-3 pl-2.5 pr-3 text-left shortwide:items-center shortwide:py-2 sm:items-center sm:gap-3.5 sm:py-2.5'>
      <div className='relative h-10 w-14 shrink-0 sm:h-11 sm:w-16'>
        <Image
          src='/images/setup/speaker-into-mic.webp'
          alt=''
          fill
          sizes='64px'
          className='select-none object-contain'
          draggable={false}
        />
      </div>
      <div className='flex min-w-0 flex-1 flex-col gap-2.5 shortwide:flex-row shortwide:items-center sm:flex-row sm:items-center sm:gap-3.5'>
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-semibold text-zinc-100'>
            {t("auto_backing.leak_notice.title")}
          </p>
          <p className='text-xs leading-4 text-zinc-400'>
            {t("auto_backing.leak_notice.body_short")}
          </p>
        </div>
        <div className='flex shrink-0 flex-wrap gap-2'>
          <Button size='sm' variant='ghost' onClick={() => setEnabled(false)}>
            {t("auto_backing.leak_notice.off")}
          </Button>
          {/* A shade lighter than secondary: on the strip's zinc-900 the
              secondary face sat right on the ghost one beside it. */}
          <Button
            size='sm'
            variant='secondary'
            onClick={dismiss}
            className='bg-zinc-700 text-zinc-50 hover:bg-zinc-600'>
            {t("auto_backing.leak_notice.ok")}
          </Button>
        </div>
      </div>
    </div>
  );
};
