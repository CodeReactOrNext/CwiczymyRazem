import { useQuery } from "@tanstack/react-query";
import { Button, buttonVariants } from "assets/components/ui/button";
import { Slider } from "assets/components/ui/slider";
import { Switch } from "assets/components/ui/switch";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Circle, FlipHorizontal2, ListMusic, Loader2, Minus, Music, Plus, Scan, Video } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { useCameraPreview } from "../hooks/useCameraPreview";
import { listCameras } from "../services/cameraStream";
import { chosenCameraFraming, chosenCameraSync, MAX_TAKE_TRIM_MS, useTakeStore } from "../store/takeStore";
import type { CameraFraming } from "../utils/cameraLayout";
import { FRAME_PLACES, FRAME_SHAPES, FRAME_SHOWS, MAX_CAMERA_ZOOM, planCameraFrame } from "../utils/cameraLayout";
import { findTakeRegion } from "../utils/takeFrame";
import { CameraFramePreview } from "./CameraFramePreview";
import { ChoiceKey, LayoutGlyph, PictureChoice } from "./ChoiceKey";

export const CAMERAS_QUERY_KEY = ["takes", "cameras"] as const;

/** What a take records, as the player picks it: the store keeps it as a mode plus a camera switch. */
type TakeKind = "sound" | "tab" | "camera";

const KINDS: { kind: TakeKind; icon: typeof Music }[] = [
  { kind: "sound", icon: Music },
  { kind: "tab", icon: ListMusic },
  { kind: "camera", icon: Video },
];

const ZOOM_STEP = 0.1;

interface NewTakePaneProps {
  /** The camera has to be measured before it films: opens the measurement in the window. */
  onMeasure: () => void;
  onStart: () => void;
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className='flex flex-col gap-2.5'>
      <span className='text-xs text-zinc-400'>{label}</span>
      {children}
    </div>
  );
}

/** The left side's picture for a take without a camera: what will be in the file. */
function AboutPicture({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className='flex max-w-sm flex-col items-center gap-4 px-6 text-center'>
      <span className='flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-800 text-zinc-300'>{icon}</span>
      <p className='text-sm leading-relaxed text-zinc-400'>{text}</p>
    </div>
  );
}

/**
 * The Record window's setup: what to record, the camera and how it is framed,
 * the layout around it, the sound — with the picture as it will be filmed on
 * the left, live from the camera.
 */
