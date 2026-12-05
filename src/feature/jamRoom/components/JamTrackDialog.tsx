import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { Input } from "assets/components/ui/input";
import { Slider } from "assets/components/ui/slider";
import type { BandStyleId } from "feature/autoBacking/styles";
import { parseTakeLink } from "feature/improv/utils/improvLink";
import { FileAudio, Minus, Monitor, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useJamText } from "../hooks/useJamText";
import type { JamSource, JamTrack, NewJamTrack } from "../types/jam.types";
import { areBarsValid, barChords, clampBpm, MAX_BPM, MIN_BPM, presetInKey } from "../utils/jamChords";
import { ChoiceKey } from "./ChoiceKey";
import { ChordBarsEditor } from "./ChordBarsEditor";

/** Genres first, the electronic bands after — the names say the genre, not the band. */
const STYLE_ORDER: readonly BandStyleId[] = [
  "juke",
  "loft",
  "strut",
  "garage",
  "forge",
  "porch",
  "yard",
  "tide",
  "lofi",
  "ambient",
  "synthwave",
  "house",
  "neon",
  "dark",
];

const DEFAULT_BPM = 90;
const NAME_MAX = 60;

export interface JamTrackSubmit {
  input: NewJamTrack;
  /** A newly picked audio file — saved on this device only. */
  file: File | null;
}

interface JamTrackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Editing this track; a new one when absent. */
  track?: JamTrack | null;
  /** The desktop app: audio files are offered. */
  localAudio: boolean;
  onSubmit: (submit: JamTrackSubmit) => Promise<void>;
}

