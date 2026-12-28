// A second, independent answer to what a definition means, on native Temporal. It takes only types
// from the library, and reads the definition's strings itself.
import type { RangeString, ScheduleDefinition, Weekday, WeekHours } from "../../src/types";

const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** Days either side of the local date of `from`, both past the 366-day horizon. */
const REACH = 370;

/** Minutes from 00:00, or epoch milliseconds: a start and an end. */
export type Pair = [number, number];

/** Sorted by start, with the pairs that overlap or touch joined. */
function merge(pairs: Pair[]): Pair[] {
  const merged: Pair[] = [];
  for (const [start, end] of [...pairs].sort((a, b) => a[0] - b[0])) {
    const previous = merged[merged.length - 1];
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** One range as minutes of its day; an end at or before the start is in the next day. */
function minutes(range: RangeString): Pair {
  const [start = 0, end = 0] = range.split("-").map((time) => {
    const [hour = 0, minute = 0] = time.split(":").map(Number);
    return hour * 60 + minute;
  });
  return [start, end <= start ? end + 1440 : end];
}

/** The exception spans of a definition, shortest first. */
function spansOf({ exceptions = {} }: ScheduleDefinition) {
  return Object.entries(exceptions)
    .filter(([key]) => key.includes("/"))
    .map(([key, value]) => {
      const [first, last] = key.split("/").map((date) => Temporal.PlainDate.from(date)) as [
        Temporal.PlainDate,
        Temporal.PlainDate,
      ];
      return { key, value, first, last, length: first.until(last).days };
    })
    .sort((a, b) => a.length - b.length);
}

type Spans = ReturnType<typeof spansOf>;

const covers = ({ first, last }: Spans[number], date: Temporal.PlainDate): boolean =>
  Temporal.PlainDate.compare(first, date) <= 0 && Temporal.PlainDate.compare(date, last) <= 0;

const isList = (value: readonly RangeString[] | WeekHours): value is readonly RangeString[] =>
  Array.isArray(value);

const weekdayOf = (date: Temporal.PlainDate): Weekday => WEEKDAYS[date.dayOfWeek - 1] as Weekday;

/** The ranges written for a date, and where they came from. */
function chosen(def: ScheduleDefinition, spans: Spans, date: Temporal.PlainDate) {
  const single = def.exceptions?.[date.toString()];
  if (single && isList(single)) return { list: single, exception: true, season: null };
  const span = spans.find((s) => covers(s, date));
  if (span && isList(span.value)) return { list: span.value, exception: true, season: null };
  const week = span ? (span.value as WeekHours) : def.week;
  return { list: week[weekdayOf(date)] ?? [], exception: false, season: span?.key ?? null };
}

/**
 * The periods of a date on the wall clock, as they are displayed: ranges that overlap or touch are
 * one period. `exception`: a list supplied them. `season`: the span whose week did.
 */
export function referenceDay(def: ScheduleDefinition, date: Temporal.PlainDate) {
  const { list, exception, season } = chosen(def, spansOf(def), date);
  return { periods: merge(list.map(minutes)), exception, season };
}

/** The periods of each weekday, Monday first, in the week in force on a date. */
export function referenceWeek(def: ScheduleDefinition, date: Temporal.PlainDate): Pair[][] {
  const span = spansOf(def).find((s) => !isList(s.value) && covers(s, date));
  const week = span ? (span.value as WeekHours) : def.week;
  return WEEKDAYS.map((day) => merge((week[day] ?? []).map(minutes)));
}

/**
 * The merged open intervals, in epoch milliseconds, of the dates from 370 days before the local
 * date of `from` to 370 days after it.
 */
export function referenceIntervals(def: ScheduleDefinition, from: Temporal.Instant): Pair[] {
  const zone = def.timeZone;
  const spans = spansOf(def);
  const today = from.toZonedDateTimeISO(zone).toPlainDate();
  const intervals: Pair[] = [];
  let date = today.subtract({ days: REACH });
  for (let i = -REACH; i <= REACH; i++) {
    const next = date.add({ days: 1 });
    const moment = (minute: number): number =>
      (minute < 1440 ? date : next)
        .toPlainDateTime({ hour: Math.floor(minute / 60) % 24, minute: minute % 60 })
        .toZonedDateTime(zone).epochMilliseconds;
    // Merged on the wall clock first: converted one by one, two ranges that overlap could come
    // apart, or leave a part behind, around a clock change.
    for (const [first, last] of merge(chosen(def, spans, date).list.map(minutes))) {
      const start = moment(first);
      const end = moment(last);
      // A clock-change gap can swallow a range.
      if (start < end) intervals.push([start, end]);
    }
    date = next;
  }
  return merge(intervals);
}
