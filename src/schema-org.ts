// Entry point `biz-hours/schema-org`: a definition to and from schema.org opening hours.
import { parseDate, WEEKDAYS } from "./calendar";
import { compile, type MinuteRange, parseRange, validate } from "./parse";
import type { Issue, RangeString, ScheduleDefinition, Weekday, WeekHours } from "./types";

/**
 * One schema.org `OpeningHoursSpecification`, as `toSchemaOrg` writes it. `opens` and `closes` both
 * `00:00` mean closed, and a `closes` before `opens` is on the next day.
 *
 * @example
 * import type { OpeningHoursSpecification } from "biz-hours/schema-org";
 *
 * const monday: OpeningHoursSpecification = {
 *   "@type": "OpeningHoursSpecification",
 *   dayOfWeek: ["https://schema.org/Monday"],
 *   opens: "09:00",
 *   closes: "18:00",
 * };
 */
export interface OpeningHoursSpecification {
  "@type": "OpeningHoursSpecification";
  /** The days, as `https://schema.org/Monday`; left out for a date or a span of dates. */
  dayOfWeek?: string[];
  /** When the period starts, as `HH:MM`. */
  opens: string;
  /** When it ends, as `HH:MM`. */
  closes: string;
  /** The first date the entry is for, as `YYYY-MM-DD`; left out for the regular week. */
  validFrom?: string;
  /** The last date the entry is for, as `YYYY-MM-DD`. */
  validThrough?: string;
}

const DAY_NAMES: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

interface Times {
  opens: string;
  closes: string;
}

const CLOSED: Times = { opens: "00:00", closes: "00:00" };

const dayUrl = (day: Weekday): string => `https://schema.org/${DAY_NAMES[day]}`;

const clock = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** The times of a range that is known to be valid. */
function times(range: RangeString): Times {
  const { start, end } = parseRange(range) as MinuteRange;
  // All day cannot be written as 00:00 to 00:00, which means closed.
  const allDay = start === 0 && end === 1440;
  return { opens: clock(start), closes: allDay ? "23:59" : clock(end % 1440) };
}

/** One entry for each distinct range of a week, listing the days that have it. */
function weekEntries(week: WeekHours, listClosed: boolean): OpeningHoursSpecification[] {
  const entries = new Map<string, OpeningHoursSpecification & { dayOfWeek: string[] }>();
  const closed: string[] = [];
  for (const day of WEEKDAYS) {
    const ranges = week[day] ?? [];
    if (ranges.length === 0) closed.push(dayUrl(day));
    for (const range of ranges) {
      const { opens, closes } = times(range);
      const key = `${opens}-${closes}`;
      let entry = entries.get(key);
      if (!entry) {
        entry = { "@type": "OpeningHoursSpecification", dayOfWeek: [], opens, closes };
        entries.set(key, entry);
      }
      if (!entry.dayOfWeek.includes(dayUrl(day))) entry.dayOfWeek.push(dayUrl(day));
    }
  }
  const result: OpeningHoursSpecification[] = [...entries.values()];
  if (listClosed && closed.length > 0) {
    result.push({ "@type": "OpeningHoursSpecification", dayOfWeek: closed, ...CLOSED });
  }
  return result;
}

/**
 * A definition as schema.org opening hours, to spread into the JSON-LD of a local business. It holds
 * the regular week, then the seasonal weeks, then the closed and changed dates. The time zone is not
 * part of the result. Throws `OpeningHoursError` for an invalid definition.
 *
 * @example
 * import { toSchemaOrg } from "biz-hours/schema-org";
 *
 * const jsonLd = {
 *   "@context": "https://schema.org",
 *   "@type": "Store",
 *   name: "A bike shop",
 *   ...toSchemaOrg({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } }),
 * };
 * console.log(jsonLd.openingHoursSpecification[0]?.opens); // "09:00"
 */
