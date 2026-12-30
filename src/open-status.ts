// Whether a place is open right now, what changes next, and when that answer goes out of date.
import { dayNumber, MS_PER_DAY } from "./calendar";
import { describeValue, readMoment } from "./moment";
import { openingHours } from "./schedule";
import { toEpoch, toLocal } from "./timezone";
import type { Change, MomentInput, OpeningHours, ScheduleDefinition } from "./types";

/**
 * How long before a change it counts as soon; the two parts add up.
 *
 * @example
 * import type { Soon } from "biz-hours/status";
 *
 * const lastOrders: Soon = { hours: 1, minutes: 30 };
 */
export interface Soon {
  hours?: number;
  minutes?: number;
}

/**
 * The options of `openStatus`.
 *
 * @example
 * import type { StatusOptions } from "biz-hours/status";
 *
 * const options: StatusOptions = { closingSoon: { minutes: 30 } };
 */
export interface StatusOptions {
  /** The moment to answer for; now if left out. */
  at?: MomentInput;
  /** How long before closing the state is `closing-soon`; never if left out or zero. */
  closingSoon?: Soon;
  /** How long before opening the state is `opening-soon`; never if left out or zero. */
  openingSoon?: Soon;
}

/**
 * Open or closed, and whether that is about to change.
 *
 * @example
 * import type { StatusState } from "biz-hours/status";
 *
 * const state: StatusState = "closing-soon";
 */
export type StatusState = "open" | "closing-soon" | "closed" | "opening-soon";

/**
 * The status of a place at one moment, as returned by `openStatus`.
 *
 * @example
 * import { openStatus } from "biz-hours/status";
 *
 * const { state, change } = openStatus({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"] },
 * });
 * console.log(state, change?.type, change?.at.toISOString());
 */
export interface OpenStatus {
  state: StatusState;
  isOpen: boolean;
  /** Equal to `hours.nextChange(at)`, with `at` as a `Date`. */
  change: Change<Date> | null;
  /**
   * When to ask again, as the status or the day of the change may differ then; `null` if never, or
   * if the next change is more than 366 days ahead.
   */
  nextUpdate: Date | null;
  /** The moment the status is for. */
  at: Date;
  /** The zone of the place. */
  timeZone: string;
}

/**
 * A schedule as plain JSON, or the object `openingHours` made of one.
 *
 * @example
 * import type { HoursInput } from "biz-hours/status";
 *
 * const hours: HoursInput = { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } };
 */
export type HoursInput = ScheduleDefinition | OpeningHours;

const read = new WeakMap<ScheduleDefinition, OpeningHours>();

/** The object for either input; a definition is read once. */
export function toOpeningHours(hours: HoursInput): OpeningHours {
  if (typeof (hours as Partial<OpeningHours> | null | undefined)?.isOpen === "function") {
    return hours as OpeningHours;
  }
  const def = hours as ScheduleDefinition;
  let result = read.get(def);
  if (!result) {
    result = openingHours(def);
    read.set(def, result);
  }
  return result;
}

/** A soon option in whole milliseconds, `0` if left out; throws `TypeError` for no duration. */
function lengthOf(soon: Soon | undefined, name: "closingSoon" | "openingSoon"): number {
  if (soon === undefined) return 0;
  const refuse = (got: string): TypeError =>
    new TypeError(`${name} must be a duration such as { minutes: 30 }${got}`);
  if (typeof soon !== "object" || soon === null) throw refuse(`, got ${describeValue(soon)}`);
  const part = (key: "hours" | "minutes"): number => {
    const value = soon[key] ?? 0;
    if (Number.isFinite(value) && value >= 0) return value;
    // A number says more as itself than as "a number".
    const got = typeof value === "number" ? String(value) : describeValue(value);
    throw refuse(`; each part must be a finite number of 0 or more, got ${key}: ${got}`);
  };
  // Whole, so that the moment the period starts survives being held in a `Date`.
  return Math.round(part("hours") * 3_600_000 + part("minutes") * 60_000);
}

/** The first moment after `at` at which the state or the day named for the change can differ. */
function updateAfter(at: number, change: Change<Date>, soon: number, timeZone: string): Date {
  const end = change.at.getTime();
  const { year, month, day } = toLocal(end, timeZone);
  const date = dayNumber(year, month, day);
  // The midnights that make the change "today", "tomorrow" and a weekday.
  const moments = [0, 1, 6].map((before) => toEpoch(date - before, 0, timeZone));
  moments.push(end);
  if (soon > 0) moments.push(end - soon);
  // A closing more than a day away is not named by its time.
  if (change.type === "closes") moments.push(end - MS_PER_DAY);
  return new Date(Math.min(...moments.filter((moment) => moment > at)));
}

/**
 * The status of a place at a moment, or now. Throws `OpeningHoursError` for a schedule that is not
 * valid, and `TypeError` for a moment or a soon length it cannot follow.
 *
 * @example
 * import { openStatus } from "biz-hours/status";
 *
 * const status = openStatus(
 *   { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
 *   { at: new Date("2027-01-04T17:45+01:00"), closingSoon: { minutes: 30 } },
 * );
 * console.log(status.state); // "closing-soon"
 */
export function openStatus(hours: HoursInput, options: StatusOptions = {}): OpenStatus {
  const place = toOpeningHours(hours);
  const { timeZone } = place;
  const closingSoon = lengthOf(options.closingSoon, "closingSoon");
  const openingSoon = lengthOf(options.openingSoon, "openingSoon");
  const at = new Date(readMoment(options.at, timeZone).ms);
  const isOpen = place.isOpen(at);
  const change = place.nextChange(at);

  let state: StatusState = isOpen ? "open" : "closed";
  let nextUpdate: Date | null = null;
  if (change) {
    const closes = change.type === "closes";
    const soon = closes ? closingSoon : openingSoon;
    if (soon > 0 && change.at.getTime() - at.getTime() <= soon) {
      state = closes ? "closing-soon" : "opening-soon";
    }
    nextUpdate = updateAfter(at.getTime(), change, soon, timeZone);
  }
  return { state, isOpen, change, nextUpdate, at, timeZone };
}
