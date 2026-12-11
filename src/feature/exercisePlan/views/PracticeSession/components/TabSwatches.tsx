interface BoardColors {
  /** Board colour. */
  color: string;
  /** Colour of what is drawn on it. */
  ink: string;
}

/** How much of the board's ink lies over its colour as the neck. */
const NECK_WASH_OPACITY = 0.06;
const ROW_PX = 9;
const FIRST_ROW_PX = 7.5;
/** Where each string's note stands, in % of the swatch's width — two runs of three. */
const NOTE_AT = [6, 31, 56, 20, 45, 70];

/**
 * A scrap of tab six strings tall, for the tiles that pick its colours: what a
 * palette or a board looks like with notes on it, which six bare colour chips
 * left the player to imagine.
 */
export function TabSwatch({
  colors,
  board,
}: {
  colors: readonly string[];
  board: BoardColors;
}) {
  return (
    <span
      aria-hidden
      className='relative block h-[60px] w-full overflow-hidden rounded-md'
      style={{ backgroundColor: board.color }}>
      <span
        className='absolute inset-x-0 inset-y-[3px]'
        style={{ backgroundColor: board.ink, opacity: NECK_WASH_OPACITY }}
      />
      {colors.map((color, row) => {
        const y = FIRST_ROW_PX + row * ROW_PX;
        const at = NOTE_AT[row % NOTE_AT.length];
        return (
          <span key={color} style={{ color }}>
            <span
              className='absolute inset-x-0 h-px bg-current opacity-45'
              style={{ top: y }}
            />
            <span
              className='absolute h-[3px] w-[16%] rounded-full bg-current opacity-50'
              style={{ top: y - 1, left: `calc(${at}% + 8px)` }}
            />
            <span
              className='absolute h-2 w-3.5 rounded-[2.5px] bg-current'
              style={{ top: y - 3.5, left: `${at}%` }}
            />
          </span>
        );
      })}
    </span>
  );
}

interface NoteSwatchProps {
  /** The pill's colour. */
  color: string;
  board: BoardColors;
  /** The fret number and its colour. */
  digit?: string;
  digitColor?: string;
  /** The pill's shape, in the board's own px. */
  height?: number;
  corner?: number;
  /** "Solid bar" notes: one block for the whole length instead of a head and a tail. */
  bar?: boolean;
}

/** One note on its string, drawn at the size the tab draws it. */
export function NoteSwatch({
  color,
  board,
  digit = "12",
  digitColor = "#000000",
  height = 22,
  corner = 5,
  bar = false,
}: NoteSwatchProps) {
  return (
    <span
      aria-hidden
      className='relative flex h-11 w-full items-center overflow-hidden rounded-md'
      style={{ backgroundColor: board.color }}>
      <span
        className='absolute inset-0'
        style={{ backgroundColor: board.ink, opacity: NECK_WASH_OPACITY }}
      />
      <span
        className='absolute inset-x-0 h-px opacity-50'
        style={{ backgroundColor: color }}
      />
      {!bar && (
        <span
          className='absolute left-6 right-3 h-[9px] rounded-full opacity-50'
          style={{ backgroundColor: color }}
        />
      )}
      <span
        className='relative ml-2.5 flex items-center text-xs font-bold'
        style={{
          height,
          width: bar ? "72%" : 28,
          paddingLeft: bar ? 7 : 0,
          justifyContent: bar ? "flex-start" : "center",
          borderRadius: corner,
          backgroundColor: color,
          color: digitColor,
        }}>
        {digit}
      </span>
    </span>
  );
}
