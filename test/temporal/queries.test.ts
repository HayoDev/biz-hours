// Every query against the reference, for generated definitions and moments.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { openingHours } from "../../src/index";
import { type Interval, openIntervals } from "../../src/intervals";
import { compile } from "../../src/parse";
import type { DisplayRange, ScheduleDefinition, Weekday } from "../../src/types";
import { definition, RUNS, TIMEOUT, ZONES } from "../generators";
import { zonedMoment } from "./arbitraries";
import { type Pair, referenceDay, referenceIntervals, referenceWeek } from "./reference";

/** The documented horizon: a change more than 366 days ahead is `null`. */
const HORIZON = 366 * 86_400_000;

const apiaSkip = fc.record({
  zone: fc.constant("Pacific/Apia" as const),
  epochMs: fc.integer({ min: Date.UTC(2011, 11, 1), max: Date.UTC(2012, 0, 1) - 1 }),
});

const scenario = fc
  .oneof({ weight: 9, arbitrary: zonedMoment() }, { weight: 1, arbitrary: apiaSkip })
  .chain(({ zone, epochMs }) =>
    fc.record({
      def: definition(zone, epochMs),
      raw: fc.constant(epochMs),
      // Random milliseconds never hit an opening or closing, so half the moments are moved to
      // one, or to a horizon before one.
      snap: fc.option(
        fc.record({
          skip: fc.nat(9),
          delta: fc.constantFrom(-1, 0, 1),
          back: fc.constantFrom(0, 0, 0, HORIZON),
        }),
        { freq: 2 },
      ),
    }),
  );

type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never;

const reference = (def: ScheduleDefinition, t: number): Pair[] =>
  referenceIntervals(def, Temporal.Instant.fromEpochMilliseconds(t));

/**
 * The definition and the moment asked about, with the reference's intervals around it. A moment a
 * horizon before a boundary keeps only the exceptions: any regular hours would be nearer.
 */
function resolve({ def: generated, raw, snap }: Scenario) {
  const def = snap?.back ? { ...generated, week: {} } : generated;
  const intervals = reference(def, raw);
  const unmoved = { def, t: raw, intervals };
  if (!snap) return unmoved;
  const boundaries = intervals.flat().filter((boundary) => boundary >= raw);
  // For a horizon, the first opening or closing: any later one has a nearer one before it.
  const choices = Math.min(boundaries.length, snap.back ? 2 : 10);
  const boundary = boundaries[snap.skip % choices];
  if (boundary === undefined) return unmoved;
  const t = boundary - snap.back + snap.delta;
  return { def, t, intervals: reference(def, t) };
}

const within = (boundary: number | undefined, t: number): number | null =>
  boundary !== undefined && boundary - t <= HORIZON ? boundary : null;

const open = (intervals: Pair[], t: number): boolean =>
  intervals.some(([start, end]) => start <= t && t < end);
const nextOpen = (intervals: Pair[], t: number): number | null =>
  within(intervals.find(([start]) => start > t)?.[0], t);
const nextClose = (intervals: Pair[], t: number): number | null =>
  within(intervals.find(([, end]) => end > t)?.[1], t);

/** The first five intervals of a walk. */
function five(walk: Generator<Interval>): Pair[] {
  const intervals: Pair[] = [];
  for (const { start, end } of walk) {
    if (intervals.push([start, end]) === 5) break;
  }
  return intervals;
}

/**
 * What the iterator promises about intervals: nothing about one wholly beyond the horizon, and of a
 * boundary beyond it only that it is beyond it, on that side.
 */
function promised(intervals: Pair[], t: number): Pair[] {
  const clamp = (boundary: number): number => {
    if (boundary - t > HORIZON) return Infinity;
    return t - boundary > HORIZON ? -Infinity : boundary;
  };
  return intervals
    .filter(([start, end]) => end >= t - HORIZON && start <= t + HORIZON)
    .map(([start, end]) => [clamp(start), clamp(end)]);
}