const Field = ({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) => (
  <div className='space-y-2.5'>
    <label htmlFor={htmlFor} className='block text-xs font-semibold text-zinc-400'>
      {label}
    </label>
    {children}
  </div>
);

const JamTrackForm = ({ track, localAudio, onSubmit, onCancel }: Omit<JamTrackDialogProps, "open" | "onOpenChange"> & { onCancel: () => void }) => {
  const { t, styleName } = useJamText();
  const nameId = useId();
  const linkId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<JamSource>(track?.source ?? "generate");
  const [name, setName] = useState(track?.name ?? "");
  const [style, setStyle] = useState<BandStyleId>(track?.style ?? "juke");
  const [bpm, setBpm] = useState(track?.bpm ?? DEFAULT_BPM);
  const [bars, setBars] = useState<string[]>(
    track?.source === "generate" && track.bars.length ? track.bars : presetInKey("blues", "A"),
  );
  const [link, setLink] = useState(track?.youtubeId ? `https://www.youtube.com/watch?v=${track.youtubeId}` : "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sources: JamSource[] = localAudio || track?.source === "file" ? ["generate", "youtube", "file"] : ["generate", "youtube"];
  const youtubeId = parseTakeLink(link)?.youtubeId ?? null;
  const keepsOldFile = track?.source === "file" && !file;

  const autoName = () => {
    if (source === "generate") return `${styleName(style)} · ${barChords(bars[0] ?? "")[0] ?? ""}`.trim();
    if (source === "file") return (file?.name ?? track?.fileName ?? "").replace(/\.[^.]+$/, "");
    return "YouTube";
  };

  const validationError = (finalName: string) => {
    if (source === "generate" && !areBarsValid(bars)) return t("dialog.error_chords");
    if (source === "youtube" && !youtubeId) return t("dialog.youtube_invalid");
    if (source === "file" && !file && !keepsOldFile) return t("dialog.error_file");
    if (!finalName) return t("dialog.error_name");
    return null;
  };

  const submit = async () => {
    const finalName = (name.trim() || autoName()).slice(0, NAME_MAX);
    const problem = validationError(finalName);
    if (problem) {
      setError(problem);
      return;
    }

    const input: NewJamTrack =
      source === "generate"
        ? { name: finalName, source, bars, style, bpm: clampBpm(bpm) }
        : source === "youtube"
          ? { name: finalName, source, bars: [], youtubeId: youtubeId! }
          : { name: finalName, source, bars: [], fileName: file?.name ?? track?.fileName ?? "" };

    setError(null);
    setSaving(true);
    try {
      await onSubmit({ input, file: source === "file" ? file : null });
    } catch {
      setError(t("dialog.error_save"));
      setSaving(false);
    }
  };

  return (
    <>
      <div className='space-y-6'>
        <Field label={t("dialog.from")}>
          <div className='grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2'>
            {sources.map((value) => (
              <ChoiceKey
                key={value}
                selected={source === value}
                onClick={() => {
                  setSource(value);
                  setError(null);
                }}
                className='h-auto flex-col items-start gap-1 px-3.5 py-3 text-left'>
                <span className='text-sm font-semibold'>{t(`source.${value}`)}</span>
                <span className='text-xs font-normal text-zinc-400'>{t(`dialog.${value}_hint`)}</span>
                {value === "file" && (
                  <span className='flex items-center gap-1 text-[11px] font-normal text-zinc-400'>
                    <Monitor className='h-3 w-3' />
                    {t("dialog.file_desktop")}
                  </span>
                )}
              </ChoiceKey>
            ))}
          </div>
        </Field>

        <Field label={t("dialog.name")} htmlFor={nameId}>
          <Input
            id={nameId}
            value={name}
            maxLength={NAME_MAX}
            placeholder={autoName() || t("dialog.name_placeholder")}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        {source === "generate" && (
          <>
            <Field label={t("dialog.style")}>
              <div className='flex flex-wrap gap-1.5'>
                {STYLE_ORDER.map((value) => (
                  <ChoiceKey key={value} selected={style === value} onClick={() => setStyle(value)}>
                    {styleName(value)}
                  </ChoiceKey>
                ))}
              </div>
            </Field>

            <Field label={t("dialog.tempo")}>
              <div className='flex items-center gap-3'>
                <Button variant='ghost' size='icon' aria-label={t("dialog.slower")} onClick={() => setBpm((value) => clampBpm(value - 1))}>
                  <Minus />
                </Button>
                <Slider
                  className='flex-1'
                  min={MIN_BPM}
                  max={MAX_BPM}
                  step={1}
                  value={[bpm]}
                  aria-label={t("dialog.tempo")}
                  onValueChange={([value]) => setBpm(value)}
                />
                <Button variant='ghost' size='icon' aria-label={t("dialog.faster")} onClick={() => setBpm((value) => clampBpm(value + 1))}>
                  <Plus />
                </Button>
                <span className='w-20 shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-100'>
                  {t("dialog.tempo_value", { bpm })}
                </span>
              </div>
            </Field>

            <ChordBarsEditor bars={bars} onChange={setBars} />
          </>
        )}

        {source === "youtube" && (
          <Field label={t("dialog.youtube_link")} htmlFor={linkId}>
            <Input
              id={linkId}
              value={link}
              inputMode='url'
              placeholder={t("dialog.youtube_placeholder")}
              onChange={(event) => setLink(event.target.value)}
            />
            {link.trim() && !youtubeId && <p className='text-xs text-red-300'>{t("dialog.youtube_invalid")}</p>}
          </Field>
        )}

        {source === "file" && (
          <div className='space-y-2.5'>
            <input
              ref={fileRef}
              type='file'
              accept='audio/*'
              className='hidden'
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <Button variant='ghost' className='w-full' onClick={() => fileRef.current?.click()}>
              <FileAudio />
              <span>{file || keepsOldFile ? t("dialog.file_change") : t("dialog.file_pick")}</span>
            </Button>
            {(file || keepsOldFile) && (
              <p className='truncate text-sm font-medium text-zinc-200'>{file?.name ?? track?.fileName}</p>
            )}
            <p className='text-xs text-zinc-400'>{keepsOldFile ? t("dialog.file_kept") : t("dialog.file_keep")}</p>
          </div>
        )}

        {error && <p className='text-sm text-red-300'>{error}</p>}
      </div>

      <DialogFooter className='gap-2'>
        <Button variant='ghost' onClick={onCancel} disabled={saving}>
          {t("dialog.cancel")}
        </Button>
        <Button onClick={submit} loading={saving}>
          {track ? t("dialog.save") : t("dialog.add")}
        </Button>
      </DialogFooter>
    </>
  );
};

/** Adding or editing a backing track: where it comes from, and for a generated one its band, tempo and chords. */
export const JamTrackDialog = ({ open, onOpenChange, track, localAudio, onSubmit }: JamTrackDialogProps) => {
  const { t } = useJamText();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-2xl sm:overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>{track ? t("dialog.edit_title") : t("dialog.add_title")}</DialogTitle>
          <DialogDescription>{t("dialog.description")}</DialogDescription>
        </DialogHeader>
        <JamTrackForm track={track} localAudio={localAudio} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
};
