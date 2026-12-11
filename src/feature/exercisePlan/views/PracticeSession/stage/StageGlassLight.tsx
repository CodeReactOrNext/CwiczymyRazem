import type { CSSProperties } from "react";

/**
 * The floor lamp's light on the stage's glass: a warm hairline on the edge
 * nearest the lamp and a faint sheen under it, both gone by the middle of the
 * sheet. The lamp stands in the left of the room's photograph (StageRoom),
 * which is cut to the window's width, so it is always over this tenth of the
 * glass. Still, and under the board: nothing here moves or covers a note.
 */
const LAMP_AT = "10% 0%";

const SHEEN: CSSProperties = {
  background: `radial-gradient(ellipse 34% 90% at ${LAMP_AT}, rgba(255,190,120,0.11), rgba(255,190,120,0))`,
};

/** One pixel along the glass's own rounded edge: the fill, less everything inside the padding. */
const EDGE: CSSProperties = {
  padding: 1,
  background: `radial-gradient(ellipse 46% 130% at ${LAMP_AT}, rgba(255,205,150,0.5), rgba(255,205,150,0.1) 55%, rgba(255,205,150,0))`,
  WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  WebkitMaskComposite: "xor",
  maskComposite: "exclude",
};

export const StageGlassLight = () => (
  <>
    <div aria-hidden className='pointer-events-none absolute inset-0 rounded-[inherit]' style={SHEEN} />
    <div aria-hidden className='pointer-events-none absolute inset-0 rounded-[inherit]' style={EDGE} />
  </>
);
