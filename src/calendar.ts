// Calendar maths on day numbers: whole days since 1970-01-01. No time zones.
import type { Weekday } from "./types";

/** The length of a day without clock changes. */
export const MS_PER_DAY: number = 86_400_000;

/** The days of the week, Monday first. */
export const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** The day number of a calendar date; `month` is 1 to 12. */
export function dayNumber(year: number, month: number, day: number): number {
  // Not Date.UTC, which reads the years 0 to 99 as 1900 to 1999.
  return new Date(0).setUTCFullYear(year, month - 1, day) / MS_PER_DAY;
}

/** The calendar date of a day number; `month` is 1 to 12. */
export function fromDayNumber(n: number): { year: number; month: number; day: number } {
  const date = new Date(n * MS_PER_DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** The weekday of a day number: 0 is Monday, 6 is Sunday. */
export function weekdayIndex(n: number): number {
  // Day 0 was a Thursday (3). The second "+ 7" keeps days before 1970 positive.
  return (((n + 3) % 7) + 7) % 7;
}

/** A day number as `YYYY-MM-DD`. */
export function formatDate(n: number): string {
  const { year, month, day } = fromDayNumber(n);
  const pad = (value: number, width: number): string => String(value).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** The day number of a real date written exactly as `YYYY-MM-DD`, else `null`. */
export function parseDate(s: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  const n = dayNumber(Number(match[1]), Number(match[2]), Number(match[3]));
  // A date that does not exist rolls over (02-30 becomes 03-02) and no longer matches.
  return formatDate(n) === s ? n : null;
}
