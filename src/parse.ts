// Validates a schedule definition and compiles it to minute ranges and an exception lookup.
import { parseDate, WEEKDAYS, weekdayIndex } from "./calendar";
import { isValidTimeZone } from "./timezone";
import type { Issue } from "./types";

/** Minutes from 00:00 of the day the range starts on: 0 <= start < 1440 and start < end. */
export interface MinuteRange {
  start: number;
  end: number;
}

type Week = readonly (readonly MinuteRange[])[];

/** A definition ready to be queried. Days are day numbers. */
export interface CompiledSchedule {
  readonly timeZone: string;
  /** Monday first; each day sorted and merged. */
  readonly week: Week;
  /** The ranges that start on a day. `exception`: a list supplied them. `season`: whose week did. */
  rangesOn(day: number): {
    ranges: readonly MinuteRange[];
    exception: boolean;
    season: string | null;
  };
  /** The weekly pattern in force on a day, ignoring list-valued exceptions. */
  weekOn(day: number): { week: Week; season: string | null };
}

interface Span {
  key: string;
  first: number;
  last: number;
}

type SpanValue = Span & ({ list: readonly MinuteRange[] } | { week: Week });

/**
 * The error thrown for a bad definition; `issues` lists everything wrong with it.
 *
 * @example
 * import { OpeningHoursError, openingHours } from "biz-hours";
 *
 * try {
 *   openingHours({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:60"] } });
 * } catch (error) {
 *   if (error instanceof OpeningHoursError) console.log(error.issues[0]?.path); // "week.mon[0]"
 * }
 */
export class OpeningHoursError extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    const lines = issues.map(({ path, message }) => `\n- ${path ? `${path}: ` : ""}${message}`);
    super(`Invalid opening hours:${lines.join("")}`);
    this.name = "OpeningHoursError";
    this.issues = issues;
  }
}

const RANGE = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/;

