// What the working time methods promise of each other, for generated schedules.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { openingHours } from "../src/schedule";
import { toLocal } from "../src/timezone";
import { definition, RUNS, TIMEOUT, ZONES } from "./generators";

const DAY = 86_400_000;

/**
 * The longest span `between` measures: 100 times 366 days. A week with one open minute takes
 * `add` further than that for a few thousand minutes, and `between` then throws by design.
 */
const BETWEEN_LIMIT = 100 * 366 * DAY;

/** Anywhere, and often near a clock change or the date that Apia skipped. */
const moment = fc.oneof(
  { weight: 3, arbitrary: fc.integer({ min: Date.UTC(1970, 0, 1), max: Date.UTC(2101, 0, 1) }) },
  {
    weight: 1,
    arbitrary: fc
      .tuple(
        fc.constantFrom(Date.UTC(2027, 2, 28), Date.UTC(2027, 9, 31), Date.UTC(2011, 11, 30)),
        fc.integer({ min: -3 * DAY, max: 3 * DAY }),
      )
      .map(([date, shift]) => date + shift),
  },
);

const scenario = fc
  .record({ zone: fc.constantFrom(...ZONES), at: moment })
  .chain(({ zone, at }) => fc.record({ def: definition(zone, at), at: fc.constant(at) }));

const minutes = fc.integer({ min: 0, max: 6_000 });
const days = fc.integer({ min: 0, max: 30 });
const nearby = fc.integer({ min: -20 * DAY, max: 20 * DAY });

/**
 * Whether a moment is on 2011-12-31 in Apia. A result on the skipped 30th moves there, where
 * `daysBetween` counts one date more forward and one fewer back; the named test pins that.
 */
function pastSkippedDate(zone: string, at: number): boolean {
  if (zone !== "Pacific/Apia") return false;
  const { year, month, day } = toLocal(at, zone);
  return year === 2011 && month === 12 && day === 31;
}

describe("working time properties", () => {
  it("add reaches further than between measures when a week has one open minute", () => {
    const hours = openingHours({
      timeZone: "Pacific/Apia",
      week: { mon: [], tue: ["02:28-02:29"], wed: [], thu: [], fri: [], sat: [], sun: [] },
      exceptions: {},
    });
    const at = 1_100_274_155_801;
    const end = hours.add(at, { minutes: 5230 });
    expect(end).not.toBeNull();
    expect((end ?? at) - at).toBeGreaterThan(BETWEEN_LIMIT);
    expect(() => hours.between(at, end ?? at)).toThrow("at most 100 years apart");
  });

  it(
    "between undoes add",
    async () => {
      await fc.assert(
        fc.property(scenario, minutes, ({ def, at }, amount) => {
          const hours = openingHours(def);
          const end = hours.add(at, { minutes: amount });
          if (end === null || end - at > BETWEEN_LIMIT) return;
          expect(hours.between(at, end)).toBe(amount * 60_000);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "between undoes subtract",
    async () => {
      await fc.assert(
        fc.property(scenario, minutes, ({ def, at }, amount) => {
          const hours = openingHours(def);
          const start = hours.subtract(at, { minutes: amount });
          if (start === null || at - start > BETWEEN_LIMIT) return;
          expect(hours.between(start, at)).toBe(amount * 60_000);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "daysBetween undoes add with days",
    async () => {
      await fc.assert(
        fc.property(scenario, days, ({ def, at }, n) => {
          const hours = openingHours(def);
          const end = hours.add(at, { days: n });
          if (end === null) return;
          fc.pre(n === 0 || !pastSkippedDate(def.timeZone, end));
          expect(hours.daysBetween(at, end)).toBe(n);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "daysBetween undoes subtract with days",
    async () => {
      await fc.assert(
        fc.property(scenario, days, ({ def, at }, n) => {
          const hours = openingHours(def);
          const start = hours.subtract(at, { days: n });
          if (start === null) return;
          fc.pre(n === 0 || !pastSkippedDate(def.timeZone, start));
          // `0 - n`, because there is no -0 to expect.
          expect(hours.daysBetween(at, start)).toBe(0 - n);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  it(
    "between is additive and antisymmetric",
    async () => {
      await fc.assert(
        fc.property(scenario, nearby, nearby, ({ def, at }, first, second) => {
          const hours = openingHours(def);
          const [b, c] = [at + first, at + second];
          expect(hours.between(at, c)).toBe(hours.between(at, b) + hours.between(b, c));
          expect(hours.between(c, at)).toBe(0 - hours.between(at, c));
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
