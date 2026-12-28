import type { DisplayRange, Weekday, WeekRow } from "./types";

/**
 * Which language and conventions to write labels in.
 *
 * @example
 * import type { FormatOptions } from "biz-hours/format";
 *
 * const swedish: FormatOptions = { locale: "sv-SE" };
 */
export interface FormatOptions {
  /** A locale such as `sv-SE`, or several in order of preference; the runtime's if left out. */
  locale?: string | readonly string[];
}

/**
 * The words and day names of a week table, which `Intl` cannot supply or cannot guess.
 *
 * @example
 * import type { WeekLabels } from "biz-hours/format";
 *
 * const labels: WeekLabels = { closed: "Closed", allDay: "Open 24 hours", weekday: "short" };
 */
export interface WeekLabels {
  /** The hours of a row with no periods. */
  closed: string;
  /** The hours of a row that is open from midnight to midnight. */
  allDay: string;
  /** How long the day names are; `long` if left out. */
  weekday?: "long" | "short" | "narrow";
}

const WEEK: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** A `HH:MM` time as a moment on 1970-01-01 in UTC, where `24:00` is `00:00` of the same date. */
const onFirstDate = (time: string): number =>
  Date.UTC(1970, 0, 1, Number(time.slice(0, 2)) % 24, Number(time.slice(3)));

/** Twelve hours after `onFirstDate("00:00")`, which is 0: noon of that date. */
const NOON = 43_200_000;

/** A day of the Monday-first week that began on 2024-01-01, in UTC; 7 and up is the next week. */
const onSampleDay = (index: number): number => Date.UTC(2024, 0, 1 + index);

/** The range writer of one locale. */
function rangeWriter(locale: FormatOptions["locale"]): (range: DisplayRange) => string {
  const locales = locale as string | string[] | undefined;
  const times = new Intl.DateTimeFormat(locales, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });

  /** One time as the locale writes it inside a range, taken from a range 12 hours wide. */
  const inRange = (time: number): string => {
    const morning = time < NOON;
    const parts = morning
      ? times.formatRangeToParts(time, time + NOON)
      : times.formatRangeToParts(time - NOON, time);
    const side = morning ? "startRange" : "endRange";
    return parts
      .filter((part) => part.source === side)
      .map((part) => part.value)
      .join("");
  };

  /**
   * A range built by hand: what the locale puts around and between the two times of a sample
   * range, with each of the sample's times replaced. Every pair asked of `Intl` is in order.
   */
  const apart = (start: number, end: number): string => {
    const sample = times.formatRangeToParts(onFirstDate("09:00"), onFirstDate("21:00"));
    return sample
      .map((part, index) => {
        if (part.source === "shared") return part.value;
        if (part.source === sample[index - 1]?.source) return "";
        return inRange(part.source === "startRange" ? start : end);
      })
      .join("");
  };

  return (range) => {
    // Both on one date: with two dates `formatRange` writes the dates too.
    const start = onFirstDate(range.start);
    const end = onFirstDate(range.end);
    // For an end at or before the start, which `24:00` is here too, `formatRange` misleads: it
    // writes equal times as one, and drops the first AM or PM when both times fall in one half of
    // the day, as in `10:00 – 2:00 AM`. Some engines refuse an end before the start altogether.
    return end <= start ? apart(start, end) : times.formatRange(start, end);
  };
}

/**
 * One opening period in a locale's own form. A period into the next day shows its two times, each
 * with its AM or PM where the locale has them, and no dates.
 *
 * @example
 * import { formatHours } from "biz-hours/format";
 *
 * const lateShift = { start: "18:00", end: "02:00", endsNextDay: true };
 * formatHours(lateShift, { locale: "sv-SE" }); // "18:00–02:00"
 */
export function formatHours(range: DisplayRange, options?: FormatOptions): string {
  return rangeWriter(options?.locale)(range);
}

/**
 * The rows of `week()` as text: the day or span of days, and the hours.
 *
 * @example
 * import { openingHours } from "biz-hours";
 * import { formatWeek } from "biz-hours/format";
 *
 * const bikeShop = openingHours({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"] },
 * });
 * formatWeek(bikeShop.week(), { locale: "en-US", closed: "Closed", allDay: "Open 24 hours" });
 * // [{ days: "Monday – Tuesday", hours: "9:00 AM – 6:00 PM" },
 * //  { days: "Wednesday – Sunday", hours: "Closed" }]
 */
export function formatWeek(
  rows: readonly WeekRow[],
  options: FormatOptions & WeekLabels,
): Array<{ days: string; hours: string }> {
  const { locale, closed, allDay, weekday = "long" } = options;
  const locales = locale as string | string[] | undefined;
  const dayNames = new Intl.DateTimeFormat(locales, { weekday, timeZone: "UTC" });
  const list = new Intl.ListFormat(locales, { type: "unit", style: "short" });
  const write = rangeWriter(locale);

  const daysOf = ({ days }: WeekRow): string => {
    const first = WEEK.indexOf(days[0] as Weekday);
    const last = WEEK.indexOf(days[days.length - 1] as Weekday);
    if (days.length < 2) return dayNames.format(onSampleDay(first));
    // A week that starts on another day has rows that run from Sunday on to Monday.
    const end = last < first ? last + WEEK.length : last;
    return dayNames.formatRange(onSampleDay(first), onSampleDay(end));
  };

  const hoursOf = ({ ranges }: WeekRow): string => {
    if (ranges.length === 0) return closed;
    const [only] = ranges;
    if (ranges.length === 1 && only?.start === "00:00" && only.end === "24:00") return allDay;
    return list.format(ranges.map(write));
  };

  return rows.map((row) => ({ days: daysOf(row), hours: hoursOf(row) }));
}
