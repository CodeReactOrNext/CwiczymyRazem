import { Button } from "assets/components/ui/button";
import { Switch } from "assets/components/ui/switch";
import { cn } from "assets/lib/utils";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { useJamText } from "../hooks/useJamText";
import type { ChordPresetId, ChordSuffix } from "../utils/jamChords";
import {
  barChords,
  CHORD_PRESETS,
  CHORD_ROOTS,
  CHORD_SUFFIXES,
  joinBar,
  MAX_BARS,
  presetInKey,
  splitChord,
  transposeChord,
} from "../utils/jamChords";
import { ChoiceKey } from "./ChoiceKey";

type Root = (typeof CHORD_ROOTS)[number];

interface ChordBarsEditorProps {
  bars: string[];
  onChange: (bars: string[]) => void;
}

/**
 * Any chords, bar by bar: start from a progression in a key, then tap a bar
 * and pick its root and type. A bar holds one chord or two (two beats each).
 * Changing the key moves every chord with it.
 */
export const ChordBarsEditor = ({ bars, onChange }: ChordBarsEditorProps) => {
  const { t } = useJamText();
  const [key, setKey] = useState<Root>(() => splitChord(barChords(bars[0] ?? "")[0] ?? "")?.root ?? "A");
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const [slot, setSlot] = useState<"0" | "1">("0");

  const bar = selectedBar !== null ? barChords(bars[selectedBar] ?? "") : [];
  const slotIndex = Math.min(Number(slot), Math.max(0, bar.length - 1));
  const chord = splitChord(bar[slotIndex] ?? "") ?? { root: key, suffix: "" as ChordSuffix };

  const setBar = (index: number, chords: string[]) =>
    onChange(bars.map((value, i) => (i === index ? joinBar(chords) : value)));

  const setChord = (change: Partial<{ root: Root; suffix: ChordSuffix }>) => {
    if (selectedBar === null) return;
    const next = { ...chord, ...change };
    setBar(
      selectedBar,
      bar.map((value, i) => (i === slotIndex ? `${next.root}${next.suffix}` : value)),
    );
  };

  const changeKey = (root: Root) => {
    const semitones = CHORD_ROOTS.indexOf(root) - CHORD_ROOTS.indexOf(key);
    setKey(root);
    onChange(bars.map((value) => joinBar(barChords(value).map((symbol) => transposeChord(symbol, semitones)))));
  };

  const loadPreset = (id: ChordPresetId) => {
    onChange(presetInKey(id, key));
    setSelectedBar(null);
  };

  const addBar = () => {
    if (bars.length >= MAX_BARS) return;
    onChange([...bars, bars[bars.length - 1] ?? `${key}`]);
    setSelectedBar(bars.length);
    setSlot("0");
  };

  const removeBar = () => {
    if (selectedBar === null || bars.length <= 1) return;
    onChange(bars.filter((_, i) => i !== selectedBar));
    setSelectedBar(null);
  };

  const toggleSplit = () => {
    if (selectedBar === null) return;
    if (bar.length > 1) {
      setBar(selectedBar, [bar[0]]);
      setSlot("0");
    } else {
      setBar(selectedBar, [bar[0], bar[0]]);
      setSlot("1");
    }
  };

  return (
    <div className='space-y-5'>
      <div className='space-y-2.5'>
        <p className='text-xs font-semibold text-zinc-400'>{t("dialog.start_from")}</p>
        <div className='flex flex-wrap gap-1.5'>
          {CHORD_PRESETS.map((preset) => (
            <Button key={preset.id} variant='ghost' size='sm' onClick={() => loadPreset(preset.id)}>
              {t(`presets.${preset.id}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className='space-y-2.5'>
        <p className='text-xs font-semibold text-zinc-400'>{t("dialog.key")}</p>
        <div className='grid grid-cols-6 gap-1.5 sm:grid-cols-12'>
          {CHORD_ROOTS.map((root) => (
            <ChoiceKey key={root} dot={false} selected={key === root} onClick={() => changeKey(root)} className='px-0'>
              {root}
            </ChoiceKey>
          ))}
        </div>
      </div>

      <div className='space-y-2.5'>
        <div>
          <p className='text-xs font-semibold text-zinc-400'>{t("dialog.chords")}</p>
          <p className='mt-1 text-xs text-zinc-400'>{t("dialog.chords_hint")}</p>
        </div>
        <div className='grid grid-cols-4 gap-1.5'>
          {bars.map((value, index) => {
            const selected = index === selectedBar;
            return (
              <button
                key={index}
                type='button'
                aria-pressed={selected}
                aria-label={t("dialog.bar", { n: index + 1 })}
                onClick={() => {
                  setSelectedBar(selected ? null : index);
                  setSlot("0");
                }}
                className={cn(
                  "flex h-14 flex-col items-start justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  selected ? "bg-emerald-500/15 text-emerald-200" : "bg-zinc-800/70 text-zinc-100 hover:bg-zinc-800",
                )}>
                <span className={cn("text-[11px] tabular-nums", selected ? "text-emerald-300/80" : "text-zinc-400")}>{index + 1}</span>
                <span className='w-full truncate text-sm font-bold'>{barChords(value).join("  ")}</span>
              </button>
            );
          })}
          {bars.length < MAX_BARS && (
            <button
              type='button'
              onClick={addBar}
              aria-label={t("dialog.add_bar")}
              className='flex h-14 items-center justify-center rounded-lg bg-zinc-800/30 text-zinc-400 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-zinc-800/60 hover:text-zinc-100'>
              <Plus className='h-4 w-4' />
            </button>
          )}
        </div>
      </div>

      {selectedBar !== null && (
        <div className='space-y-4 rounded-lg bg-zinc-800/40 p-4'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <p className='text-sm font-semibold text-zinc-100'>{t("chord.title", { n: selectedBar + 1 })}</p>
            <label className='flex items-center gap-2.5 text-xs text-zinc-300'>
              {t("chord.split")}
              <Switch tone='emerald' checked={bar.length > 1} onChange={toggleSplit} />
            </label>
          </div>

          {bar.length > 1 && (
            <SegmentedControl
              label={t("chord.title", { n: selectedBar + 1 })}
              options={[
                { value: "0", label: `${t("chord.first")} · ${bar[0]}` },
                { value: "1", label: `${t("chord.second")} · ${bar[1]}` },
              ]}
              selected={[slot]}
              onSelect={setSlot}
            />
          )}

          <div className='space-y-2'>
            <p className='text-xs font-semibold text-zinc-400'>{t("chord.root")}</p>
            <div className='grid grid-cols-6 gap-1.5 sm:grid-cols-12'>
              {CHORD_ROOTS.map((root) => (
                <ChoiceKey key={root} dot={false} selected={chord.root === root} onClick={() => setChord({ root })} className='px-0'>
                  {root}
                </ChoiceKey>
              ))}
            </div>
          </div>

          <div className='space-y-2'>
            <p className='text-xs font-semibold text-zinc-400'>{t("chord.type")}</p>
            <div className='grid grid-cols-4 gap-1.5 sm:grid-cols-8'>
              {CHORD_SUFFIXES.map((suffix) => (
                <ChoiceKey
                  key={suffix || "maj"}
                  dot={false}
                  selected={chord.suffix === suffix}
                  onClick={() => setChord({ suffix })}
                  className='px-0'>
                  {`${chord.root}${suffix}`}
                </ChoiceKey>
              ))}
            </div>
          </div>

          <div className='flex justify-between gap-2'>
            <Button variant='ghost' size='sm' onClick={removeBar} disabled={bars.length <= 1}>
              <Trash2 />
              <span>{t("chord.remove_bar")}</span>
            </Button>
            <Button variant='secondary' size='sm' onClick={() => setSelectedBar(null)}>
              {t("chord.done")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
