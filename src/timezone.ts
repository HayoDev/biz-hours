// Moment to wall-clock fields and back, on Intl.DateTimeFormat.
import { MS_PER_DAY } from "./calendar";

/** What a clock in a zone shows; `month` is 1 to 12. */
export interface LocalFields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The formatter of a zone, created once; throws `RangeError` for a zone the runtime lacks. */
function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** Whether the runtime knows a zone by this name. Offsets are refused: not every runtime has them. */
export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone.startsWith("+") || zone.startsWith("-")) return false;
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

/** The wall-clock fields of a moment in a zone. */
export function toLocal(epochMs: number, zone: string): LocalFields {
  const fields: LocalFields = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const { type, value } of formatterFor(zone).formatToParts(epochMs)) {
    if (type in fields) fields[type as keyof LocalFields] = Number(value);
  }
  return fields;
}

/** A moment's wall-clock time in a zone, read as if it were UTC, to the second. */
function wallAsUtc(epochMs: number, zone: string): number {
  const { year, month, day, hour, minute, second } = toLocal(epochMs, zone);
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

/** How far a zone's clock is ahead of UTC at a moment on a whole second. */
function offsetAt(epochMs: number, zone: string): number {
  return wallAsUtc(epochMs, zone) - epochMs;
}

/**
 * The moment a zone's clock shows a minute (0 to 1439) of a day number. A repeated time is its
 * first occurrence, and a time in a gap moves forward by the gap (Temporal's "compatible").
 */
export function toEpoch(day: number, minute: number, zone: string): number {
  const guess = day * MS_PER_DAY + minute * 60_000;
  // A day either side of the guess lies on either side of any clock change that matters.
  const before = guess - offsetAt(guess - MS_PER_DAY, zone);
  const after = guess - offsetAt(guess + MS_PER_DAY, zone);
  // With no clock change nearby the two are the same moment, checked once.
  const candidates = before === after ? [before] : [before, after];
  const real = candidates.filter((candidate) => wallAsUtc(candidate, zone) === guess);
  // Neither is real in a gap, and the offset from the day before is the one that moves forward.
  return real.length > 0 ? Math.min(...real) : before;
}
