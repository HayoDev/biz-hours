// The queries take shortcuts through the interval walk; these pin them to the full walk.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dayNumber, MS_PER_DAY } from "../src/calendar";
import { type Interval, openIntervals } from "../src/intervals";
import { compile } from "../src/parse";
import { openingHours } from "../src/schedule";
import type { ScheduleDefinition, WeekHours } from "../src/types";
import { SEASONAL, SHOP, STOCKHOLM } from "./fixtures";
import { RUNS, readRuns, TIMEOUT } from "./generators";

const ALL_DAY = ["00:00-24:00"] as const;
const EVERY_DAY: WeekHours = {
  mon: ALL_DAY,
  tue: ALL_DAY,
  wed: ALL_DAY,
  thu: ALL_DAY,
  fri: ALL_DAY,
  sat: ALL_DAY,
  sun: ALL_DAY,
};
const NIGHTS: WeekHours = {
  fri: ["22:00-03:00"],
  sat: ["23:30-02:30"],
  sun: ["00:00-01:00", "02:00-03:00"],
};
// The longest ranges the format allows: each ends at 23:59 of the next day.
const LONGEST: WeekHours = { mon: ["23:59-23:59"], thu: ["12:00-11:59"], sun: ["00:00-00:00"] };

/** Each schedule with the local dates around which its zone does something unusual. */
const CASES: [string, ScheduleDefinition, number[]][] = [
  ["the shop", SHOP, [dayNumber(2027, 3, 28), dayNumber(2027, 10, 31), dayNumber(2027, 12, 24)]],
  ["a seasonal shop", SEASONAL, [dayNumber(2027, 4, 1), dayNumber(2027, 5, 15)]],
  [
    "around the clock in Apia",
    { timeZone: "Pacific/Apia", week: EVERY_DAY },
    // A skipped day, and a repeated one.
    [dayNumber(2011, 12, 30), dayNumber(1892, 7, 4)],
  ],
  [
    "nights in Stockholm",
    { timeZone: STOCKHOLM, week: NIGHTS },
    [dayNumber(2027, 3, 28), dayNumber(2027, 10, 31)],
  ],
  // Clocks fell back across midnight.
  ["nights in St John's", { timeZone: "America/St_Johns", week: NIGHTS }, [dayNumber(2010, 11, 7)]],
  // Nothing on Saturday night to hide that Sunday has begun before Saturday is over.
  [
    "Sundays in St John's",
    { timeZone: "America/St_Johns", week: { sun: ["00:00-01:00"] } },
    [dayNumber(2010, 11, 7)],
  ],
  [
    "the longest ranges in Apia",
    { timeZone: "Pacific/Apia", week: LONGEST },
    [dayNumber(2011, 12, 30), dayNumber(2021, 4, 4)],
  ],
];

/** Moments anywhere, and mostly on or beside a half hour near an unusual date. */
function moments(dates: number[]): fc.Arbitrary<number> {
  const anywhere = fc.integer({ min: Date.UTC(1880, 0, 1), max: Date.UTC(2101, 0, 1) });
  const near = (days: number): fc.Arbitrary<number> =>
    fc
      .record({
        date: fc.constantFrom(...dates),
        halfHour: fc.integer({ min: -days * 48, max: days * 48 }),
        // The zones here are whole quarter hours from UTC, except before standard time.
        shift: fc.constantFrom(-900_000, -60_000, -1, 0, 1, 60_000, 900_000),
      })
      .map(({ date, halfHour, shift }) => date * MS_PER_DAY + halfHour * 1_800_000 + shift);
  return fc.oneof(
    { weight: 1, arbitrary: anywhere },
    { weight: 2, arbitrary: near(4) },
    // The hours that a skipped or repeated time affects.
    { weight: 3, arbitrary: near(1) },
  );
}

/** The first few intervals of a forward walk. */
function first(gen: Generator<Interval>): Interval[] {
  const intervals: Interval[] = [];
  for (const interval of gen) {
    if (intervals.push(interval) === 3) break;
  }
  return intervals;
}

describe.each(CASES)("%s", (_name, def, dates) => {
  const schedule = compile(def);
  const hours = openingHours(def);

  it(
    "isOpen agrees with the interval walk",
    async () => {
      await fc.assert(
        fc.property(moments(dates), (at) => {
          const [next] = openIntervals(schedule, at);
          expect(hours.isOpen(at)).toBe(next !== undefined && next.start <= at);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "loses only the near side of the first interval without the backward extension",
    async () => {
      await fc.assert(
        fc.property(moments(dates), (at) => {
          const whole = first(openIntervals(schedule, at));
          const cut = first(openIntervals(schedule, at, 1, false));
          expect(cut.map((i) => i.end)).toEqual(whole.map((i) => i.end));
          expect(cut.slice(1)).toEqual(whole.slice(1));
          const [a, b] = [whole[0], cut[0]];
          if (!a || !b) return;
          // Still open or still closed, and the next opening is where it was.
          expect(b.start <= at).toBe(a.start <= at);
          if (a.start > at) expect(b.start).toBe(a.start);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});

describe("the FC_RUNS override", () => {
  it("is 500 when unset, else the positive integer given", () => {
    expect(readRuns(undefined)).toBe(500);
    expect(readRuns("1")).toBe(1);
    expect(readRuns("5000")).toBe(5000);
  });

  it.each(["", " ", "0", "-1", "1.5", "1e3", "many"])(
    "refuses %j, which would skew a run",
    (value) => {
      expect(() => readRuns(value)).toThrow("FC_RUNS must be a positive integer");
    },
  );
});
