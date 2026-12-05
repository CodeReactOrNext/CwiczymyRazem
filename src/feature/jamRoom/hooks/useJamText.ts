import type { BandStyleId } from "feature/autoBacking/styles";
import { useTranslation } from "hooks/useTranslation";
import { useMemo } from "react";

import type { JamStep, JamUnit } from "../data/jamChecklist";

/** The checklist's words in the player's language, with the inline English as fallback. */
export const useJamText = () => {
  const { t } = useTranslation("jam");

  return useMemo(
    () => ({
      t,
      stepTitle: (step: JamStep) => t(`steps.${step.id}.title`, step.title),
      stepAbout: (step: JamStep) => t(`steps.${step.id}.about`, step.about),
      stepDoneWhen: (step: JamStep) => t(`steps.${step.id}.done_when`, step.doneWhen),
      unitTitle: (unit: JamUnit) => t(`units.${unit.id}.title`, unit.title),
      unitAbout: (unit: JamUnit) => t(`units.${unit.id}.about`, unit.about),
      styleName: (style: BandStyleId) => t(`styles.${style}`, style),
    }),
    [t],
  );
};
