import type { CSSProperties } from "react";

/** The lamp and uplights reflected at the top of the glass, under the notes. */
const LAMP_AT = "13% 0%";

const SHEEN: CSSProperties = {
  background: [
    `radial-gradient(ellipse 26% 74% at ${LAMP_AT}, rgba(255,173,85,0.12), transparent)`,
    "radial-gradient(ellipse 17% 48% at 80% 0%, rgba(255,150,62,0.1), transparent)",
  ].join(", "),
};

/** One pixel along the glass's own rounded edge: the fill, less everything inside the padding. */
const EDGE: CSSProperties = {
  padding: 1,
  background: `radial-gradient(ellipse 46% 130% at ${LAMP_AT}, rgba(255,205,150,0.5), rgba(255,205,150,0.1) 55%, rgba(255,205,150,0))`,
  WebkitMask:
    "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  WebkitMaskComposite: "xor",
  maskComposite: "exclude",
};

export const StageGlassLight = () => (
  <>
    <div
      aria-hidden
      className='pointer-events-none absolute inset-0 rounded-[inherit]'
      style={SHEEN}
    />
    <div
      aria-hidden
      className='pointer-events-none absolute inset-0 rounded-[inherit]'
      style={EDGE}
    />
  </>
);
