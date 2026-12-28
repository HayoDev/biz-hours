/**
 * A day of the week, as written in a schedule.
 *
 * @example
 * import type { Weekday } from "biz-hours";
 *
 * const closedOn: Weekday[] = ["sun"];
 */
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

type Hour =
  | "00"
  | "01"
  | "02"
  | "03"
  | "04"
  | "05"
  | "06"
  | "07"
  | "08"
  | "09"
  | "10"
  | "11"
  | "12"
  | "13"
  | "14"
  | "15"
  | "16"
  | "17"
  | "18"
  | "19"
  | "20"
  | "21"
  | "22"
  | "23";

/**
 * One opening period in 24-hour wall-clock time, written `HH:MM-HH:MM`. The end may be `24:00`;
 * an end at or before the start runs into the next day.
 *
 * @example
 * import type { RangeString } from "biz-hours";
 *
 * const lateShift: RangeString = "18:00-02:00";
 */
export type RangeString = `${Hour}:${string}-${Hour | "24"}:${string}`;

/**
 * The opening periods of each day of a week. A day that is missing, or has an empty list, is closed.
 *
 * @example
 * import type { WeekHours } from "biz-hours";
 *
 * const week: WeekHours = { mon: ["09:00-18:00"], sat: ["10:00-14:00"] };
 */
export type WeekHours = { readonly [D in Weekday]?: readonly RangeString[] };

/**
 * When a place is open, as plain JSON. An exception is keyed by a date (`YYYY-MM-DD`) or an
 * inclusive span (`YYYY-MM-DD/YYYY-MM-DD`) and replaces the regular hours there. A list closes or
 * changes each of those days; a span may instead hold a whole week.
 *
 * @example
 * import type { ScheduleDefinition } from "biz-hours";
 *
 * const bikeShop: ScheduleDefinition = {
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"], sat: ["10:00-14:00"] },
 *   exceptions: {
 *     "2027-12-24": ["09:00-13:00"],
 *     "2027-07-12/2027-07-25": [],
 *     "2027-04-01/2027-06-30": { mon: ["09:00-21:00"], sun: ["10:00-18:00"] },
 *   },
 * };
 */
export interface ScheduleDefinition {
  /** An IANA time zone name, such as `Europe/Stockholm`. */
  timeZone: string;
  /** The regular week. */
  week: WeekHours;
  /** Dates and spans that differ from the regular week. Only a span can hold a week. */
  exceptions?: { readonly [dateOrSpan: string]: readonly RangeString[] | WeekHours };
}

/**
 * One thing wrong with a schedule definition: where it is, and what to do about it.
 *
 * @example
 * import type { Issue } from "biz-hours";
 *
 * const issue: Issue = { path: "week.fri[1]", message: "end is not a valid time" };
 * console.log(`${issue.path}: ${issue.message}`);
 */
export interface Issue {
  /** The place in the definition, such as `week.fri[1]`; empty for the definition itself. */
  path: string;
  /** What is wrong there. */
  message: string;
}

/**
 * What the library needs of a `Temporal.Instant`, native or from a polyfill.
 *
 * @example
 * import type { InstantLike } from "biz-hours";
 *
 * const at: InstantLike = Temporal.Now.instant();
 */
export interface InstantLike {
  readonly epochMilliseconds: number;
  toZonedDateTimeISO(timeZone: string): unknown;
}

/**
 * What the library needs of a `Temporal.ZonedDateTime`, native or from a polyfill.
 *
 * @example
 * import type { ZonedDateTimeLike } from "biz-hours";
 *
 * const at: ZonedDateTimeLike = Temporal.Now.zonedDateTimeISO("Europe/Stockholm");
 */
export interface ZonedDateTimeLike {
  readonly epochMilliseconds: number;
  readonly timeZoneId: string;
  toInstant(): unknown;
}

/**
 * What the library needs of a `Temporal.PlainDate`, native or from a polyfill.
 *
 * @example
 * import type { PlainDateLike } from "biz-hours";
 *
 * const date: PlainDateLike = Temporal.PlainDate.from("2027-01-04");
 */
export interface PlainDateLike {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  toString(options?: { calendarName?: "never" }): string;
}

/**
 * A moment in time: a `Date`, a number of epoch milliseconds, or a Temporal value.
 *
 * @example
 * import type { MomentInput } from "biz-hours";
 *
 * const at: MomentInput = new Date("2027-01-04T08:00Z");
 */
export type MomentInput = Date | number | InstantLike | ZonedDateTimeLike;

/**
 * The type a moment comes back as: the same kind as the one passed in.
 *
 * @example
 * import type { Mirror } from "biz-hours";
 *
 * const next: Mirror<1800000000000> = 1800003600000;
 */
export type Mirror<T> = T extends number ? number : T;