/** A range in minutes, or what is wrong with it. */
function readRange(s: unknown): MinuteRange | string[] {
  const match = typeof s === "string" ? RANGE.exec(s) : null;
  if (!match) return ["not a range in HH:MM-HH:MM form"];
  const [startHour, startMinute, endHour, endMinute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const wrong: string[] = [];
  if (startHour > 23 || startMinute > 59) wrong.push("start is not a valid time");
  if (end > 1440 || endMinute > 59) wrong.push("end is not a valid time");
  if (wrong.length > 0) return wrong;
  return { start, end: end <= start ? end + 1440 : end };
}

/** One `HH:MM-HH:MM` range in minutes, or `null` if it is not one. */
export function parseRange(s: unknown): MinuteRange | null {
  const range = readRange(s);
  return Array.isArray(range) ? null : range;
}

/** Whether a value is a plain object, not an array, `null`, `Map` or `Date`. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

/** The ranges of one day, sorted, with overlapping and touching ones merged. */
function readList(list: readonly unknown[], path: string, issues: Issue[]): MinuteRange[] {
  const ranges: MinuteRange[] = [];
  // By index, so that a hole in the array is reported too.
  for (let i = 0; i < list.length; i++) {
    const range = readRange(list[i]);
    if (Array.isArray(range)) {
      for (const message of range) issues.push({ path: `${path}[${i}]`, message });
    } else {
      ranges.push(range);
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: MinuteRange[] = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }
  return merged;
}

/** The ranges of a week, Monday first; problems are added to `issues`. */
function readWeek(week: Record<string, unknown>, path: string, issues: Issue[]): Week {
  const days: MinuteRange[][] = WEEKDAYS.map(() => []);
  for (const name of Object.keys(week)) {
    const dayPath = `${path}.${name}`;
    const index = (WEEKDAYS as readonly string[]).indexOf(name);
    const list = week[name];
    if (index < 0) {
      const message = "unknown day; use mon, tue, wed, thu, fri, sat or sun";
      issues.push({ path: dayPath, message });
    } else if (Array.isArray(list)) {
      days[index] = readList(list, dayPath, issues);
    } else if (list !== undefined) {
      issues.push({ path: dayPath, message: "must be a list of ranges" });
    }
  }
  return days;
}

const KEY = /^\d{4}-\d{2}-\d{2}(\/\d{4}-\d{2}-\d{2})?$/;

/** The first and last day of an exception key, or what is wrong with it. */
function readKey(key: string): Span | string {
  if (!KEY.test(key)) return "not a date (YYYY-MM-DD) or a span (YYYY-MM-DD/YYYY-MM-DD)";
  const [from = "", to = from] = key.split("/");
  const first = parseDate(from);
  const last = parseDate(to);
  if (first === null || last === null) return "not a real calendar date";
  if (last < first) return "span ends before it starts";
  return { key, first, last };
}

/** Whether two spans share days without either one holding the other. */
function partlyOverlap(a: Span, b: Span): boolean {
  if (a.last < b.first || b.last < a.first) return false;
  const aHoldsB = a.first <= b.first && a.last >= b.last;
  const bHoldsA = b.first <= a.first && b.last >= a.last;
  return !aHoldsB && !bHoldsA;
}

/** The exceptions, split into single dates and spans; problems are added to `issues`. */
function readExceptions(
  exceptions: Record<string, unknown>,
  issues: Issue[],
): { dates: Map<number, readonly MinuteRange[]>; spans: SpanValue[] } {
  const dates = new Map<number, readonly MinuteRange[]>();
  const spans: SpanValue[] = [];
  const seen: Span[] = [];
  for (const key of Object.keys(exceptions)) {
    const path = `exceptions[${JSON.stringify(key)}]`;
    const read = readKey(key);
    const span = typeof read === "string" ? null : read;
    const isSpan = key.includes("/");
    if (typeof read === "string") {
      issues.push({ path, message: read });
    } else if (isSpan) {
      // One is enough to fix it, and one per pair would grow with the square of the spans.
      const other = seen.find((earlier) => partlyOverlap(earlier, read));
      if (other) issues.push({ path, message: `partly overlaps the span "${other.key}"` });
      seen.push(read);
    }

    const value = exceptions[key];
    if (Array.isArray(value)) {
      const list = readList(value, path, issues);
      if (span && isSpan) spans.push({ ...span, list });
      else if (span) dates.set(span.first, list);
    } else if (!isObject(value)) {
      issues.push({ path, message: "must be a list of ranges or a week" });
    } else if (span && !isSpan) {
      issues.push({ path, message: "a single date takes a list of ranges, not a week" });
    } else {
      const week = readWeek(value, path, issues);
      if (span) spans.push({ ...span, week });
    }
  }
  // Shortest first, so the first span that covers a day is the innermost one.
  spans.sort((a, b) => a.last - a.first - (b.last - b.first));
  return { dates, spans };
}

/** The queryable schedule over the compiled tables. */
function toSchedule(
  timeZone: string,
  week: Week,
  dates: ReadonlyMap<number, readonly MinuteRange[]>,
  spans: readonly SpanValue[],
): CompiledSchedule {
  const covers = (span: Span, day: number): boolean => span.first <= day && day <= span.last;
  const pick = (from: Week, day: number): readonly MinuteRange[] => from[weekdayIndex(day)] ?? [];
  return {
    timeZone,
    week,
    rangesOn(day) {
      const date = dates.get(day);
      if (date) return { ranges: date, exception: true, season: null };
      const span = spans.find((s) => covers(s, day));
      if (!span) return { ranges: pick(week, day), exception: false, season: null };
      if ("list" in span) return { ranges: span.list, exception: true, season: null };
      return { ranges: pick(span.week, day), exception: false, season: span.key };
    },
    weekOn(day) {
      for (const span of spans) {
        if ("week" in span && covers(span, day)) return { week: span.week, season: span.key };
      }
      return { week, season: null };
    },
  };
}

/**
 * Reads a definition once, so that what is checked is exactly what is compiled. The schedule is
 * only meaningful when there are no issues.
 */
function read(def: unknown): { issues: Issue[]; schedule: CompiledSchedule } {
  const issues: Issue[] = [];
  const report = (path: string, message: string): void => {
    issues.push({ path, message });
  };
  let timeZone = "";
  let week: Week = [];
  let exceptions: ReturnType<typeof readExceptions> = { dates: new Map(), spans: [] };

  if (!isObject(def)) {
    report("", "definition must be an object");
  } else {
    const zone = def.timeZone;
    if (typeof zone !== "string") report("timeZone", "timeZone is required");
    else if (!isValidTimeZone(zone)) report("timeZone", `"${zone}" is not an IANA time zone`);
    else timeZone = zone;

    const regular = def.week;
    if (regular === undefined) report("week", "week is required");
    else if (!isObject(regular)) report("week", "week must be an object");
    else week = readWeek(regular, "week", issues);

    const special = def.exceptions;
    if (isObject(special)) exceptions = readExceptions(special, issues);
    else if (special !== undefined) report("exceptions", "exceptions must be an object");

    for (const name of Object.keys(def)) {
      if (!["timeZone", "week", "exceptions"].includes(name)) report(name, "unknown property");
    }
  }

  return { issues, schedule: toSchedule(timeZone, week, exceptions.dates, exceptions.spans) };
}

/**
 * Lists everything wrong with a schedule definition without throwing, for checking data that a
 * person typed in. An empty list means the definition is valid.
 *
 * @example
 * import { validate } from "biz-hours";
 *
 * validate({ timeZone: "Europe/Stockholm", week: { fri: ["09:00-25:00"] } });
 * // [{ path: "week.fri[0]", message: "end is not a valid time" }]
 */
export function validate(def: unknown): Issue[] {
  return read(def).issues;
}

/** Compiles a definition, copying all it needs; throws `OpeningHoursError` if it is not valid. */
export function compile(def: unknown): CompiledSchedule {
  const { issues, schedule } = read(def);
  if (issues.length > 0) throw new OpeningHoursError(issues);
  return schedule;
}
