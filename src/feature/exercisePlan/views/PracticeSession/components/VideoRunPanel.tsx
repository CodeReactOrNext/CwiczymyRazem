import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";

import { useStageModeStore } from "../stage/stageModeStore";
import { stageVideoStyle, useStageVideoLayout } from "../stage/stageVideoLayout";
import styles from "./VideoRunPanel.module.css";

interface VideoRunPanelProps {
  /** Stage mode: only the video stays, on the studio's screen. */
  stage: boolean;
  keys: ReactNode;
  guide: ReactNode;
}

/**
 * Under the tab of a session that plays to a video: the keys, then the guide
 * with the small video in the middle. On a low window the video stands beside
 * the keys instead — under them it would slide behind the bottom bar, and
 * YouTube allows nothing in front of its player.
 *
 * The video's place is one element for the whole run. The player is put into it
 * from PracticeSession, and an iframe moved to another parent loads again — the
 * run would lose its music. So stage mode only lays the same element out anew.
 */
export const VideoRunPanel = ({ stage, keys, guide }: VideoRunPanelProps) => {
  const { t } = useTranslation("session");
  const setVideoHost = useStageModeStore((s) => s.setVideoHost);
  const isVideoStarting = useStageModeStore((s) => s.isVideoStarting);
  const layout = useStageVideoLayout(stage);

  return (
    <div className={cn(!stage && styles.panel)}>
      {!stage && (
        <div
          className={cn(
            styles.keys,
            "flex flex-wrap items-center justify-center gap-x-8 gap-y-3 [&>*]:!mb-0",
          )}>
          {keys}
        </div>
      )}
      {!stage && (
        <div className={cn(styles.guide, "space-y-3 text-left")}>
          {guide}
          {isVideoStarting && (
            <p role='status' className='text-sm font-semibold text-zinc-300'>
              {t("tab.video_starting")}
            </p>
          )}
        </div>
      )}
      <div
        key='video'
        ref={setVideoHost}
        data-testid='video-host'
        // On the stage: over the tab's layer and the light rising off it (TablatureSection).
        className={cn("bg-black", layout ? "fixed z-50" : styles.video)}
        style={layout ? stageVideoStyle(layout) : undefined}
      />
    </div>
  );
};