export function toSchemaOrg(def: ScheduleDefinition): {
  openingHoursSpecification: OpeningHoursSpecification[];
} {
  compile(def);
  const exceptions = def.exceptions ?? {};
  const seasons: OpeningHoursSpecification[] = [];
  const dated: OpeningHoursSpecification[] = [];
  for (const [key, value] of Object.entries(exceptions)) {
    const [validFrom = "", validThrough = validFrom] = key.split("/");
    const dates = { validFrom, validThrough };
    if (!Array.isArray(value)) {
      for (const entry of weekEntries(value as WeekHours, true)) {
        seasons.push({ ...entry, ...dates });
      }
      continue;
    }
    // A single date overrides a span of just that day, and both would be read back as one.
    if (key !== validFrom && validFrom === validThrough && Array.isArray(exceptions[validFrom])) {
      continue;
    }
    const ranges = value as readonly RangeString[];
    for (const range of ranges.length > 0 ? ranges.map(times) : [CLOSED]) {
      dated.push({ "@type": "OpeningHoursSpecification", ...range, ...dates });
    }
  }
  return {
    openingHoursSpecification: [...weekEntries(def.week, false), ...seasons, ...dated],
  };
}

const DAYS: ReadonlyMap<unknown, Weekday> = new Map(
  WEEKDAYS.flatMap((day) =>
    ["https://schema.org/", "http://schema.org/", ""].map(
      (prefix) => [prefix + DAY_NAMES[day], day] as const,
    ),
  ),
);

const TIME = /^([01]\d|2[0-3]):[0-5]\d(:00)?$/;

/** What one entry says: which days and dates, and the range, or `null` for closed. */
interface Entry {
  days: Weekday[] | null;
  dates: { from: string; through: string } | null;
  range: RangeString | null;
}

/** The days of a `dayOfWeek` value. */
function readDays(value: unknown, path: string, issues: Issue[]): Weekday[] {
  const names: unknown[] = Array.isArray(value) ? value : [value];
  if (names.length === 0) {
    issues.push({ path, message: "dayOfWeek lists no day; name at least one, or leave it out" });
  }
  const days: Weekday[] = [];
  for (const name of names) {
    const day = DAYS.get(name);
    if (day) {
      if (!days.includes(day)) days.push(day);
    } else if (typeof name === "string") {
      issues.push({ path, message: `"${name}" is not a schema.org day of the week` });
    } else {
      // Not shown: serialising a deeply nested value overflows the stack.
      issues.push({ path, message: "dayOfWeek must be a day name or a list of day names" });
    }
  }
  return days;
}

/** The range of `opens` and `closes`; `null` for closed, or when an issue was added. */
function readTimes(
  opens: unknown,
  closes: unknown,
  path: string,
  issues: Issue[],
): RangeString | null {
  if (opens === undefined && closes === undefined) return null;
  const read = (value: unknown, name: string): string | null => {
    if (typeof value === "string" && TIME.test(value)) return value.slice(0, 5);
    issues.push({ path: `${path}.${name}`, message: `${name} is not a valid time` });
    return null;
  };
  const start = read(opens, "opens");
  const end = read(closes, "closes");
  if (start === null || end === null) return null;
  if (start === "00:00" && end === "00:00") return null;
  const allDay = start === "00:00" && end === "23:59";
  return `${start}-${allDay ? "24:00" : end}` as RangeString;
}

/** One entry of the input, or `null` with the reasons added to `issues`. */
function readEntry(spec: unknown, path: string, issues: Issue[]): Entry | null {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) {
    issues.push({ path, message: "expected an OpeningHoursSpecification object" });
    return null;
  }
  const { dayOfWeek, opens, closes, validFrom, validThrough } = spec as Record<string, unknown>;
  const before = issues.length;
  const days = dayOfWeek === undefined ? null : readDays(dayOfWeek, `${path}.dayOfWeek`, issues);

  let dates: Entry["dates"] = null;
  if ((validFrom === undefined) !== (validThrough === undefined)) {
    issues.push({ path, message: "validFrom and validThrough must both be given" });
  } else if (validFrom !== undefined) {
    const read = (value: unknown, name: string): string => {
      if (typeof value === "string" && parseDate(value) !== null) return value;
      issues.push({ path: `${path}.${name}`, message: `${name} is not a date (YYYY-MM-DD)` });
      return "";
    };
    dates = { from: read(validFrom, "validFrom"), through: read(validThrough, "validThrough") };
  } else if (days === null) {
    issues.push({ path, message: "needs dayOfWeek, or validFrom and validThrough" });
  }

  const range = readTimes(opens, closes, path, issues);
  return issues.length === before ? { days, dates, range } : null;
}

