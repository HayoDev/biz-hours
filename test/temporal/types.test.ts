import { describe, expect, expectTypeOf, it } from "vitest";
import { openingHours } from "../../src/schedule";
import { SHOP } from "../fixtures";

// `tsc -p test/temporal`, part of `npm run typecheck`, checks the types.
describe.skipIf(typeof Temporal === "undefined")("result types with Temporal", () => {
  const hours = openingHours(SHOP);

  it("gives an Instant for an Instant", () => {
    expectTypeOf(hours.nextOpen(Temporal.Now.instant())).toEqualTypeOf<Temporal.Instant | null>();
  });

  it("gives a ZonedDateTime for a ZonedDateTime", () => {
    const at = Temporal.Now.zonedDateTimeISO("Europe/Stockholm");
    expectTypeOf(hours.nextOpen(at)).toEqualTypeOf<Temporal.ZonedDateTime | null>();
  });

  it("takes a PlainDate as a date", () => {
    expect(hours.on(Temporal.PlainDate.from("2027-01-04")).date).toBe("2027-01-04");
  });

  it("does not take a PlainDateTime or a plain object as a date", () => {
    const dateTime = Temporal.PlainDateTime.from("2027-01-04T09:00");
    // @ts-expect-error a PlainDateTime is not a date
    expect(() => hours.on(dateTime)).toThrow(TypeError);
    // @ts-expect-error a plain object is not a date
    expect(() => hours.on({ year: 2027, month: 1, day: 4 })).toThrow(TypeError);
  });

  it("does not take a Temporal.Duration as an amount, and says so", () => {
    const eight = Temporal.Duration.from({ hours: 8 });
    // @ts-expect-error a Duration is not an amount
    expect(() => hours.add(0, eight)).toThrow("got a Temporal.Duration");
  });
});
