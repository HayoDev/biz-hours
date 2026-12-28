// What the property tests share: the run count, and generated schedule definitions. Nothing here
// needs Temporal.
import * as fc from "fast-check";
import { validate } from "../src/parse";
import type { RangeString, ScheduleDefinition, Weekday, WeekHours } from "../src/types";

declare const process: { env: { FC_RUNS?: string } };

const MS_PER_DAY = 86_400_000;

/** The number of runs that `FC_RUNS` asks for: 500 if unset; throws for anything but 1, 2, 3... */
export function readRuns(value: string | undefined): number {
  if (value === undefined) return 500;
  if (/^[1-9]\d*$/.test(value)) return Number(value);
  throw new Error(
    `FC_RUNS must be a positive integer such as 5000, or unset for 500; got ${JSON.stringify(value)}`,
  );
}

/** How many times each property runs. */
export const RUNS: number = readRuns(process.env.FC_RUNS);

/** The Vitest timeout of one property, which grows with the run count. */
export const TIMEOUT: number = 60_000 + RUNS * 100;

export const ZONES = [
  "Europe/Stockholm",
  "America/New_York",
  "America/Sao_Paulo",
  "Australia/Lord_Howe",
  "Asia/Kathmandu",
  "Pacific/Apia",
  "UTC",
] as const;

const clock = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** A third of all minutes are at midnight or in the small hours, where zones change their clocks. */
const minuteOfDay = (...edges: number[]): fc.Arbitrary<number> =>
  fc.oneof(
    { weight: 2, arbitrary: fc.integer({ min: 0, max: 1439 }) },
    {
      weight: 1,
      arbitrary: fc.oneof(fc.constantFrom(0, ...edges), fc.integer({ min: 0, max: 210 })),
    },
  );

const range: fc.Arbitrary<RangeString> = fc
  .tuple(minuteOfDay(), minuteOfDay(1440))
  .map(([start, end]) => `${clock(start)}-${clock(end)}` as RangeString);

const day = (maxLength: number): fc.Arbitrary<RangeString[]> => fc.array(range, { maxLength });

const sevenDays = (list: fc.Arbitrary<readonly RangeString[]>): fc.Arbitrary<WeekHours> =>
  fc.record<Record<Weekday, readonly RangeString[]>>({
    mon: list,
    tue: list,
    wed: list,
    thu: list,
    fri: list,
    sat: list,
    sun: list,
  });

/**
 * A week with up to three ranges a day. Now and then one that is never open or always open, which
 * random ranges would not produce and which is what reaches the horizon.
 */
export const week: fc.Arbitrary<WeekHours> = fc.oneof(
  { weight: 10, arbitrary: sevenDays(day(3)) },
  { weight: 1, arbitrary: sevenDays(fc.constant([])) },
  { weight: 1, arbitrary: sevenDays(fc.constant(["00:00-24:00"])) },
);

/** An exception before it has a place in the calendar; `days` is `null` for a single date. */
const entry = fc.record({
  offset: fc.integer({ min: -29, max: 29 }),
  days: fc.option(fc.integer({ min: 1, max: 20 })),
  list: day(2),
  week: fc.option(week),
});

/**
 * Up to four exceptions within 30 days of a moment: single dates and spans of up to 20 days. In a
 * third of those with two or more spans, the second span is moved inside the first.
 */
export function exceptions(
  epochMs: number,
): fc.Arbitrary<NonNullable<ScheduleDefinition["exceptions"]>> {
  const today = Math.floor(epochMs / MS_PER_DAY);
  const date = (offset: number): string =>
    new Date((today + offset) * MS_PER_DAY).toISOString().slice(0, 10);
  return fc
    .record({
      entries: fc.array(entry, { maxLength: 4 }),
      nest: fc.integer({ min: 0, max: 2 }),
      at: fc.nat(19),
      length: fc.nat(19),
    })
    .map(({ entries, nest, at, length }) => {
      const placed = entries.map(({ offset, days, list, week }) => {
        const last = days === null ? offset : Math.min(offset + days - 1, 29);
        // Only a span can hold a week.
        return {
          first: offset,
          last,
          span: days !== null,
          value: days === null ? list : (week ?? list),
        };
      });
      const [outer, inner] = placed.filter((exception) => exception.span);
      if (nest === 0 && outer && inner) {
        // At least two days long, so that the inner span need not have the same key.
        outer.first = Math.min(outer.first, 28);
        outer.last = Math.max(outer.last, outer.first + 1);
        inner.first = outer.first + (at % (outer.last - outer.first + 1));
        inner.last = inner.first + (length % (outer.last - inner.first + 1));
      }
      return Object.fromEntries(
        placed.map(({ first, last, span, value }) => [
          span ? `${date(first)}/${date(last)}` : date(first),
          value,
        ]),
      );
    });
}

/** A valid definition in a zone, with its exceptions around a moment. */
export function definition(timeZone: string, epochMs: number): fc.Arbitrary<ScheduleDefinition> {
  return fc
    .record({ week, exceptions: exceptions(epochMs) })
    .map((parts) => ({ timeZone, ...parts }))
    .filter((def) => validate(def).length === 0);
}
