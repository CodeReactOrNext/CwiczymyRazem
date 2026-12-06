import { cn } from "assets/lib/utils";
import { useAppAudioBridgeStatus } from "hooks/useAppAudioBridgeStatus";
import { useTranslation } from "hooks/useTranslation";

/**
 * One line under a YouTube player, only while the desktop app plays its sound
 * through the ASIO interface (ASIO4ALL holding the outputs): YouTube plays in
 * its own frame, which the bridge can't reach, so it stays silent until the
 * app lets go of the interface. Renders nothing anywhere else.
 */
export function YouTubeBridgeNote({ className }: { className?: string }) {
  const { t } = useTranslation("desktop");
  const status = useAppAudioBridgeStatus();
  if (!status?.active) return null;
  return (
    <p className={cn("text-sm leading-relaxed text-zinc-400", className)}>
      {t("app_audio.youtube", { device: status.deviceName ?? "ASIO" })}
    </p>
  );
}
