// The one walk over a compiled schedule: merged open intervals as epoch milliseconds.
import { dayNumber, MS_PER_DAY } from "./calendar";
import type { CompiledSchedule } from "./parse";
import { toEpoch, toLocal } from "./timezone";

/** Epoch ms, `start < end`; the place is open at `start` and closed at `end`. */
export interface Interval {
  start: number;
  end: number;
}

/** How far from `from` the intervals can be relied on. */
export const HORIZON_MS: number = 366 * MS_PER_DAY;

/** Calendar days walked beyond the local date of `from`, safely past the horizon. */
const WALK_DAYS = 368;

/** Adds an interval to a sorted buffer, joining all that it overlaps or touches. */
function merge(buffer: Interval[], { start, end }: Interval): void {
  let first = 0;
  while ((buffer[first]?.end ?? Infinity) < start) first++;
  let after = first;
  let joinedStart = start;
  let joinedEnd = end;
  for (let other = buffer[after]; other && other.start <= end; other = buffer[++after]) {
    joinedStart = Math.min(joinedStart, other.start);
    joinedEnd = Math.max(joinedEnd, other.end);
  }
  buffer.splice(first, after - first, { start: joinedStart, end: joinedEnd });
}

/** The moment of a minute counted from 00:00 of a day; a range may count into the next day. */
function momentOf(day: number, minute: number, timeZone: string): number {
  return toEpoch(day + Math.floor(minute / 1440), minute % 1440, timeZone);
}

/** `momentOf` in one zone, for one walk. */
type Convert = (day: number, minute: number) => number;

/** A `Convert` that does each wall time once: where days touch, one's end is the next one's start. */
function converter(timeZone: string): Convert {
  const known = new Map<number, number>();
  return (day, minute) => {
    const wall = day * 1440 + minute;
    let moment = known.get(wall);
    if (moment === undefined) {
      moment = momentOf(day, minute, timeZone);
      known.set(wall, moment);
    }
    return moment;
  };
}

/** Merges the intervals that start on a day into the buffer. */
function addDay(
  buffer: Interval[],
  schedule: CompiledSchedule,
  day: number,
  convert: Convert,
): void {
  for (const range of schedule.rangesOn(day).ranges) {
    const start = convert(day, range.start);
    const end = convert(day, range.end);
    // A clock-change gap can swallow a range.
    if (start < end) merge(buffer, { start, end });
  }
}

/**
 * Adds the days beyond the near edge of the walk that the interval at that edge continues into,
 * going no further than `limit`.
 */
function extend(
  buffer: Interval[],
  schedule: CompiledSchedule,
  firstDay: number,
  limit: number,
  direction: 1 | -1,
  convert: Convert,
): void {
  let edge = buffer[direction === 1 ? 0 : buffer.length - 1];
  // Two quiet days settle it: a range reaches into one more day, and a skipped date can add one.
  let quiet = 0;
  let day = firstDay - direction;
  while (edge && quiet < 2 && (day - limit) * direction >= 0) {
    addDay(buffer, schedule, day, convert);
    const { start, end }: Interval = edge;
    const grown: Interval | undefined = buffer.find((i) => i.start <= start && i.end >= end);
    quiet = grown === edge ? quiet + 1 : 0;
    edge = grown;
    day -= direction;
  }
}

/**
 * Whole merged intervals, lazily: those ending after `from` in ascending order, or with `-1` those
 * starting before it in descending order. A boundary within `HORIZON_MS` of `from` is always the
 * real one; where a place stays open longer than that, on either side, the boundary given is some
 * moment further than `HORIZON_MS` away.
 * Days walked from `from`'s date d: d-2 to d+368, or d+1 (a fall back can begin it early) to d-368,
 * and further back from the first day while the interval there continues (368 days from d at most).
 * With `wholeFirst` false that last step is skipped, and only the near side of the first interval
 * can differ: its boundary there is then still on the same side of `from`, but may not be the real
 * one. Everything else is the same.
 */
export function* openIntervals(
  schedule: CompiledSchedule,
  from: number,
  direction: 1 | -1 = 1,
  wholeFirst = true,
): Generator<Interval> {
  const forward = direction === 1;
  const { timeZone } = schedule;
  const local = toLocal(from, timeZone);
  const today = dayNumber(local.year, local.month, local.day);
  // Forward starts early, for ranges that run past midnight or were moved by a skipped day.
  // Backward starts a day late: after a fall back across midnight, tomorrow has already begun.
  const firstDay = forward ? today - 2 : today + 1;
  const lastDay = today + direction * WALK_DAYS;
  const buffer: Interval[] = [];
  const convert = converter(timeZone);
  const wanted = ({ start, end }: Interval): boolean => (forward ? end > from : start < from);

  // The days up to `from` come first, to find the interval at the near edge and complete it.
  for (let day = firstDay; day !== today + direction; day += direction) {
    addDay(buffer, schedule, day, convert);
  }
  if (wholeFirst) {
    extend(buffer, schedule, firstDay, today - direction * WALK_DAYS, direction, convert);
  }

  for (let day = firstDay; day !== lastDay + direction; day += direction) {
    if ((day - today) * direction > 0) addDay(buffer, schedule, day, convert);
    if (buffer.length === 0) continue;
    // No day still to come can reach an interval that lies wholly on this side of the bound. Forward
    // that is 00:00 of this day, not the next: a gap across midnight moves the next 00:00 past
    // times that come after it on the wall clock.
    const bound = convert(forward ? day : day + 2, 0);
    let next = buffer[forward ? 0 : buffer.length - 1];
    while (next && (forward ? next.end < bound : next.start > bound)) {
      if (forward) buffer.shift();
      else buffer.pop();
      if (wanted(next)) yield next;
      next = buffer[forward ? 0 : buffer.length - 1];
    }
  }

  if (!forward) buffer.reverse();
  yield* buffer.filter(wanted);
}

/**
 * Whether the place is open at `at`, from the days around it alone: the same answer as the first
 * forward interval having `start <= at`, without walking to its end.
 */
export function isOpenAt(schedule: CompiledSchedule, at: number): boolean {
  const { timeZone } = schedule;
  const local = toLocal(at, timeZone);
  const today = dayNumber(local.year, local.month, local.day);
  // A range ends by the day after it starts, and a skipped date can move that end one day further,
  // so nothing before d-2 reaches `at`. After a fall back across midnight, d+1 has already begun.
  // The likeliest days come first.
  return [today, today - 1, today - 2, today + 1].some((day) =>
    schedule
      .rangesOn(day)
      .ranges.some(
        ({ start, end }) =>
          momentOf(day, start, timeZone) <= at && at < momentOf(day, end, timeZone),
      ),
  );
}
