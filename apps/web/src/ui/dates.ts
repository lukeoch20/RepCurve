/** Dates and changes as the charts on Progress write them. */
export const shortDate = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
export const pct = (share: number): string => `${share >= 0 || Math.round(share * 100) === 0 ? "+" : "−"}${Math.abs(Math.round(share * 100))}%`;

/** First, middle and last date for a chart's axis, or the one date there is. */
export function dateTicks(first: number, last: number): { x: number; label: string }[] {
  const at = first === last ? [first] : [first, (first + last) / 2, last];
  return at.map((x) => ({ x, label: shortDate(x) }));
}
