import { describe, expectTypeOf, it } from "vitest";
import { openingHours } from "../../src/schedule";
import { SHOP } from "../fixtures";

// The assertions are types only: `tsc -p test/temporal` is what checks them.
describe.skipIf(typeof Temporal === "undefined")("result types with Temporal", () => {
  const hours = openingHours(SHOP);

  it("gives an Instant for an Instant", () => {
    expectTypeOf(hours.nextOpen(Temporal.Now.instant())).toEqualTypeOf<Temporal.Instant | null>();
  });

  it("gives a ZonedDateTime for a ZonedDateTime", () => {
    const at = Temporal.Now.zonedDateTimeISO("Europe/Stockholm");
    expectTypeOf(hours.nextOpen(at)).toEqualTypeOf<Temporal.ZonedDateTime | null>();
  });
});
