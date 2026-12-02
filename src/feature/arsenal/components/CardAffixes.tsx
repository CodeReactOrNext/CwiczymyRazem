import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { readableText } from "lib/colorTheme/colorTheme";

import { RevealRow, useCardReveal } from "./CardReveal";

interface Affix {
  id: string;
  label: string;
  points: number;
}

interface CardAffixesProps {
  features: Affix[];
}

/** A mod worth this many points leads the list as the item's signature. */
const SIGNATURE_POINTS = 3;

/**
 * The mod list under a guitar or pedal card — strongest first, all of it.
 *
 * Both cards used to inline the same block with the same magic colours. It was
 * capped at three with a "+8 more" underneath to keep the grid even, but what
 * the card is *for* is reading what an instrument carries — a count of the mods
 * being withheld is the one thing on it nobody wants. A built guitar makes a
 * taller card than a plain one, and that is the honest shape of it.
 */
export const CardAffixes = ({ features }: CardAffixesProps) => {
  const labels = useArsenalLabels();
  const reveal = useCardReveal();
  if (features.length === 0) return null;
  const sorted = [...features].sort((a, b) => b.points - a.points);
  const signature =
    sorted[0] && sorted[0].points >= SIGNATURE_POINTS ? sorted[0] : null;

  // Darker panel instead of the old hairline: the block separates from the image
  // above it by surface, not by a line.
  return (
    <div
      className='relative z-10 flex flex-shrink-0 flex-col gap-1 px-3 py-3'
      style={{ background: "var(--affix-panel, rgba(0,0,0,0.28))" }}>
      {sorted.map((f, i) => {
        const isSignature = f.id === signature?.id;
        return (
          <RevealRow
            key={f.id}
            at={reveal ? reveal.affixAt + i * reveal.affixStep : null}
            className='flex items-baseline gap-2 leading-snug'>
            <span
              className='flex-shrink-0 text-[11px]'
              style={{ color: readableText(isSignature ? "#f59e0b" : "#52525b") }}>
              {isSignature ? "★" : "◆"}
            </span>
            <span
              className='truncate text-[12px]'
              style={{ color: readableText(isSignature ? "#f5a524" : "#d4d4d8") }}>
              <span
                className='font-bold'
                style={{ color: readableText(isSignature ? "#fbbf24" : "#7dd3fc") }}>
                +{f.points}
              </span>{" "}
              {labels.mod(f.id, f.label)}
            </span>
          </RevealRow>
        );
      })}
    </div>
  );
};
