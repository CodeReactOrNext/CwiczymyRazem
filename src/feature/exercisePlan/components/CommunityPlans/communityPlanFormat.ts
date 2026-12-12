const DAY_MS = 24 * 60 * 60 * 1000;

/** A plan's title or description: a plain string, or the old `{ pl, en }` pair. */
export const localizedText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const pair = value as { pl?: unknown; en?: unknown };
    if (typeof pair.pl === "string" && pair.pl) return pair.pl;
    if (typeof pair.en === "string") return pair.en;
  }
  return "";
};

/** "3 months ago", in the app's language; null when the plan has no date. */
export const formatPlanAge = (
  createdMs: number,
  nowMs: number,
  locale: string,
): string | null => {
  if (!createdMs) return null;
  const days = Math.max(0, Math.floor((nowMs - createdMs) / DAY_MS));
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (days < 30) return format.format(-days, "day");
  if (days < 365) return format.format(-Math.round(days / 30), "month");
  return format.format(-Math.round(days / 365), "year");
};
