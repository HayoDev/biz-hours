// Working time against the reference, for generated definitions and moments.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { openingHours } from "../../src/index";
import { definition, RUNS, TIMEOUT } from "../generators";
import { zonedMoment } from "./arbitraries";
import {
  referenceAdd,
  referenceAddDays,
  referenceBetween,
  referenceDaysBetween,
} from "./reference";

const DAY = 86_400_000;

const apiaSkip = fc.record({
  zone: fc.constant("Pacific/Apia" as const),
  epochMs: fc.integer({ min: Date.UTC(2011, 11, 1), max: Date.UTC(2012, 0, 15) }),
});

const scenario = fc
  .oneof({ weight: 9, arbitrary: zonedMoment() }, { weight: 1, arbitrary: apiaSkip })
  .chain(({ zone, epochMs }) =>
    fc.record({ def: definition(zone, epochMs), t: fc.constant(epochMs) }),
  );

const direction = fc.constantFrom(1 as const, -1 as const);

/** Mostly a few days of open time; now and then enough to walk for years. */
const minutes = fc.oneof(
  { weight: 12, arbitrary: fc.integer({ min: 0, max: 3_000 }) },
  // Whole hours, which land on openings and closings more often.
  { weight: 6, arbitrary: fc.integer({ min: 0, max: 100 }).map((hours) => hours * 60) },
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 600_000 }) },
);

const offset = fc.integer({ min: -40 * DAY, max: 40 * DAY });

describe.skipIf(typeof Temporal === "undefined")("working time against Temporal", () => {
  it(
    "add and subtract hours",
    async () => {
      await fc.assert(
        fc.property(scenario, minutes, direction, ({ def, t }, amount, way) => {
          const hours = openingHours(def);
          const method = way === 1 ? hours.add : hours.subtract;
          expect(method(t, { minutes: amount })).toBe(referenceAdd(def, t, amount * 60_000, way));
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "between",
    async () => {
      await fc.assert(
        fc.property(scenario, offset, ({ def, t }, gap) => {
          expect(openingHours(def).between(t, t + gap)).toBe(referenceBetween(def, t, t + gap));
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "add and subtract days",
    async () => {
      await fc.assert(
        fc.property(scenario, fc.integer({ min: 0, max: 40 }), direction, ({ def, t }, n, way) => {
          const hours = openingHours(def);
          const method = way === 1 ? hours.add : hours.subtract;
          expect(method(t, { days: n })).toBe(referenceAddDays(def, t, n, way));
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "daysBetween",
    async () => {
      await fc.assert(
        fc.property(scenario, offset, ({ def, t }, gap) => {
          const date = (ms: number): Temporal.PlainDate =>
            Temporal.Instant.fromEpochMilliseconds(ms)
              .toZonedDateTimeISO(def.timeZone)
              .toPlainDate();
          const [a, b] = [date(t), date(t + gap)];
          const expected = referenceDaysBetween(def, a, b);
          const hours = openingHours(def);
          expect(hours.daysBetween(a.toString(), b.toString())).toBe(expected);
          expect(hours.daysBetween(a, t + gap)).toBe(expected);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "Temporal in, Temporal out",
    async () => {
      await fc.assert(
        fc.property(scenario, minutes, ({ def, t }, amount) => {
          const hours = openingHours(def);
          const expected = hours.add(t, { minutes: amount });
          const instant = Temporal.Instant.fromEpochMilliseconds(t);
          const moved = hours.add(instant, { minutes: amount });
          const zoned = hours.add(instant.toZonedDateTimeISO("Asia/Tokyo"), { minutes: amount });
          expect(moved?.epochMilliseconds ?? null).toBe(expected);
          expect(zoned?.epochMilliseconds ?? null).toBe(expected);
          if (moved) expect(moved).toBeInstanceOf(Temporal.Instant);
          if (zoned) expect(zoned.timeZoneId).toBe(def.timeZone);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
