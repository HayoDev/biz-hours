import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dayNumber, fromDayNumber } from "../../src/calendar";
import { toEpoch, toLocal } from "../../src/timezone";
import { RUNS, TIMEOUT, ZONES } from "../generators";
import { zonedMoment } from "./arbitraries";

const MS_PER_DAY = 86_400_000;

/** Any date from 1970 to 2100 and any minute of it. */
const anyWallTime = fc.record({
  zone: fc.constantFrom(...ZONES),
  day: fc.integer({ min: dayNumber(1970, 1, 1), max: dayNumber(2100, 12, 31) }),
  minute: fc.integer({ min: 0, max: 1439 }),
});

/**
 * What a clock shows around a clock change, set by the offset from before or after it. The other
 * side's offset is what reaches the times in a gap, which no moment has.
 */
const wallTimeNearChange = fc
  .record({ moment: zonedMoment(fc.constant(true)), side: fc.constantFrom(-1, 0) })
  .map(({ moment: { zone, epochMs, change }, side }) => {
    const reference = change === null ? epochMs : change + side;
    const { offsetNanoseconds } =
      Temporal.Instant.fromEpochMilliseconds(reference).toZonedDateTimeISO(zone);
    const wall = new Date(epochMs + offsetNanoseconds / 1e6);
    return {
      zone,
      day: Math.floor(wall.getTime() / MS_PER_DAY),
      minute: wall.getUTCHours() * 60 + wall.getUTCMinutes(),
    };
  });

describe.skipIf(typeof Temporal === "undefined")("time zones against Temporal", () => {
  it(
    "toLocal reads the same fields",
    async () => {
      await fc.assert(
        fc.property(zonedMoment(), ({ zone, epochMs }) => {
          const expected = Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(zone);
          expect(toLocal(epochMs, zone)).toEqual({
            year: expected.year,
            month: expected.month,
            day: expected.day,
            hour: expected.hour,
            minute: expected.minute,
            second: expected.second,
          });
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "toEpoch finds the same moment",
    async () => {
      await fc.assert(
        fc.property(fc.oneof(anyWallTime, wallTimeNearChange), ({ zone, day, minute }) => {
          const { year, month, day: date } = fromDayNumber(day);
          const wall = new Temporal.PlainDateTime(
            year,
            month,
            date,
            Math.floor(minute / 60),
            minute % 60,
          );
          expect(toEpoch(day, minute, zone)).toBe(wall.toZonedDateTime(zone).epochMilliseconds);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
