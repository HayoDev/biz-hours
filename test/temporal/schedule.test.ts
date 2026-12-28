import { describe, expect, it } from "vitest";
import { openingHours } from "../../src/schedule";
import type { DateInput } from "../../src/types";
import { SHOP } from "../fixtures";

describe.skipIf(typeof Temporal === "undefined")("display data with Temporal", () => {
  const hours = openingHours(SHOP);

  it("takes a PlainDate, in any calendar", () => {
    const date = Temporal.PlainDate.from("2027-12-24");
    expect(hours.on(date).date).toBe("2027-12-24");
    expect(hours.on(date.withCalendar("hebrew")).date).toBe("2027-12-24");
  });

  it("takes a ZonedDateTime or an Instant as its date in the schedule's zone", () => {
    const instant = Temporal.Instant.from("2027-01-03T23:30Z"); // already Monday in Stockholm
    expect(hours.on(instant).date).toBe("2027-01-04");
    expect(hours.on(instant.toZonedDateTimeISO("America/New_York")).date).toBe("2027-01-04");
  });

  it("refuses a PlainDateTime", () => {
    const local = Temporal.PlainDateTime.from("2027-01-04T09:00") as unknown as DateInput;
    expect(() => hours.on(local)).toThrow(TypeError);
    expect(() => hours.on(local)).toThrow("A Temporal.PlainDateTime does not name a moment");
  });
});
