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
 * What the library needs of a `Temporal.PlainDate`, native or from a polyfill. Its tag keeps out
 * look-alikes such as a `Temporal.PlainDateTime` or a `{ year, month, day }` object.
 *
 * @example
 * import type { PlainDateLike } from "biz-hours";
 *
 * const date: PlainDateLike = Temporal.PlainDate.from("2027-01-04");
 */
export interface PlainDateLike {
  readonly [Symbol.toStringTag]: "Temporal.PlainDate";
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

/**
 * The next time a place opens or closes, and which of the two it is.
 *
 * @example
 * import type { Change } from "biz-hours";
 *
 * const change: Change<Date> = { type: "closes", at: new Date("2027-01-04T17:00Z") };
 */
export interface Change<M> {
  /** What happens then. */
  type: "opens" | "closes";
  /** When it happens. */
  at: M;
}

/**
 * One opening period as it is displayed, in 24-hour wall-clock time written `HH:MM`.
 *
 * @example
 * import type { DisplayRange } from "biz-hours";
 *
 * const lateShift: DisplayRange = { start: "18:00", end: "02:00", endsNextDay: true };
 * console.log(`${lateShift.start}-${lateShift.end}`); // "18:00-02:00"
 */
export interface DisplayRange {
  /** When the period starts. */
  start: string;
  /** When it ends; `24:00` is the midnight that ends the day it starts on. */
  end: string;
  /** Whether it runs past midnight into the next day. */
  endsNextDay: boolean;
}

/**
 * The hours of one calendar date: the periods that start on it.
 *
 * @example
 * import { type DayHours, openingHours } from "biz-hours";
 *
 * const bikeShop = openingHours({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"] },
 * });
 * const monday: DayHours = bikeShop.on("2027-01-04");
 * console.log(monday.ranges); // [{ start: "09:00", end: "18:00", endsNextDay: false }]
 */
export interface DayHours {
  /** The date, as `YYYY-MM-DD`. */
  date: string;
  /** The periods that start on the date, in order; empty when closed. */
  ranges: DisplayRange[];
  /** Whether a list-valued exception supplied the periods. */
  exception: boolean;
  /** The key of the span whose week supplied the periods, or `null`. */
  season: string | null;
}

/**
 * Consecutive days of a week that have the same hours.
 *
 * @example
 * import type { WeekRow } from "biz-hours";
 *
 * const weekend: WeekRow = { days: ["sat", "sun"], ranges: [] };
 * console.log(weekend.ranges.length === 0 ? "closed" : "open"); // "closed"
 */
export interface WeekRow {
  /** The days of the row, in week order. */
  days: Weekday[];
  /** The periods that start on each of them; empty when closed. */
  ranges: DisplayRange[];
}

/**
 * A calendar date: a `YYYY-MM-DD` string, a `Temporal.PlainDate`, or a moment, which means its date
 * in the schedule's time zone.
 *
 * @example
 * import type { DateInput } from "biz-hours";
 *
 * const dates: DateInput[] = ["2027-01-04", new Date("2027-01-04T08:00Z")];
 */
export type DateInput = string | PlainDateLike | MomentInput;

/**
 * An amount of working time: open time in hours and minutes, or a number of working days, which
 * are dates on which the place opens. Days cannot be combined with hours or minutes.
 *
 * @example
 * import type { WorkingTime } from "biz-hours";
 *
 * const turnaround: WorkingTime = { days: 3 };
 * const reply: WorkingTime = { hours: 1, minutes: 30 };
 */
export type WorkingTime =
  | { hours?: number; minutes?: number; days?: never }
  | { days: number; hours?: never; minutes?: never };

/**
 * The opening hours of one place, as returned by `openingHours`. Each moment query takes a moment,
 * or nothing for now, and answers with moments of the same kind (a `Date` for now). A place is open
 * at its opening moment and closed at its closing moment. A change more than 366 days ahead is
 * `null`. `on` and `week` give the hours to display. `add`, `subtract`, `between` and `daysBetween`
 * count in open time and working days.
 *
 * @example
 * import { type OpeningHours, openingHours } from "biz-hours";
 *
 * const bikeShop: OpeningHours = openingHours({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"] },
 * });
 * const change = bikeShop.nextChange(new Date("2027-01-04T10:00+01:00"));
 * console.log(change?.type, change?.at.toISOString()); // "closes" "2027-01-04T17:00:00.000Z"
 */
export interface OpeningHours {
  /** The time zone of the place. */
  readonly timeZone: string;
  /** Whether the place is open at a moment. */
  isOpen(at?: MomentInput): boolean;
  /** The next opening or closing after a moment. */
  nextChange(): Change<Date> | null;
  nextChange<T extends MomentInput>(at: T): Change<Mirror<T>> | null;
  /** The next opening strictly after a moment, skipping a period that is already running. */
  nextOpen(): Date | null;
  nextOpen<T extends MomentInput>(at: T): Mirror<T> | null;
  /** The end of the current period, or of the next one while the place is closed. */
  nextClose(): Date | null;
  nextClose<T extends MomentInput>(at: T): Mirror<T> | null;
  /**
   * The hours of a date, or of today in the schedule's zone. The end of a period that started the
   * evening before is not included. Throws `TypeError` for a value that names no date.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"] },
   *   exceptions: { "2027-12-24": ["09:00-13:00"] },
   * });
   * bikeShop.on("2027-12-24").exception; // true
   */
  on(date?: DateInput): DayHours;
  /**
   * The week, with consecutive days of equal hours in one row. Rows start at `weekStart` (`"mon"`
   * if left out) and do not wrap around. It is the regular week, or with `on` the week in force on
   * that date: the season's inside a season. Exceptions given as a list never show here. Throws
   * `TypeError` for an argument that is not an object, an unknown `weekStart` or an `on` that names
   * no date.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"] },
   * });
   * bikeShop.week({ weekStart: "mon" }).map((row) => row.days);
   * // [["mon", "tue"], ["wed", "thu", "fri", "sat", "sun"]]
   */
  week(options?: { weekStart?: Weekday; on?: DateInput }): WeekRow[];
  /**
   * The moment an amount of working time after `at`. Hours and minutes count only open time and
   * give the earliest such moment: using up a period ends at its closing. Days give the same
   * wall-clock time on a later working day, not counting the date of `at`. `null` when 366 days
   * pass without an opening or the answer is outside the years 101 to 9999. Throws `TypeError`
   * for an amount it cannot follow.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"] },
   * });
   * const ready = bikeShop.add(new Date("2027-01-04T17:00+01:00"), { hours: 2 });
   * ready?.toISOString(); // "2027-01-05T09:00:00.000Z", Tuesday 10:00 in Stockholm
   */
  add<T extends MomentInput>(at: T, amount: WorkingTime): Mirror<T> | null;
  /**
   * The mirror image of `add`: the latest moment from which the amount remains until `at`, so
   * using up a period ends at its opening.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"] },
   * });
   * const latest = bikeShop.subtract(new Date("2027-01-05T10:00+01:00"), { hours: 2 });
   * latest?.toISOString(); // "2027-01-04T16:00:00.000Z", Monday 17:00 in Stockholm
   */
  subtract<T extends MomentInput>(at: T, amount: WorkingTime): Mirror<T> | null;
  /**
   * The open time from `a` to `b` in milliseconds, negative when `b` is before `a`. Throws
   * `TypeError` for moments more than 100 years apart.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"] },
   * });
   * const a = new Date("2027-01-04T17:00+01:00");
   * const b = new Date("2027-01-05T12:00+01:00");
   * bikeShop.between(a, b); // 3600000, one hour
   */
  between(a: MomentInput, b: MomentInput): number;
  /**
   * The working days after the date of `a` up to and including the date of `b`. When `b` is
   * before `a`, minus the working days from the date of `b` up to but not including that of `a`.
   *
   * @example
   * import { openingHours } from "biz-hours";
   *
   * const bikeShop = openingHours({
   *   timeZone: "Europe/Stockholm",
   *   week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"] },
   * });
   * bikeShop.daysBetween("2027-01-04", "2027-01-12"); // 3
   */
  daysBetween(a: DateInput, b: DateInput): number;
}
