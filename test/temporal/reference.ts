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

/** The merged open intervals, in epoch milliseconds, of the dates from `first` to `last`. */
function intervalsOfDates(
  def: ScheduleDefinition,
  first: Temporal.PlainDate,
  last: Temporal.PlainDate,
): Pair[] {
  const zone = def.timeZone;
  const spans = spansOf(def);
  const intervals: Pair[] = [];
  for (
    let date = first;
    Temporal.PlainDate.compare(date, last) <= 0;
    date = date.add({ days: 1 })
  ) {
    const next = date.add({ days: 1 });
    const moment = (minute: number): number =>
      (minute < 1440 ? date : next)
        .toPlainDateTime({ hour: Math.floor(minute / 60) % 24, minute: minute % 60 })
        .toZonedDateTime(zone).epochMilliseconds;
    // Merged on the wall clock first: converted one by one, two ranges that overlap could come
    // apart, or leave a part behind, around a clock change.
    for (const [opens, closes] of merge(chosen(def, spans, date).list.map(minutes))) {
      const start = moment(opens);
      const end = moment(closes);
      // A clock-change gap can swallow a range.
      if (start < end) intervals.push([start, end]);
    }
  }
  return merge(intervals);
}

const zonedAt = (def: ScheduleDefinition, epochMs: number): Temporal.ZonedDateTime =>
  Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(def.timeZone);

const dateAt = (def: ScheduleDefinition, epochMs: number): Temporal.PlainDate =>
  zonedAt(def, epochMs).toPlainDate();

/**
 * The merged open intervals, in epoch milliseconds, of the dates from 370 days before the local
 * date of `from` to 370 days after it.
 */
export function referenceIntervals(def: ScheduleDefinition, from: Temporal.Instant): Pair[] {
  const today = dateAt(def, from.epochMilliseconds);
  return intervalsOfDates(def, today.subtract({ days: REACH }), today.add({ days: REACH }));
}

/** The open milliseconds from `a` to `b`, negative if `b` is before `a`. */
export function referenceBetween(def: ScheduleDefinition, a: number, b: number): number {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const intervals = intervalsOfDates(
    def,
    dateAt(def, from).subtract({ days: 3 }),
    dateAt(def, to).add({ days: 3 }),
  );
  let total = 0;
  for (const [start, end] of intervals)
    total += Math.max(0, Math.min(end, to) - Math.max(start, from));
  return a <= b ? total : 0 - total;
}

/** A gap of open time longer than this has no answer beyond it. */
const GAP = 366 * 86_400_000;

/**
 * The nearest moment after `at` (before it with `-1`) with `amount` open milliseconds between,
 * or `null` if 366 days pass without any. Looks through ever more dates until that is settled.
 */
export function referenceAdd(
  def: ScheduleDefinition,
  at: number,
  amount: number,
  direction: 1 | -1,
): number | null {
  if (amount === 0) return at;
  const today = dateAt(def, at);
  for (let reach = 800; ; reach *= 2) {
    const near = today.subtract({ days: direction * 5 });
    const far = today.add({ days: direction * reach });
    const found =
      direction === 1 ? intervalsOfDates(def, near, far) : intervalsOfDates(def, far, near);
    // Going back is going forward in negated time.
    const ahead: Pair[] = direction === 1 ? found : found.map(([s, e]): Pair => [-e, -s]).reverse();
    // Past this an interval may go on into dates that were not looked at.
    const known =
      direction * zonedAt(def, at).add({ days: direction * (reach - 5) }).epochMilliseconds;
    let cursor = direction * at;
    let left = amount;
    for (const [start, end] of ahead) {
      if (end <= cursor) continue;
      if (start - cursor > GAP) return null;
      const from = Math.max(start, cursor);
      const length = Math.min(end, known) - from;
      if (length >= left) return direction * (from + left);
      if (end > known) break;
      left -= length;
      cursor = end;
    }
    if (known - cursor > GAP + 30 * 86_400_000) return null;
  }
}

const hasHours = (def: ScheduleDefinition, date: Temporal.PlainDate): boolean =>
  referenceDay(def, date).periods.length > 0;

/**
 * The wall-clock time of `at` on the `count`th working day after its date (before it with `-1`),
 * or `null` after 366 dates without one.
 */
export function referenceAddDays(
  def: ScheduleDefinition,
  at: number,
  count: number,
  direction: 1 | -1,
): number | null {
  if (count === 0) return at;
  const zoned = zonedAt(def, at);
  let date = zoned.toPlainDate();
  for (let left = count, quiet = 0; left > 0; ) {
    date = date.add({ days: direction });
    if (hasHours(def, date)) {
      left--;
      quiet = 0;
    } else if (++quiet === 366) return null;
  }
  return date.toPlainDateTime(zoned.toPlainTime()).toZonedDateTime(def.timeZone).epochMilliseconds;
}

/** The working days in (a, b], or minus those in [b, a). */
export function referenceDaysBetween(
  def: ScheduleDefinition,
  a: Temporal.PlainDate,
  b: Temporal.PlainDate,
): number {
  const forward = Temporal.PlainDate.compare(a, b) <= 0;
  let date = forward ? a.add({ days: 1 }) : b;
  const end = forward ? b.add({ days: 1 }) : a;
  let count = 0;
  for (; Temporal.PlainDate.compare(date, end) < 0; date = date.add({ days: 1 })) {
    if (hasHours(def, date)) count++;
  }
  return forward ? count : 0 - count;
}
