// The public object. `isOpen` reads the days around the moment, the `next*` queries use the interval
// walk, and display data comes from the tables. Working time is in `working-time.ts`.
import { dayNumber, formatDate, parseDate, WEEKDAYS } from "./calendar";
import { HORIZON_MS, isOpenAt, openIntervals } from "./intervals";
import { describeValue, readMoment, temporalKind } from "./moment";
import { compile, type MinuteRange } from "./parse";
import { toLocal } from "./timezone";
import type {
  Change,
  DateInput,
  DayHours,
  DisplayRange,
  MomentInput,
  OpeningHours,
  PlainDateLike,
  ScheduleDefinition,
  Weekday,
  WeekRow,
  WorkingTime,
} from "./types";
import {
  addOpenTime,
  addWorkingDays,
  openTime,
  readAmount,
  workingDaysBetween,
} from "./working-time";

/** A minute of a day, 0 to 1440, as `HH:MM`. */
function clock(minute: number): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

/** A compiled range as it is displayed; an end at midnight is `24:00` of the same day. */
function display({ start, end }: MinuteRange): DisplayRange {
  const endsNextDay = end > 1440;
  return { start: clock(start), end: clock(endsNextDay ? end - 1440 : end), endsNextDay };
}

/** Whether two days have the same ranges. */
function sameRanges(a: readonly MinuteRange[], b: readonly MinuteRange[]): boolean {
  return a.length === b.length && a.every((r, i) => r.start === b[i]?.start && r.end === b[i]?.end);
}

/** The day number of a date written as `YYYY-MM-DD`; throws `TypeError` for any other text. */
function dayOfText(text: string): number {
  const day = parseDate(text);
  if (day === null) throw new TypeError(`"${text}" is not a date in YYYY-MM-DD form`);
  return day;
}

/** The day number a date argument means in a zone; `undefined` means today there. */
function dayOf(date: unknown, timeZone: string): number {
  if (typeof date === "string") return dayOfText(date);
  if (temporalKind(date) === "PlainDate") {
    return dayOfText((date as PlainDateLike).toString({ calendarName: "never" }));
  }
  let ms: number;
  try {
    ({ ms } = readMoment(date, timeZone));
  } catch (error) {
    const { message } = error as Error;
    throw new TypeError(
      `${message} For a date, pass a "YYYY-MM-DD" string or a Temporal.PlainDate.`,
    );
  }
  const { year, month, day } = toLocal(ms, timeZone);
  return dayNumber(year, month, day);
}

/**
 * Creates a schedule from a definition, which is copied: changing it later changes nothing here.
 * Throws `OpeningHoursError` if the definition is not valid.
 *
 * @example
 * import { openingHours } from "biz-hours";
 *
 * const bikeShop = openingHours({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"] },
 * });
 * bikeShop.isOpen(new Date("2027-01-04T10:00+01:00")); // true
 */
export function openingHours(def: ScheduleDefinition): OpeningHours {
  const schedule = compile(def);
  const { timeZone } = schedule;

  // No query returns a boundary at or before `from`, so none needs the near side of the first
  // interval.
  const ahead = (from: number) => openIntervals(schedule, from, 1, false);

  /** Whether a boundary is near enough to `from` to be an answer. */
  const near = (boundary: number, from: number): boolean => boundary - from <= HORIZON_MS;

  /** The boundary picked by `find` in the kind of `at`, or `null` if there is none near enough. */
  function answer(at: unknown, find: (from: number) => number | undefined): unknown {
    const { ms, wrap } = readMoment(at, timeZone);
    const boundary = find(ms);
    return boundary !== undefined && near(boundary, ms) ? wrap(boundary) : null;
  }

  function isOpen(at?: MomentInput): boolean {
    const { ms } = readMoment(at, timeZone);
    return isOpenAt(schedule, ms);
  }

  function nextChange(at?: MomentInput): Change<unknown> | null {
    const { ms, wrap } = readMoment(at, timeZone);
    // The place is open in this interval, or it is the next one to open.
    const [first] = ahead(ms);
    if (!first) return null;
    const open = first.start <= ms;
    const boundary = open ? first.end : first.start;
    if (!near(boundary, ms)) return null;
    return { type: open ? "closes" : "opens", at: wrap(boundary) };
  }

  function nextOpen(at?: MomentInput): unknown {
    return answer(at, (from) => {
      for (const { start } of ahead(from)) {
        if (start > from) return start;
      }
      return undefined;
    });
  }

  function nextClose(at?: MomentInput): unknown {
    return answer(at, (from) => {
      const [first] = ahead(from);
      return first?.end;
    });
  }

  function on(date?: DateInput): DayHours {
    const day = dayOf(date, timeZone);
    const { ranges, exception, season } = schedule.rangesOn(day);
    return { date: formatDate(day), ranges: ranges.map(display), exception, season };
  }

  function week(options: { weekStart?: Weekday; on?: DateInput } = {}): WeekRow[] {
    if (typeof options !== "object" || options === null || Array.isArray(options)) {
      throw new TypeError(
        `week options must be an object such as { weekStart: "sun" } or { on: "2027-04-05" }, got ${describeValue(options)}`,
      );
    }
    const { weekStart = "mon", on: date } = options;
    const first = WEEKDAYS.indexOf(weekStart);
    if (first < 0) {
      throw new TypeError(
        `"${weekStart}" is not a day; for weekStart use mon, tue, wed, thu, fri, sat or sun`,
      );
    }
    // Without a date this is the regular week, and the clock is not read.
    const pattern =
      date === undefined ? schedule.week : schedule.weekOn(dayOf(date, timeZone)).week;
    const rows: WeekRow[] = [];
    let previous: readonly MinuteRange[] | undefined;
    for (let i = 0; i < WEEKDAYS.length; i++) {
      const index = (first + i) % WEEKDAYS.length;
      const name = WEEKDAYS[index] as Weekday;
      const ranges = pattern[index] ?? [];
      if (previous && sameRanges(previous, ranges)) rows[rows.length - 1]?.days.push(name);
      else rows.push({ days: [name], ranges: ranges.map(display) });
      previous = ranges;
    }
    return rows;
  }

  /** `add` with `1`, `subtract` with `-1`. */
  function shift(at: unknown, amount: WorkingTime, direction: 1 | -1): unknown {
    const { ms, wrap } = readMoment(at, timeZone);
    const { days, ms: length } = readAmount(amount, direction === 1 ? "add" : "subtract");
    const target =
      days === undefined
        ? addOpenTime(schedule, ms, length, direction)
        : addWorkingDays(schedule, ms, days, direction);
    return target === null ? null : wrap(target);
  }

  const add = (at: MomentInput, amount: WorkingTime): unknown => shift(at, amount, 1);
  const subtract = (at: MomentInput, amount: WorkingTime): unknown => shift(at, amount, -1);

  function between(a: MomentInput, b: MomentInput): number {
    return openTime(schedule, readMoment(a, timeZone).ms, readMoment(b, timeZone).ms);
  }

  function daysBetween(a: DateInput, b: DateInput): number {
    return workingDaysBetween(schedule, dayOf(a, timeZone), dayOf(b, timeZone));
  }

  // The casts are for results typed by the input, which only the moment reader knows.
  return Object.freeze({
    timeZone,
    isOpen,
    nextChange: nextChange as OpeningHours["nextChange"],
    nextOpen: nextOpen as OpeningHours["nextOpen"],
    nextClose: nextClose as OpeningHours["nextClose"],
    on,
    week,
    add: add as OpeningHours["add"],
    subtract: subtract as OpeningHours["subtract"],
    between,
    daysBetween,
  });
}
