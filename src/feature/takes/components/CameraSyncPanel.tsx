import { Button } from "assets/components/ui/button";
import { Slider } from "assets/components/ui/slider";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CalibrationFrame, CalibrationLive, CalibrationResult, CameraCalibration } from "../services/cameraCalibration";
import {
  CALIBRATION_HITS,
  NoGuitarError,
  releaseCalibration,
  startCameraCalibration,
} from "../services/cameraCalibration";
import { useTakeStore } from "../store/takeStore";
import { summarizeDelays } from "../utils/cameraSync";

interface CameraSyncPanelProps {
  /** Mount it only while it shows: every mount is a new measurement. */
  camera: { deviceId: string; label: string };
  /** The measurement was saved. */
  onSaved: () => void;
}

type Phase = "opening" | "hits" | "lineup" | "error";
type SyncError = "no_guitar" | "camera_failed" | "no_hits";

/** The stretch of a hit the line-up shows, ms either side of where its frame was found. */
const VIEW_HALF_MS = 150;
const VIEW_MS = VIEW_HALF_MS * 2;
/** Delays the slider reaches. */
const MIN_DELAY_MS = -50;
const MAX_DELAY_MS = 450;
/** Used when no hit's frame could be found by itself. */
const FALLBACK_DELAY_MS = 120;
const PREVIEW_WIDTH = 768;
const PREVIEW_HEIGHT = 432;

function clampDelay(ms: number) {
  return Math.max(MIN_DELAY_MS, Math.min(MAX_DELAY_MS, Math.round(ms)));
}

/** One kept frame, painted onto a canvas of its own. */
function FrameImage({
  image,
  width,
  height,
  className,
}: {
  image: ImageBitmap;
  width: number;
  height: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    try {
      ctx.drawImage(image, 0, 0, width, height);
    } catch {
      // Released already: the dialog is closing.
    }
  }, [image, width, height]);
  return <canvas ref={ref} width={width} height={height} className={className} aria-hidden />;
}

