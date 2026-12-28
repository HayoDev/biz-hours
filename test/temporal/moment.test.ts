import { describe, expect, it } from "vitest";
import { readMoment } from "../../src/moment";
import { STOCKHOLM } from "../fixtures";

describe.skipIf(typeof Temporal === "undefined")("moments with Temporal", () => {
  /** 500 ns past the millisecond. */
  const instant = () => Temporal.Instant.fromEpochNanoseconds(1800000000000000500n);

  it("returns an Instant on the millisecond", () => {
    const out = readMoment(instant(), STOCKHOLM).wrap(
      1800000000000 + 3_600_000,
    ) as Temporal.Instant;
    expect(out.epochNanoseconds).toBe(1800003600000000000n);
  });

  it("agrees on the millisecond before 1970", () => {
    const at = Temporal.Instant.fromEpochNanoseconds(-1_500_000n);
    const moment = readMoment(at, STOCKHOLM);
    expect(moment.ms).toBe(-2);
    expect((moment.wrap(0) as Temporal.Instant).epochNanoseconds).toBe(0n);
  });

  it("returns a ZonedDateTime in the schedule's zone", () => {
    const zoned = instant().toZonedDateTimeISO("America/New_York");
    const out = readMoment(zoned, STOCKHOLM).wrap(1800000000000) as Temporal.ZonedDateTime;
    expect(out.timeZoneId).toBe("Europe/Stockholm");
    expect(out.epochNanoseconds).toBe(1800000000000000000n);
  });

  it("refuses a PlainDate", () => {
    expect(() => readMoment(Temporal.PlainDate.from("2027-01-04"), STOCKHOLM)).toThrow(
      "A Temporal.PlainDate does not name a moment",
    );
  });
});