export function NewTakePane({ onMeasure, onStart }: NewTakePaneProps) {
  const { t } = useTranslation("session");
  const mode = useTakeStore((state) => state.mode);
  const setMode = useTakeStore((state) => state.setMode);
  const withCamera = useTakeStore((state) => state.withCamera);
  const setWithCamera = useTakeStore((state) => state.setWithCamera);
  const cameraId = useTakeStore((state) => state.cameraId);
  const cameraLabel = useTakeStore((state) => state.cameraLabel);
  const setCamera = useTakeStore((state) => state.setCamera);
  const layout = useTakeStore((state) => state.layout);
  const setLayout = useTakeStore((state) => state.setLayout);
  const framing = useTakeStore(chosenCameraFraming);
  const setCameraFraming = useTakeStore((state) => state.setCameraFraming);
  const cameraSync = useTakeStore(chosenCameraSync);
  const split = useTakeStore((state) => state.split);
  const setSplit = useTakeStore((state) => state.setSplit);
  const trimMs = useTakeStore((state) => state.trimMs);
  const setTrimMs = useTakeStore((state) => state.setTrimMs);
  const failure = useTakeStore((state) => state.failure);
  const lastSaved = useTakeStore((state) => state.lastSaved);
  const guitar = useTakeStore((state) => state.guitar);

  const kind: TakeKind = mode === "audio" ? "sound" : withCamera ? "camera" : "tab";
  const pickKind = (next: TakeKind) => {
    setMode(next === "sound" ? "audio" : "video");
    if (next !== "sound") setWithCamera(next === "camera");
  };

  // Read once per opening: the tab is on screen or it is not.
  const [hasTab] = useState(() => !!findTakeRegion("board"));

  const cameras = useQuery({
    queryKey: CAMERAS_QUERY_KEY,
    queryFn: listCameras,
    enabled: kind === "camera",
  });

  // A device id can change (another USB port); the camera's name is what the player chose.
  // With none chosen yet, the first one is.
  useEffect(() => {
    const list = cameras.data;
    if (kind !== "camera" || !list || list.length === 0) return;
    if (cameraId && list.some((camera) => camera.deviceId === cameraId)) return;
    setCamera(list.find((camera) => camera.label === cameraLabel) ?? list[0]);
  }, [kind, cameraId, cameraLabel, cameras.data, setCamera]);

  const preview = useCameraPreview(cameraId, kind === "camera");
  const setFraming = (change: Partial<CameraFraming>) => {
    if (cameraLabel) setCameraFraming(cameraLabel, change);
  };
  const zoomBy = (step: number) =>
    setFraming({ zoom: Math.round(Math.max(1, Math.min(MAX_CAMERA_ZOOM, framing.zoom + step)) * 10) / 10 });

  const filmsCamera = kind === "camera" && !!cameraId;
  const needsMeasuring = filmsCamera && !cameraSync;
  const plan = planCameraFrame(layout, hasTab);
  const output =
    kind === "camera"
      ? t("takes.output.camera", { width: plan.width, height: plan.height })
      : kind === "tab"
        ? t("takes.output.tab")
        : t(split ? "takes.output.audio_split" : "takes.output.audio");

  return (
    <div className='flex flex-col gap-6'>
      <div className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]'>
        {/* ── The picture ── */}
        <div className='flex min-w-0 flex-col gap-4'>
          <div className='relative flex h-[300px] items-center justify-center rounded-xl bg-zinc-950 p-2.5 lg:h-[340px]'>
            {kind === "camera" ? (
              <CameraFramePreview
                stream={preview.stream}
                failed={preview.failed || cameras.data?.length === 0}
                layout={layout}
                framing={framing}
                hasTab={hasTab}
                onFramingChange={(next) => setFraming(next)}
              />
            ) : kind === "tab" ? (
              <AboutPicture icon={<ListMusic className='h-6 w-6' />} text={t("takes.about.video")} />
            ) : (
              <AboutPicture icon={<Music className='h-6 w-6' />} text={t("takes.about.audio")} />
            )}
          </div>

          {kind === "camera" && (
            <>
              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  onClick={() => zoomBy(-ZOOM_STEP)}
                  aria-label={t("takes.frame.zoom_out")}>
                  <Minus />
                </Button>
                <Slider
                  min={1}
                  max={MAX_CAMERA_ZOOM}
                  step={0.05}
                  value={[framing.zoom]}
                  onValueChange={([zoom]) => setFraming({ zoom })}
                  aria-label={t("takes.frame.zoom")}
                  className='w-36 cursor-pointer [&_[role=slider]]:border-white/60 [&_[role=slider]]:bg-white'
                />
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  onClick={() => zoomBy(ZOOM_STEP)}
                  aria-label={t("takes.frame.zoom_in")}>
                  <Plus />
                </Button>
                <span className='w-10 text-xs tabular-nums text-zinc-400'>{framing.zoom.toFixed(1)}×</span>
                <ChoiceKey selected={framing.mirror} onClick={() => setFraming({ mirror: !framing.mirror })}>
                  <FlipHorizontal2 className='h-3.5 w-3.5 shrink-0' />
                  {t("takes.frame.mirror")}
                </ChoiceKey>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={() => setFraming({ zoom: 1, x: 0.5, y: 0.5 })}>
                  <Scan />
                  {t("takes.frame.center")}
                </Button>
              </div>

              {hasTab ? (
                <div className='flex flex-wrap gap-x-6 gap-y-4'>
                  <Section label={t("takes.camera.show_label")}>
                    <div className='flex gap-1.5'>
                      {FRAME_SHOWS.map((show) => (
                        <PictureChoice
                          key={show}
                          selected={layout.show === show}
                          onClick={() => setLayout({ show })}
                          picture={<LayoutGlyph of={show} />}
                          label={t(`takes.camera.show.${show}`)}
                          className='h-14 min-w-16 text-[11px]'
                        />
                      ))}
                    </div>
                  </Section>
                  {layout.show !== "none" && (
                    <Section label={t("takes.camera.place_label")}>
                      <div className='flex gap-1.5'>
                        {FRAME_PLACES.map((place) => (
                          <PictureChoice
                            key={place}
                            selected={layout.place === place}
                            onClick={() => setLayout({ place })}
                            picture={<LayoutGlyph of={place} />}
                            label={t(`takes.camera.place.${place}`)}
                            className='h-14 min-w-16 text-[11px]'
                          />
                        ))}
                      </div>
                    </Section>
                  )}
                  <Section label={t("takes.camera.shape_label")}>
                    <div className='flex gap-1.5'>
                      {FRAME_SHAPES.map((shape) => (
                        <PictureChoice
                          key={shape}
                          selected={layout.shape === shape}
                          onClick={() => setLayout({ shape })}
                          picture={<LayoutGlyph of={shape} />}
                          label={t(`takes.camera.shape.${shape}`)}
                          className='h-14 min-w-16 text-[11px]'
                        />
                      ))}
                    </div>
                  </Section>
                </div>
              ) : (
                <div className='flex flex-wrap items-end gap-x-6 gap-y-4'>
                  <Section label={t("takes.camera.shape_label")}>
                    <div className='flex gap-1.5'>
                      {FRAME_SHAPES.map((shape) => (
                        <PictureChoice
                          key={shape}
                          selected={layout.shape === shape}
                          onClick={() => setLayout({ shape })}
                          picture={<LayoutGlyph of={shape} />}
                          label={t(`takes.camera.shape.${shape}`)}
                          className='h-14 min-w-16 text-[11px]'
                        />
                      ))}
                    </div>
                  </Section>
                  <p className='pb-2 text-xs text-zinc-400'>{t("takes.frame.no_tab")}</p>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── The choices ── */}
        <div className='flex min-w-0 flex-col gap-7'>
          <Section label={t("takes.mode_label")}>
            <div className='flex gap-1.5'>
              {KINDS.map(({ kind: each, icon: Icon }) => (
                <PictureChoice
                  key={each}
                  selected={kind === each}
                  onClick={() => pickKind(each)}
                  picture={<Icon className='h-5 w-5' />}
                  label={t(`takes.kind.${each}`)}
                  className='h-[72px] flex-1 text-xs font-semibold'
                />
              ))}
            </div>
          </Section>

          {kind === "camera" && (
            <Section label={t("takes.camera.label")}>
              <div className='flex flex-col gap-1.5'>
                {(cameras.data ?? []).map((camera) => (
                  <ChoiceKey
                    key={camera.deviceId}
                    selected={camera.deviceId === cameraId}
                    onClick={() => setCamera(camera)}>
                    {camera.label}
                  </ChoiceKey>
                ))}
                {cameras.isLoading && (
                  <span className='flex h-9 items-center px-3'>
                    <Loader2 className='h-3.5 w-3.5 animate-spin text-zinc-400' />
                  </span>
                )}
                {cameras.data?.length === 0 && (
                  <span className='text-xs text-amber-400'>{t("takes.camera.none_found")}</span>
                )}
              </div>
              {cameraId && (
                <div className='mt-1 flex min-h-9 items-center justify-between gap-3'>
                  {cameraSync ? (
                    <span className='flex min-w-0 items-center gap-2 text-xs text-zinc-200'>
                      <span className='h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400' />
                      {t("takes.camera.delay")} {cameraSync.delayMs} ms
                      <span className='tabular-nums text-zinc-500'>
                        {cameraSync.height}p{cameraSync.fps}
                      </span>
                    </span>
                  ) : (
                    <span className='text-xs text-amber-400'>{t("takes.camera.not_measured")}</span>
                  )}
                  <Button type='button' variant='ghost' size='sm' onClick={onMeasure}>
                    {t(cameraSync ? "takes.camera.measure_again" : "takes.camera.measure")}
                  </Button>
                </div>
              )}
            </Section>
          )}

          <Section label={t("takes.sound_label")}>
            <div className='flex flex-col gap-2'>
              <label className='flex items-center justify-between gap-3 text-xs text-zinc-200'>
                <span>{t("takes.split")}</span>
                <Switch checked={split} onChange={() => setSplit(!split)} aria-label={t("takes.split")} />
              </label>
              {split && (
                <p className='text-[11px] leading-relaxed text-zinc-400'>
                  {t(`takes.split_hint.${kind === "sound" ? "audio" : "video"}`)}
                </p>
              )}
            </div>
            <div className='mt-2 flex flex-col gap-2'>
              <div className='flex items-center justify-between text-xs'>
                <span className='text-zinc-200'>{t("takes.trim")}</span>
                <span className='tabular-nums text-zinc-400'>
                  {trimMs > 0 ? "+" : ""}
                  {trimMs} ms
                </span>
              </div>
              <Slider
                min={-MAX_TAKE_TRIM_MS}
                max={MAX_TAKE_TRIM_MS}
                step={5}
                value={[trimMs]}
                onValueChange={([value]) => setTrimMs(value)}
                aria-label={t("takes.trim")}
                className={cn(
                  "cursor-pointer",
                  // A correction either side of zero: no filled range to read as "how much".
                  "[&>span:first-child>span]:bg-transparent [&>span:first-child]:bg-white/15",
                  "[&_[role=slider]]:border-white/60 [&_[role=slider]]:bg-white",
                )}
              />
              <p className='text-[11px] leading-relaxed text-zinc-400'>{t("takes.trim_hint")}</p>
            </div>
          </Section>

          {failure && (
            <p className='rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-400'>{t(`takes.failure.${failure}`)}</p>
          )}
          {lastSaved && guitar === "none" && (
            <p className='rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-400'>{t("takes.no_guitar")}</p>
          )}
        </div>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-4'>
        <span className='text-xs text-zinc-500'>{output}</span>
        <button
          type='button'
          onClick={needsMeasuring ? onMeasure : onStart}
          disabled={kind === "camera" && !cameraId}
          className={cn(buttonVariants({ size: "xl" }), "min-w-56")}>
          {!needsMeasuring && <Circle className='fill-red-500 text-red-500' />}
          {t(needsMeasuring ? "takes.camera.measure_first" : "takes.start")}
        </button>
      </div>
    </div>
  );
}
