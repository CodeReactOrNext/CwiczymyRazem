import { useEffect, useRef, useState } from "react";

interface UseExamBackingAudioProps {
  url: string;
  isPlaying: boolean;
  enabled: boolean;
  /** The session metronome's context — the one clock the tab and the matcher follow. */
  audioContext: AudioContext | null | undefined;
  /** When the tab's first beat sounds, on `audioContext`'s clock. */
  audioStartTime: number | null;
}

/** Scheduling a little ahead keeps the start off the render quantum already under way. */
export const EXAM_BACKING_LEAD_SEC = 0.05;

/** The anchor may wobble by this much before the recording is started over. */
const REANCHOR_TOLERANCE_SEC = 0.02;

const BACKING_GAIN = 0.8;

/**
 * Where to start the recording so its second 0 lands on the tab's first beat:
 * at the beat itself when that is still ahead, otherwise a moment from now and
 * that far into the file. Null once the recording is over — it plays once.
 */
export function examBackingStart(
  nowSec: number,
  anchorSec: number,
  durationSec: number,
  leadSec: number = EXAM_BACKING_LEAD_SEC,
): { when: number; offset: number } | null {
  const when = Math.max(anchorSec, nowSec + leadSec);
  const offset = when - anchorSec;
  if (!(durationSec > 0) || offset >= durationSec) return null;
  return { when, offset };
}

/**
 * An exam's recorded backing. It plays in the metronome's own AudioContext,
 * anchored to the tab's first beat, so the music, the board and the matcher
 * share one clock: a context of its own kept its own time, and whenever the
 * metronome's clock lost a little (a stalled audio thread on a phone) the tab
 * fell behind the music for the rest of the exam.
 *
 * The recording plays once. Its length is returned so the tab can end with it.
 */
export function useExamBackingAudio(props: UseExamBackingAudioProps): { durationSec: number | null } {
  const { url, isPlaying, enabled, audioContext, audioStartTime } = props;

  const [encoded, setEncoded] = useState<{ url: string; data: ArrayBuffer } | null>(null);
  const [decoded, setDecoded] = useState<{ url: string; buffer: AudioBuffer } | null>(null);

  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef   = useRef<GainNode | null>(null);
  const playedRef = useRef<{ buffer: AudioBuffer; anchor: number } | null>(null);

  // The file is fetched as soon as the exam opens; decoding waits for the context.
  useEffect(() => {
    if (!enabled || !url) return undefined;
    let cancelled = false;
    fetch(url)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then(data => { if (!cancelled) setEncoded({ url, data }); })
      .catch(e => console.warn("[ExamBacking] load failed:", e));
    return () => { cancelled = true; };
  }, [url, enabled]);

  useEffect(() => {
    if (!encoded || !audioContext || audioContext.state === "closed") return undefined;
    if (decoded?.url === encoded.url) return undefined;
    let cancelled = false;
    // decodeAudioData detaches what it is given, so it gets a copy.
    audioContext.decodeAudioData(encoded.data.slice(0))
      .then(buffer => { if (!cancelled) setDecoded({ url: encoded.url, buffer }); })
      .catch(e => console.warn("[ExamBacking] decode failed:", e));
    return () => { cancelled = true; };
  }, [encoded, decoded, audioContext]);

  const buffer = enabled && decoded?.url === url ? decoded.buffer : null;

  useEffect(() => {
    const stopSource = () => {
      try { sourceRef.current?.stop(); } catch { /* already stopped */ }
      sourceRef.current?.disconnect();
      sourceRef.current = null;
      playedRef.current = null;
    };

    if (!isPlaying || !buffer || !audioContext || audioContext.state === "closed" || audioStartTime == null) {
      stopSource();
      return;
    }

    // The same recording on (nearly) the same anchor is already sounding.
    const played = playedRef.current;
    if (played && played.buffer === buffer && Math.abs(played.anchor - audioStartTime) < REANCHOR_TOLERANCE_SEC) return;
    stopSource();

    const start = examBackingStart(audioContext.currentTime, audioStartTime, buffer.duration);
    if (!start) return;

    if (!gainRef.current || gainRef.current.context !== audioContext) {
      const gain = audioContext.createGain();
      gain.gain.value = BACKING_GAIN;
      gain.connect(audioContext.destination);
      gainRef.current = gain;
    }
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(gainRef.current);
    source.start(start.when, start.offset);
    sourceRef.current = source;
    playedRef.current = { buffer, anchor: audioStartTime };
  }, [isPlaying, buffer, audioContext, audioStartTime]);

  useEffect(() => () => {
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    sourceRef.current?.disconnect();
    gainRef.current?.disconnect();
  }, []);

  return { durationSec: buffer ? buffer.duration : null };
}
