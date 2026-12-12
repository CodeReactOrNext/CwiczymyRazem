import { cn } from "assets/lib/utils";

/** Under this share of HP the player's bar warns. */
export const LOW_HP = 0.25;

/** The player's fill: green, orange once low. */
export const playerHpFill = (low: boolean) =>
  low ? "bg-gradient-to-r from-orange-500 to-orange-300" : "bg-gradient-to-r from-emerald-600 to-emerald-400";

const HEIGHT = { sm: "h-2", md: "h-3", lg: "h-5" } as const;

/**
 * A health bar whose loss lingers for a beat, so every hit shows what it took.
 * `from` picks the end it drains away from: the boss's bar empties toward the
 * middle of the face-off, like the player's. The empty track is the sword's
 * zinc-800: on a desktop the arena stands on the bare page, and a darker track
 * was the page's own shade — a half-empty bar read as a short full one.
 */
export const HealthBar = ({
  value,
  max,
  fillClass,
  from = "left",
  size = "lg",
}: {
  value: number;
  max: number;
  fillClass: string;
  from?: "left" | "right";
  size?: keyof typeof HEIGHT;
}) => {
  const share = max > 0 ? (value / max) * 100 : 0;
  const anchor = from === "left" ? "left-0" : "right-0";
  return (
    <div className={cn("relative w-full overflow-hidden rounded-full bg-zinc-800", HEIGHT[size])}>
      <div
        className={cn(
          "absolute inset-y-0 rounded-full bg-zinc-200/40 transition-[width] delay-[250ms] duration-slow",
          anchor,
        )}
        style={{ width: `${share}%` }}
      />
      <div
        className={cn(
          "bar-shine absolute inset-y-0 rounded-full transition-[width,background-color] duration-fast",
          anchor,
          fillClass,
        )}
        style={{ width: `${share}%` }}
      />
    </div>
  );
};
