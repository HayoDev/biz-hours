// What `nextUpdate` promises: neither the state nor the label changes before it.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MS_PER_DAY } from "../src/calendar";
import { openingHours } from "../src/schedule";
import { openStatus, statusText } from "../src/status";
import type { RangeString, ScheduleDefinition, Weekday } from "../src/types";
import { definition, RUNS, TIMEOUT, ZONES } from "./generators";

/** Dates near which a zone does something unusual with its clock. */
const CLOCK_CHANGES: Record<(typeof ZONES)[number], string[]> = {
  "Europe/Stockholm": ["2027-03-28", "2027-10-31"],
  "America/New_York": ["2027-03-14", "2027-11-07"],
  "America/Sao_Paulo": ["2018-11-04", "2019-02-17"],
  "Australia/Lord_Howe": ["2027-04-04", "2027-10-03"],
  "Asia/Kathmandu": ["1986-01-01"],
  "Pacific/Apia": ["2011-12-30", "2021-04-04"],
  UTC: ["2027-01-01"],
};

/** A zone, and a moment that is mostly within a week of one of its unusual dates. */
const somewhen: fc.Arbitrary<{ zone: string; at: number }> = fc
  .constantFrom(...ZONES)
  .chain((zone) =>
    fc.record({
      zone: fc.constant(zone),
      at: fc.oneof(
        fc.integer({ min: Date.UTC(1990, 0, 1), max: Date.UTC(2040, 0, 1) }),
        fc
          .tuple(
            fc.constantFrom(...CLOCK_CHANGES[zone]),
            fc.integer({ min: -7 * MS_PER_DAY, max: 2 * MS_PER_DAY }),
          )
          .map(([date, shift]) => Date.parse(date) + shift),
      ),
    }),
  );

const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** A place open one or two days a week, so that the next change is often days away. */
function sparse(timeZone: string): fc.Arbitrary<ScheduleDefinition> {
  const hours: fc.Arbitrary<RangeString> = fc.constantFrom(
    "00:00-24:00",
    "00:00-18:00",
    "09:00-18:00",
    "18:00-02:00",
  );
  return fc
    .uniqueArray(fc.tuple(fc.constantFrom(...WEEKDAYS), hours), {
      minLength: 1,
      maxLength: 2,
      selector: ([weekday]) => weekday,
    })
    .map((days) => ({
      timeZone,
      week: Object.fromEntries(days.map(([weekday, range]) => [weekday, [range]])),
    }));
}

const soon = fc.record({ minutes: fc.integer({ min: 0, max: 180 }) });

const cases = somewhen.chain(({ zone, at }) =>
  fc.record({
    def: fc.oneof(
      { weight: 3, arbitrary: definition(zone, at) },
      { weight: 1, arbitrary: sparse(zone) },
    ),
    at: fc.constant(at),
    closingSoon: soon,
    openingSoon: soon,
    // Where to sample between the moment and its next update, as parts of that stretch.
    parts: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 4, maxLength: 4 }),
  }),
);

describe("openStatus over generated schedules", () => {
  it(
    "agrees with the queries, and holds until the next update",
    async () => {
      await fc.assert(
        fc.property(cases, ({ def, at, closingSoon, openingSoon, parts }) => {
          const hours = openingHours(def);
          const options = { closingSoon, openingSoon };
          const status = openStatus(hours, { ...options, at });
          expect(status.change).toEqual(hours.nextChange(new Date(at)));
          expect(status.isOpen).toBe(hours.isOpen(at));

          // With no next update nothing changes at all; three days of that are looked at.
          const last = status.nextUpdate ? status.nextUpdate.getTime() - 1 : at + 3 * MS_PER_DAY;
          expect(last).toBeGreaterThanOrEqual(at);
          const text = statusText(status);
          for (const part of [...parts, 1]) {
            const t = at + Math.floor(part * (last - at));
            const later = openStatus(hours, { ...options, at: t });
            expect({ t, state: later.state, text: statusText(later) }).toEqual({
              t,
              state: status.state,
              text,
            });
          }
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