/** The definition that entries without issues describe. */
function assemble(entries: readonly (Entry | null)[], issues: Issue[]) {
  type Week = Partial<Record<Weekday, RangeString[]>>;
  const week: Week = {};
  const lists = new Map<string, RangeString[]>();
  const seasons = new Map<string, Week>();
  const closed = new Set<string>();
  const open = new Set<string>();
  /** Notes what an entry says of its days or date; an issue if an earlier one said otherwise. */
  const claim = (keys: readonly string[], range: RangeString | null, index: number): void => {
    const [same, opposite] = range === null ? [closed, open] : [open, closed];
    if (keys.some((key) => opposite.has(key))) {
      issues.push({ path: `[${index}]`, message: "closed in one entry and open in another" });
    }
    for (const key of keys) same.add(key);
  };
  const addToDays = (to: Week, days: readonly Weekday[], range: RangeString | null): void => {
    if (range === null) return;
    for (const day of days) {
      to[day] ??= [];
      to[day].push(range);
    }
  };

  entries.forEach((entry, index) => {
    if (!entry) return;
    const { days, dates, range } = entry;
    if (!dates) {
      claim(days ?? [], range, index);
      addToDays(week, days ?? [], range);
      return;
    }
    const span = `${dates.from}/${dates.through}`;
    const listKey = dates.from === dates.through ? dates.from : span;
    // With equal dates the two kinds have different keys, the date and the span.
    if (dates.from !== dates.through && (days === null ? seasons : lists).has(span)) {
      const message = "this span has entries with and without dayOfWeek";
      issues.push({ path: `[${index}]`, message });
    } else if (days === null) {
      claim([listKey], range, index);
      const list = lists.get(listKey) ?? [];
      if (range !== null) list.push(range);
      lists.set(listKey, list);
    } else {
      claim(
        days.map((day) => `${span} ${day}`),
        range,
        index,
      );
      const season = seasons.get(span) ?? {};
      addToDays(season, days, range);
      seasons.set(span, season);
    }
  });

  const exceptions = Object.fromEntries<RangeString[] | Week>([...seasons, ...lists]);
  return { week, exceptions };
}

/**
 * Reads schema.org opening hours, such as the `openingHoursSpecification` of a JSON-LD block, into a
 * definition. The data names no time zone, so give the one the place is in. Reading is strict: an
 * entry that cannot be read without guessing is an issue, with its index in the path. An entry is
 * closed when `opens` and `closes` are both `00:00`, or both left out. A day or date that one entry
 * closes and another gives hours is an issue.
 *
 * @example
 * import { fromSchemaOrg } from "biz-hours/schema-org";
 *
 * const result = fromSchemaOrg([{ dayOfWeek: "Monday", opens: "09:00", closes: "18:00" }], {
 *   timeZone: "Europe/Stockholm",
 * });
 * if (result.ok) console.log(result.definition.week.mon); // ["09:00-18:00"]
 * else console.log(result.issues);
 */
export function fromSchemaOrg(
  specs: unknown,
  options: { timeZone: string },
): { ok: true; definition: ScheduleDefinition } | { ok: false; issues: Issue[] } {
  if (!Array.isArray(specs)) {
    const message = "expected a list of OpeningHoursSpecification objects";
    return { ok: false, issues: [{ path: "", message }] };
  }
  const issues: Issue[] = [];
  // Array.from, so that a hole in the array is reported too.
  const entries = Array.from(specs, (spec, i) => readEntry(spec, `[${i}]`, issues));
  const { week, exceptions } = assemble(entries, issues);
  const definition: ScheduleDefinition = { timeZone: options.timeZone, week };
  if (Object.keys(exceptions).length > 0) definition.exceptions = exceptions;
  // Returned or passed on as a list: spreading it into a call overflows the stack when it is long.
  const found = issues.length > 0 ? issues : validate(definition);
  return found.length === 0 ? { ok: true, definition } : { ok: false, issues: found };
}
