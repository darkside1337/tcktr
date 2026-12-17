const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;

const absoluteDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function count(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

// The list rows' visible label. Server-safe: no client directive, and the
// caller supplies the clock only in tests. The absolute value stays in the
// `<time dateTime>` attribute (D4).
export function formatRelativeTime(
  value: string,
  now: Date = new Date(),
): string {
  const moment = new Date(value);
  const elapsed = now.getTime() - moment.getTime();

  if (elapsed < MINUTE) {
    return "just now";
  }
  if (elapsed < HOUR) {
    return count(Math.floor(elapsed / MINUTE), "minute");
  }
  if (elapsed < DAY) {
    return count(Math.floor(elapsed / HOUR), "hour");
  }
  if (elapsed < MONTH) {
    return count(Math.floor(elapsed / DAY), "day");
  }

  return absoluteDateFormatter.format(moment);
}
