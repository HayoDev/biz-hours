// Arithmetic in open time and in working days: pure functions over a compiled schedule.
import { dayNumber, MS_PER_DAY } from "./calendar";
import { HORIZON_MS, openIntervals } from "./intervals";
import { describeValue } from "./moment";
import { type CompiledSchedule, isObject } from "./parse";
import { toEpoch, toLocal } from "./timezone";

/** An amount that has been checked: whole milliseconds of open time, or working days. */
export type Amount = { ms: number; days?: never } | { days: number; ms?: never };

/** The supported years, 101 to 9999, as moments and as day numbers. */
const MIN_MS = dayNumber(101, 1, 1) * MS_PER_DAY;
const END_MS = dayNumber(10_000, 1, 1) * MS_PER_DAY;
const MIN_DAY = MIN_MS / MS_PER_DAY;
const END_DAY = END_MS / MS_PER_DAY;

/** Days in a row without a working day after which there is no answer. */
const QUIET_DAYS = 366;

const UNITS = ["hours", "minutes", "days"];

const supported = (moment: number): boolean => moment >= MIN_MS && moment < END_MS;

/** Checks the amount given to `method`; throws `TypeError` for one that cannot be followed. */
export function readAmount(amount: unknown, method: "add" | "subtract"): Amount {
  if (!isObject(amount)) {
    const got = amount === undefined ? "nothing" : describeValue(amount);
    throw new TypeError(`amount must be an object such as { hours: 8 } or { days: 3 }, got ${got}`);
  }
  const unknown = Object.keys(amount).find((key) => !UNITS.includes(key));
  if (unknown !== undefined) {
    throw new TypeError(`"${unknown}" is not a unit; use hours, minutes or days`);
  }
  const { hours, minutes, days } = amount;
  if (hours === undefined && minutes === undefined && days === undefined) {
    throw new TypeError("amount has no unit; pass { hours }, { minutes } or { days }");
  }
  if (days !== undefined && (hours !== undefined || minutes !== undefined)) {
    throw new TypeError(
      "days cannot be combined with hours or minutes, because the order would be ambiguous; use two calls",
    );
  }
  const read = (unit: string, value: unknown): number => {
    if (value === undefined) return 0;
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new TypeError(`${unit} must be a finite number, got ${describeValue(value)}`);
    }
    if (value < 0) {
      const other = method === "add" ? "subtract" : "add";
      throw new TypeError(
        `${unit} must not be negative, got ${value}; use ${other} with a positive amount`,
      );
    }
    return value;
  };
  if (days !== undefined) {
    const count = read("days", days);
    if (!Number.isInteger(count)) {
      throw new TypeError(
        `days must be a whole number, got ${count}; for part of a day, use hours`,
      );
    }
    return { days: count };
  }
  return { ms: Math.round(read("hours", hours) * 3_600_000 + read("minutes", minutes) * 60_000) };
}

/**
 * The open time from `from` going `direction`, nearest first, as far as the horizon of one walk:
 * each piece as the edge nearer `from` and its length. Pieces are cut at `from` and at `limit`.
 */
function* pieces(
  schedule: CompiledSchedule,
  from: number,
  direction: 1 | -1,
  limit: number,
): Generator<[near: number, length: number]> {
  const forward = direction === 1;
  // Only the near side of the first interval can be inexact, and it is cut off at `from`.
  for (const { start, end } of openIntervals(schedule, from, direction, false)) {
    const near = forward ? Math.max(start, from) : Math.min(end, from);
    if ((near - limit) * direction > 0) return;
    const far = forward ? Math.min(end, limit) : Math.max(start, limit);
    yield [near, (far - near) * direction];
  }
}

/**
 * The nearest moment by which `amount` milliseconds of open time lie between it and `from`, or
 * `null` if 366 days pass without any or the answer is outside the supported years.
 */
export function addOpenTime(
  schedule: CompiledSchedule,
  from: number,
  amount: number,
  direction: 1 | -1,
): number | null {
  if (amount === 0) return from;
  if (!supported(from)) return null;
  let left = amount;
  let cursor = from;
  for (;;) {
    let reached = cursor;
    for (const [near, length] of pieces(
      schedule,
      cursor,
      direction,
      cursor + direction * HORIZON_MS,
    )) {
      // Open time never exceeds elapsed time, so an amount this large cannot be met.
      if (!supported(near + direction * left)) return null;
      if (length >= left) return near + direction * left;
      left -= length;
      reached = near + direction * length;
    }
    if (reached === cursor) return null;
    cursor = reached;
  }
}

/** The open time between two moments, in milliseconds; negative if `to` is before `from`. */
export function openTime(schedule: CompiledSchedule, from: number, to: number): number {
  // Subtracted from zero, because `between` never gives -0.
  if (to < from) return 0 - openTime(schedule, to, from);
  // The walk takes time in proportion to the span: a "no end date" of 9999 would block for long.
  if (to - from > 100 * HORIZON_MS) {
    throw new TypeError("between takes moments at most 100 years apart");
  }
  let total = 0;
  // One horizon at a time, so that a long closure is passed over and not taken for the end.
  for (let cursor = from; cursor < to; cursor += HORIZON_MS) {
    for (const [, length] of pieces(schedule, cursor, 1, Math.min(to, cursor + HORIZON_MS))) {
      total += length;
    }
  }
  return total;
}

/** Whether any range starts on a day. */
const works = (schedule: CompiledSchedule, day: number): boolean =>
  schedule.rangesOn(day).ranges.length > 0;

/**
 * The moment with the wall-clock time of `from` on the `days`th working day after its date, or
 * before it with `-1`; `null` after 366 dates without one or outside the supported years.
 */
export function addWorkingDays(
  schedule: CompiledSchedule,
  from: number,
  days: number,
  direction: 1 | -1,
): number | null {
  if (days === 0) return from;
  if (!supported(from)) return null;
  const { timeZone } = schedule;
  const whole = Math.floor(from);
  const local = toLocal(whole, timeZone);
  let day = dayNumber(local.year, local.month, local.day);
  // No more working days than dates are left, which answers an absurd count at once.
  if (days > (direction === 1 ? END_DAY - day : day - MIN_DAY)) return null;
  let left = days;
  for (let quiet = 0; left > 0; ) {
    day += direction;
    if (day < MIN_DAY || day >= END_DAY) return null;
    if (works(schedule, day)) {
      left--;
      quiet = 0;
    } else if (++quiet === QUIET_DAYS) {
      return null;
    }
  }
  const belowMinute = local.second * 1000 + (from - Math.floor(from / 1000) * 1000);
  const moment = toEpoch(day, local.hour * 60 + local.minute, timeZone) + belowMinute;
  return supported(moment) ? moment : null;
}

/**
 * The working days after day `from` up to and including day `to`; backwards, minus those from `to`
 * up to but not including `from`.
 */
export function workingDaysBetween(schedule: CompiledSchedule, from: number, to: number): number {
  const forward = from <= to;
  const last = forward ? to : from - 1;
  let count = 0;
  for (let day = forward ? from + 1 : to; day <= last; day++) {
    if (works(schedule, day)) count++;
  }
  return forward ? count : 0 - count;
}