/** A level bar for the picture or the sound while the hits come in. */
function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className='flex flex-col gap-2'>
      <span className='text-xs text-zinc-400'>{label}</span>
      <div className='h-2 overflow-hidden rounded-full bg-zinc-800'>
        <div
          className='h-full origin-left rounded-full bg-zinc-200 transition-transform duration-75'
          style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, value))})` }}
        />
      </div>
    </div>
  );
}

interface LineUpProps {
  result: CalibrationResult;
  delayMs: number;
  onDelayChange: (ms: number) => void;
  hitIndex: number;
  onHitChange: (index: number) => void;
  onMeasureAgain: () => void;
  onSave: () => void;
}

/** The frames of one hit above its sound; the sound moves with the delay. */
function LineUp({ result, delayMs, onDelayChange, hitIndex, onHitChange, onMeasureAgain, onSave }: LineUpProps) {
  const { t } = useTranslation("session");
  const { hits, envelope, frameMs } = result;
  const hit = hits[Math.min(hitIndex, hits.length - 1)];
  const autoDelays = hits.flatMap((each) => (each.autoDelayMs === null ? [] : [each.autoDelayMs]));
  const summary = summarizeDelays(autoDelays);

  // The view stays put while the delay changes: around where this hit's frame was found.
  const center = hit.onsetMs + (hit.autoDelayMs ?? summary?.delayMs ?? FALLBACK_DELAY_MS);
  const from = center - VIEW_HALF_MS;
  const markerMs = hit.onsetMs + delayMs;
  const toPercent = (wallMs: number) => ((wallMs - from) / VIEW_MS) * 100;

  const frames = hit.frames.filter((frame) => frame.stampMs >= from - frameMs / 2 && frame.stampMs <= from + VIEW_MS);
  const underMarker = hit.frames.reduce<CalibrationFrame | null>(
    (best, frame) =>
      !best || Math.abs(frame.stampMs - markerMs) < Math.abs(best.stampMs - markerMs) ? frame : best,
    null,
  );

  /** The guitar's level across the view, drawn where the delay puts it. */
  const wave = useMemo(() => {
    const peaks = envelope.peaks;
    const binAt = (wallMs: number) => Math.floor(wallMs - envelope.startMs);
    let top = 0;
    for (let ms = hit.onsetMs - 200; ms < hit.onsetMs + 400; ms++) top = Math.max(top, peaks[binAt(ms)] ?? 0);
    let path = "";
    for (let x = 0; x < VIEW_MS; x += 2) {
      const soundMs = from + x - delayMs;
      const level = Math.max(peaks[binAt(soundMs)] ?? 0, peaks[binAt(soundMs + 1)] ?? 0);
      const half = top > 0 ? Math.max(0.6, (level / top) * 28) : 0.6;
      path += `M${x + 1} ${32 - half}V${32 + half}`;
    }
    return path;
  }, [envelope, hit.onsetMs, from, delayMs]);

  const spreadWarning = summary && autoDelays.length > 1 && summary.spreadMs > frameMs * 2.5;
  const frameWidth = (frameMs / VIEW_MS) * 100;

  return (
    <div className='flex flex-col gap-6'>
      <div className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]'>
        <div className='flex min-w-0 flex-col gap-3'>
          <p className='mb-2 text-sm leading-relaxed text-zinc-400'>{t("takes.sync.lineup_hint")}</p>
          <div className='relative h-14'>
            {frames.map((frame) => {
              const isUnder = frame === underMarker;
              const offset = Math.round(frame.stampMs - hit.onsetMs);
              return (
                <button
                  key={frame.stampMs}
                  type='button'
                  onClick={() => onDelayChange(frame.stampMs - hit.onsetMs)}
                  aria-label={t("takes.sync.frame_at", { ms: offset })}
                  title={`${offset} ms`}
                  className={cn(
                    "absolute top-0 h-full overflow-hidden rounded-md p-0.5 transition-colors",
                    isUnder ? "bg-emerald-500/40" : "bg-transparent hover:bg-zinc-700",
                  )}
                  style={{ left: `${toPercent(frame.stampMs) - frameWidth / 2}%`, width: `${frameWidth}%` }}>
                  <FrameImage image={frame.image} width={96} height={54} className='h-full w-full rounded object-cover' />
                </button>
              );
            })}
            <span
              className='pointer-events-none absolute -bottom-2 -top-2 w-0.5 bg-cyan-400'
              style={{ left: `${toPercent(markerMs)}%` }}
            />
          </div>
          <div className='relative h-16 overflow-hidden rounded-lg bg-zinc-950'>
            <svg
              viewBox={`0 0 ${VIEW_MS} 64`}
              preserveAspectRatio='none'
              className='h-full w-full text-zinc-400'
              aria-hidden>
              <path d={wave} stroke='currentColor' strokeWidth={1.5} fill='none' />
            </svg>
            <span
              className='pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400'
              style={{ left: `${toPercent(markerMs)}%` }}
            />
          </div>
          <div className='flex justify-between text-xs text-zinc-400'>
            <span>{t("takes.sync.picture")}</span>
            <span>{t("takes.sync.sound")}</span>
          </div>
          <div className='mt-2 flex flex-wrap items-center gap-3'>
            <Button
              type='button'
              variant='secondary'
              size='icon'
              onClick={() => onDelayChange(delayMs - frameMs)}
              aria-label={t("takes.sync.frame_back")}>
              <ChevronLeft />
            </Button>
            <Slider
              min={MIN_DELAY_MS}
              max={MAX_DELAY_MS}
              step={1}
              value={[delayMs]}
              onValueChange={([value]) => onDelayChange(value)}
              aria-label={t("takes.camera.delay")}
              className='min-w-[160px] flex-1 cursor-pointer [&_[role=slider]]:border-white/60 [&_[role=slider]]:bg-white'
            />
            <Button
              type='button'
              variant='secondary'
              size='icon'
              onClick={() => onDelayChange(delayMs + frameMs)}
              aria-label={t("takes.sync.frame_forward")}>
              <ChevronRight />
            </Button>
            {summary && (
              <Button type='button' variant='secondary' onClick={() => onDelayChange(summary.delayMs)}>
                {t("takes.sync.auto")}
              </Button>
            )}
          </div>
        </div>

        <div className='flex flex-col gap-4'>
          <div className='flex flex-col gap-1'>
            <span className='text-xs text-zinc-400'>{t("takes.camera.delay")}</span>
            <span className='font-teko text-5xl font-semibold leading-none tabular-nums'>{delayMs} ms</span>
          </div>
          <div className='overflow-hidden rounded-xl bg-zinc-950'>
            {underMarker ? (
              <FrameImage
                image={underMarker.image}
                width={PREVIEW_WIDTH}
                height={PREVIEW_HEIGHT}
                className='aspect-video h-auto w-full'
              />
            ) : (
              <div className='aspect-video w-full' />
            )}
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {hits.map((each, index) => (
              <button
                key={each.onsetMs}
                type='button'
                onClick={() => onHitChange(index)}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors",
                  index === hitIndex
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700",
                )}>
                {index === hitIndex && <span className='h-1.5 w-1.5 rounded-full bg-emerald-400' />}
                {t("takes.sync.hit", { n: index + 1 })}
                <span className='font-normal tabular-nums text-zinc-400'>
                  {each.autoDelayMs === null ? "?" : `${each.autoDelayMs}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {spreadWarning && (
        <p className='rounded-lg bg-amber-500/10 px-4 py-3 text-sm text-amber-400'>{t("takes.sync.spread")}</p>
      )}

      <div className='flex flex-wrap justify-between gap-3'>
        <Button type='button' variant='secondary' size='lg' onClick={onMeasureAgain}>
          {t("takes.sync.again")}
        </Button>
        <Button type='button' size='lg' className='min-w-40' onClick={onSave}>
          {t("takes.sync.save")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Measures how late a camera runs behind the guitar: four hits on muted
 * strings, found in the sound and in the picture, then a line-up the player
 * can check by eye — the frame under the sound's attack should be the one
 * where the pick hits — and correct by clicking the right frame or moving the
 * sound. Saved per camera, for the mode it was measured in.
 *
 * Shown inside the Record window in place of the take's setup.
 */
export function CameraSyncPanel({ camera, onSaved }: CameraSyncPanelProps) {
  const { t } = useTranslation("session");
  const setCameraSync = useTakeStore((state) => state.setCameraSync);

  const [phase, setPhase] = useState<Phase>("opening");
  const [error, setError] = useState<SyncError | null>(null);
  const [live, setLive] = useState<CalibrationLive>({ hits: 0, level: 0, motion: 0 });
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const [delayMs, setDelayMs] = useState(FALLBACK_DELAY_MS);
  const [hitIndex, setHitIndex] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const calibrationRef = useRef<CameraCalibration | null>(null);
  const resultRef = useRef<CalibrationResult | null>(null);
  const runRef = useRef(0);

  const keepResult = useCallback((next: CalibrationResult | null) => {
    releaseCalibration(resultRef.current);
    resultRef.current = next;
    setResult(next);
  }, []);

  const finishMeasuring = useCallback(
    async (calibration: CameraCalibration, run: number) => {
      const measured = await calibration.finish();
      if (runRef.current !== run) {
        releaseCalibration(measured);
        return;
      }
      calibrationRef.current = null;
      setStream(null);
      if (measured.hits.length === 0) {
        releaseCalibration(measured);
        setError("no_hits");
        setPhase("error");
        return;
      }
      const delays = measured.hits.flatMap((hit) => (hit.autoDelayMs === null ? [] : [hit.autoDelayMs]));
      const delay = summarizeDelays(delays)?.delayMs ?? FALLBACK_DELAY_MS;
      // Open on the hit that agrees with the rest best.
      let closest = 0;
      measured.hits.forEach((hit, index) => {
        const off = Math.abs((hit.autoDelayMs ?? Infinity) - delay);
        if (off < Math.abs((measured.hits[closest].autoDelayMs ?? Infinity) - delay)) closest = index;
      });
      keepResult(measured);
      setDelayMs(clampDelay(delay));
      setHitIndex(closest);
      setPhase("lineup");
    },
    [keepResult],
  );

  /** Opens the camera and the guitar and waits for the hits. Sets state only once something has come back. */
  const begin = useCallback(
    (run: number) => {
      startCameraCalibration(camera.deviceId)
        .then(async (calibration) => {
          if (runRef.current !== run) {
            calibration.cancel();
            return;
          }
          calibrationRef.current = calibration;
          setStream(calibration.stream);
          setPhase("hits");
          await calibration.done;
          if (runRef.current !== run || calibrationRef.current !== calibration) return;
          await finishMeasuring(calibration, run);
        })
        .catch((caught: unknown) => {
          if (runRef.current !== run) return;
          calibrationRef.current = null;
          setStream(null);
          setError(caught instanceof NoGuitarError ? "no_guitar" : "camera_failed");
          setPhase("error");
        });
    },
    [camera.deviceId, finishMeasuring],
  );

  // Mounted only while open: it measures from the start, and throws away whatever was going on when it closes.
  useEffect(() => {
    runRef.current += 1;
    begin(runRef.current);
    return () => {
      runRef.current += 1;
      calibrationRef.current?.cancel();
      calibrationRef.current = null;
      releaseCalibration(resultRef.current);
      resultRef.current = null;
    };
  }, [begin]);

  const measureAgain = () => {
    runRef.current += 1;
    calibrationRef.current?.cancel();
    calibrationRef.current = null;
    setStream(null);
    keepResult(null);
    setError(null);
    setLive({ hits: 0, level: 0, motion: 0 });
    setPhase("opening");
    begin(runRef.current);
  };

  // The meters, while the hits come in.
  useEffect(() => {
    if (phase !== "hits") return undefined;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 50) return;
      last = now;
      const calibration = calibrationRef.current;
      if (calibration) setLive(calibration.live());
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  const previewRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = previewRef.current;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => {});
  }, [stream, phase]);

  const handleDone = () => {
    const calibration = calibrationRef.current;
    if (calibration) void finishMeasuring(calibration, runRef.current);
  };

  const handleSave = () => {
    if (!result) return;
    setCameraSync(camera.label, {
      delayMs: delayMs,
      width: result.mode.width,
      height: result.mode.height,
      fps: result.mode.fps,
      measuredAt: Date.now(),
    });
    onSaved();
  };

  return (
    <div className='flex flex-col gap-6'>
      {phase === "opening" && (
        <div className='flex aspect-video max-h-[480px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 text-sm text-zinc-400'>
          <Loader2 className='h-4 w-4 animate-spin' />
          {t("takes.sync.starting")}
        </div>
      )}

      {phase === "hits" && (
        <div className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]'>
          <div className='relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-950'>
            <video ref={previewRef} muted playsInline className='h-full w-full object-cover' />
            <div className='absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-xl bg-zinc-950/70 px-4 py-3'>
              <div className='flex gap-2'>
                {Array.from({ length: CALIBRATION_HITS }, (_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "h-4 w-4 rounded-full transition-colors",
                      index < live.hits ? "bg-emerald-400" : "bg-zinc-700",
                    )}
                  />
                ))}
              </div>
              <span className='text-sm font-semibold tabular-nums text-zinc-200'>
                {t("takes.sync.hits_count", { count: live.hits })}
              </span>
            </div>
          </div>
          <div className='flex flex-col gap-7 pt-1'>
            <p className='text-[15px] leading-relaxed text-zinc-200'>{t("takes.sync.hits_hint")}</p>
            <Meter label={t("takes.sync.picture")} value={live.motion} />
            <Meter label={t("takes.sync.sound")} value={live.level} />
            <Button
              type='button'
              variant='secondary'
              size='lg'
              className='mt-auto'
              disabled={live.hits === 0}
              onClick={handleDone}>
              {t("takes.sync.done")}
            </Button>
          </div>
        </div>
      )}

      {phase === "lineup" && result && (
        <LineUp
          result={result}
          delayMs={delayMs}
          onDelayChange={(ms) => setDelayMs(clampDelay(ms))}
          hitIndex={hitIndex}
          onHitChange={setHitIndex}
          onMeasureAgain={measureAgain}
          onSave={handleSave}
        />
      )}

      {phase === "error" && error && (
        <div className='flex flex-col gap-5'>
          <p className='rounded-lg bg-amber-500/10 px-4 py-3 text-sm text-amber-400'>{t(`takes.sync.error.${error}`)}</p>
          <div className='flex justify-end'>
            <Button type='button' variant='secondary' onClick={measureAgain}>
              {t("takes.sync.again")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