/** Minutes of a day as they are displayed. */
function displayed([start, end]: Pair): DisplayRange {
  const clock = (minute: number): string =>
    `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  const endsNextDay = end > 1440;
  return { start: clock(start), end: clock(endsNextDay ? end - 1440 : end), endsNextDay };
}

/** A date near the exceptions of a scenario. */
const dated = fc.tuple(scenario, fc.integer({ min: -35, max: 35 })).map(([s, offset]) => ({
  ...s,
  offset,
}));

const dateOf = ({ def, raw, offset }: Scenario & { offset: number }): Temporal.PlainDate =>
  Temporal.Instant.fromEpochMilliseconds(raw)
    .toZonedDateTimeISO(def.timeZone)
    .toPlainDate()
    .add({ days: offset });

describe.skipIf(typeof Temporal === "undefined")("queries against Temporal", () => {
  /** A property of a schedule at a moment, given what the reference says of it. */
  function property(
    name: string,
    check: (def: ScheduleDefinition, t: number, expected: Pair[]) => void,
  ) {
    it(
      name,
      async () => {
        await fc.assert(
          fc.property(scenario, (generated) => {
            const { def, t, intervals } = resolve(generated);
            check(def, t, intervals);
          }),
          { numRuns: RUNS },
        );
      },
      TIMEOUT,
    );
  }

  property("isOpen", (def, t, expected) => {
    expect(openingHours(def).isOpen(t)).toBe(open(expected, t));
  });

  property("nextOpen", (def, t, expected) => {
    expect(openingHours(def).nextOpen(t)).toBe(nextOpen(expected, t));
  });

  property("nextClose", (def, t, expected) => {
    expect(openingHours(def).nextClose(t)).toBe(nextClose(expected, t));
  });

  property("nextChange", (def, t, expected) => {
    const closes = open(expected, t);
    const at = closes ? nextClose(expected, t) : nextOpen(expected, t);
    const change = at === null ? null : { type: closes ? "closes" : "opens", at };
    expect(openingHours(def).nextChange(t)).toEqual(change);
  });

  property("the forward iterator", (def, t, expected) => {
    const ahead = expected.filter(([, end]) => end > t).slice(0, 5);
    expect(promised(five(openIntervals(compile(def), t)), t)).toEqual(promised(ahead, t));
  });

  property("the backward iterator", (def, t, expected) => {
    const behind = expected
      .filter(([start]) => start < t)
      .slice(-5)
      .reverse();
    expect(promised(five(openIntervals(compile(def), t, -1)), t)).toEqual(promised(behind, t));
  });

  property("Temporal in, Temporal out", (def, t) => {
    const hours = openingHours(def);
    const expected = hours.nextOpen(t);
    const instant = Temporal.Instant.fromEpochMilliseconds(t);
    // Asked in another zone, the answer is still in the schedule's.
    const elsewhere =
      ZONES[(ZONES.indexOf(def.timeZone as (typeof ZONES)[number]) + 1) % ZONES.length];
    const zoned = hours.nextOpen(instant.toZonedDateTimeISO(elsewhere as string));
    expect(hours.nextOpen(instant)?.epochMilliseconds ?? null).toBe(expected);
    expect(zoned?.epochMilliseconds ?? null).toBe(expected);
    if (zoned) expect(zoned.timeZoneId).toBe(def.timeZone);
  });

  it(
    "on",
    async () => {
      await fc.assert(
        fc.property(dated, (generated) => {
          const date = dateOf(generated);
          const { periods, exception, season } = referenceDay(generated.def, date);
          expect(openingHours(generated.def).on(date.toString())).toEqual({
            date: date.toString(),
            ranges: periods.map(displayed),
            exception,
            season,
          });
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "week",
    async () => {
      const days: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
      await fc.assert(
        fc.property(dated, fc.constantFrom(...days), (generated, weekStart) => {
          const date = dateOf(generated);
          const week = referenceWeek(generated.def, date);
          const rows = openingHours(generated.def).week({ weekStart, on: date.toString() });
          const first = days.indexOf(weekStart);
          const expected = days.map((_, i) => {
            const index = (first + i) % 7;
            return { day: days[index], ranges: (week[index] as Pair[]).map(displayed) };
          });
          expect(
            rows.flatMap((row) => row.days.map((day) => ({ day, ranges: row.ranges }))),
          ).toEqual(expected);
          // Consecutive days of equal hours are one row.
          for (let i = 1; i < rows.length; i++)
            expect(rows[i]?.ranges).not.toEqual(rows[i - 1]?.ranges);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
