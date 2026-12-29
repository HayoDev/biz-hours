import { describe, expect, expectTypeOf, it } from "vitest";
import { openingHours } from "../src/schedule";
import type { ScheduleDefinition, WeekHours } from "../src/types";
import { ms, SEASONAL, STOCKHOLM } from "./fixtures";

const HOUR = 3_600_000;
const NINE = ["09:00-18:00"] as const;
const WEEKDAYS_OPEN: WeekHours = { mon: NINE, tue: NINE, wed: NINE, thu: NINE, fri: NINE };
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

const stockholm = (week: WeekHours, exceptions?: ScheduleDefinition["exceptions"]) =>
  openingHours({ timeZone: STOCKHOLM, week, ...(exceptions && { exceptions }) });

const shop = stockholm(WEEKDAYS_OPEN);
// 2027-01-04 is a Monday.
const winter = (day: string, time: string): number => ms(`2027-01-${day}T${time}+01:00`);

describe("add and subtract hours and minutes", () => {
  it("counts within one period", () => {
    expect(shop.add(winter("04", "10:00"), { hours: 2 })).toBe(winter("04", "12:00"));
    expect(shop.subtract(winter("04", "12:00"), { hours: 2 })).toBe(winter("04", "10:00"));
  });

  it("adds hours and minutes together, fractions included", () => {
    expect(shop.add(winter("04", "10:00"), { hours: 1.5, minutes: 15 })).toBe(
      winter("04", "11:45"),
    );
  });

  it("rounds the amount to a whole millisecond", () => {
    const at = winter("04", "10:00");
    expect(shop.add(at, { minutes: 1 / 70_000 })).toBe(at + 1);
    expect(shop.add(at, { minutes: 1 / 200_000 })).toBe(at);
  });

  it("carries over a night", () => {
    expect(shop.add(winter("04", "17:00"), { hours: 2 })).toBe(winter("05", "10:00"));
    expect(shop.subtract(winter("05", "10:00"), { hours: 2 })).toBe(winter("04", "17:00"));
  });

  it("ends at the closing moment when a period is exactly used up", () => {
    expect(shop.add(winter("04", "17:00"), { hours: 1 })).toBe(winter("04", "18:00"));
    expect(shop.add(winter("04", "17:00"), { minutes: 61 })).toBe(winter("05", "09:01"));
  });

  it("goes back to the opening moment when a period is exactly used up", () => {
    expect(shop.subtract(winter("05", "10:00"), { hours: 1 })).toBe(winter("05", "09:00"));
    expect(shop.subtract(winter("05", "10:00"), { minutes: 61 })).toBe(winter("04", "17:59"));
  });

  it("starts counting at the next opening while closed", () => {
    expect(shop.add(winter("04", "07:00"), { hours: 1 })).toBe(winter("04", "10:00"));
    expect(shop.add(winter("04", "20:00"), { hours: 1 })).toBe(winter("05", "10:00"));
    expect(shop.subtract(winter("05", "07:00"), { hours: 1 })).toBe(winter("04", "17:00"));
  });

  it("skips the weekend from Friday to Monday", () => {
    expect(shop.add(winter("08", "17:00"), { hours: 2 })).toBe(winter("11", "10:00"));
    expect(shop.subtract(winter("11", "10:00"), { hours: 2 })).toBe(winter("08", "17:00"));
  });

  it("skips a closed exception", () => {
    const hours = stockholm(WEEKDAYS_OPEN, { "2027-01-05": [] });
    expect(hours.add(winter("04", "17:00"), { hours: 2 })).toBe(winter("06", "10:00"));
    expect(hours.subtract(winter("06", "10:00"), { hours: 2 })).toBe(winter("04", "17:00"));
  });

  it("follows a season", () => {
    const hours = openingHours(SEASONAL);
    const before = ms("2027-03-31T17:00+02:00");
    const after = ms("2027-04-01T10:00+02:00");
    expect(hours.add(before, { hours: 2 })).toBe(after);
    expect(hours.subtract(after, { hours: 2 })).toBe(before);
  });

  it("follows a range past midnight", () => {
    const bar = stockholm({ fri: ["18:00-02:00"] });
    expect(bar.add(winter("08", "23:00"), { hours: 2 })).toBe(winter("09", "01:00"));
    expect(bar.add(winter("09", "01:30"), { hours: 1 })).toBe(winter("15", "18:30"));
    expect(bar.subtract(winter("15", "18:30"), { hours: 1 })).toBe(winter("09", "01:30"));
  });

  it.each([
    ["loses an hour", "2027-03-27T22:00+01:00", "2027-03-28T04:00+02:00", 5],
    ["gains an hour", "2027-10-30T22:00+02:00", "2027-10-31T04:00+01:00", 7],
  ])("counts real time on the night that %s", (_name, opens, closes, length) => {
    const bakery = stockholm({ sat: ["22:00-04:00"] });
    expect(bakery.add(ms(opens), { hours: length })).toBe(ms(closes));
    expect(bakery.subtract(ms(closes), { hours: length })).toBe(ms(opens));
    expect(bakery.between(ms(opens), ms(closes))).toBe(length * HOUR);
  });

  it("counts elapsed time for a place open around the clock", () => {
    const always = stockholm(EVERY_DAY);
    const at = winter("04", "10:00");
    const later = at + 24_000 * HOUR;
    expect(always.add(at, { hours: 24_000 })).toBe(later);
    expect(always.subtract(later, { hours: 24_000 })).toBe(at);
    expect(always.between(at, later)).toBe(24_000 * HOUR);
  });

  it("walks more than 366 days in total while the place keeps opening", () => {
    const sundays = stockholm({ sun: ["09:00-10:00"] });
    const last = ms("2028-12-03T10:00+01:00");
    expect(sundays.add(winter("04", "00:00"), { hours: 100 })).toBe(last);
    expect(sundays.subtract(last, { hours: 100 })).toBe(winter("10", "09:00"));
  });

  it("is null for a place that never opens", () => {
    const never = stockholm({});
    expect(never.add(winter("04", "10:00"), { hours: 1 })).toBeNull();
    expect(never.subtract(winter("04", "10:00"), { minutes: 1 })).toBeNull();
  });

  it("is null when 366 days pass without an opening", () => {
    const hours = stockholm(WEEKDAYS_OPEN, { "2027-01-05/2028-12-31": [] });
    expect(hours.add(winter("04", "17:00"), { hours: 2 })).toBeNull();
    expect(hours.subtract(ms("2029-01-01T10:00+01:00"), { hours: 2 })).toBeNull();
  });

  it("is null outside the years 101 to 9999", () => {
    const always = stockholm(EVERY_DAY);
    expect(always.add(Date.parse("9999-12-31T00:00Z"), { hours: 25 })).toBeNull();
    expect(always.subtract(Date.parse("0101-01-02T00:00Z"), { hours: 25 })).toBeNull();
    expect(always.add(Date.parse("+020000-01-01T00:00Z"), { hours: 1 })).toBeNull();
  });

  it("answers an absurd amount with null without walking there", () => {
    const at = winter("04", "10:00");
    const started = Date.now();
    expect(shop.add(at, { hours: 1e15 })).toBeNull();
    expect(shop.subtract(at, { hours: 1e15 })).toBeNull();
    expect(shop.add(at, { minutes: Number.MAX_VALUE })).toBeNull();
    expect(shop.add(at, { days: 1e12 })).toBeNull();
    expect(shop.subtract(at, { days: 1e12 })).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it.each([{ hours: 0 }, { minutes: 0 }, { days: 0 }, { hours: -0 }])(
    "returns the moment itself for %o",
    (amount) => {
      const at = new Date(winter("09", "03:00"));
      const added = shop.add(at, amount);
      expect(added).toEqual(at);
      expect(added).not.toBe(at);
      expect(shop.subtract(winter("09", "03:00"), amount)).toBe(winter("09", "03:00"));
    },
  );

  it("answers in the kind it was asked in", () => {
    const at = winter("04", "10:00");
    const date = shop.add(new Date(at), { hours: 1 });
    const number = shop.subtract(at, { days: 1 });
    expect(date).toEqual(new Date(winter("04", "11:00")));
    expect(number).toBe(winter("01", "10:00") - 0);
    expectTypeOf(date).toEqualTypeOf<Date | null>();
    expectTypeOf(number).toEqualTypeOf<number | null>();
  });
});

describe("between", () => {
  it("sums the open time", () => {
    expect(shop.between(winter("04", "17:00"), winter("05", "10:30"))).toBe(2.5 * HOUR);
    expect(shop.between(new Date(winter("08", "08:00")), winter("11", "08:00"))).toBe(9 * HOUR);
  });

  it("is negative backwards", () => {
    expect(shop.between(winter("05", "10:30"), winter("04", "17:00"))).toBe(-2.5 * HOUR);
  });

  it("is zero, never -0, when nothing is open in between", () => {
    const night = [winter("04", "20:00"), winter("04", "22:00")] as const;
    expect(shop.between(night[0], night[1])).toBe(0);
    expect(shop.between(night[1], night[0])).toBe(0);
    expect(shop.between(night[0], night[0])).toBe(0);
  });

  it("skips a gap over 366 days", () => {
    const hours = stockholm(WEEKDAYS_OPEN, { "2027-01-05/2031-12-31": [] });
    const a = winter("04", "00:00");
    const b = ms("2032-01-02T00:00+01:00");
    expect(hours.between(a, b)).toBe(18 * HOUR);
    expect(hours.between(b, a)).toBe(-18 * HOUR);
  });
});

describe("the span of between", () => {
  it("takes 99 years and refuses more than 100, in both directions", () => {
    const from = ms("2027-01-04T00:00Z");
    expect(shop.between(from, ms("2126-01-04T00:00Z"))).toBeGreaterThan(0);
    const never = ms("9999-12-31T00:00Z");
    const message = "between takes moments at most 100 years apart";
    expect(() => shop.between(from, never)).toThrow(new TypeError(message));
    expect(() => shop.between(never, from)).toThrow(new TypeError(message));
  });
});

describe("the 366-day limit", () => {
  it("finds an opening exactly 366 days away and none a minute further", () => {
    const hours = stockholm({}, { "2028-01-05": ["10:00-12:00"] });
    const opens = ms("2028-01-05T10:00+01:00");
    const from = opens - 366 * 24 * HOUR;
    expect(hours.add(from, { hours: 1 })).toBe(opens + HOUR);
    expect(hours.add(from - 60_000, { hours: 1 })).toBe(null);
  });
});

describe("add and subtract days", () => {
  it("counts far past 366 closed dates in total", () => {
    expect(shop.add(winter("04", "10:00"), { days: 1000 })).toBe(ms("2030-11-04T10:00+01:00"));
  });

  it.each([
    ["Saturday", "09", "13"],
    ["Monday", "04", "07"],
  ])("counts 3 working days from %s", (_name, from, to) => {
    expect(shop.add(winter(from, "10:15"), { days: 3 })).toBe(winter(to, "10:15"));
  });

  it("counts back", () => {
    expect(shop.subtract(winter("09", "10:15"), { days: 3 })).toBe(winter("06", "10:15"));
    expect(shop.subtract(winter("11", "22:00"), { days: 1 })).toBe(winter("08", "22:00"));
  });

  it("skips closed exceptions", () => {
    const hours = stockholm(WEEKDAYS_OPEN, { "2027-01-05/2027-01-06": [] });
    expect(hours.add(winter("04", "10:00"), { days: 1 })).toBe(winter("07", "10:00"));
    expect(hours.subtract(winter("07", "10:00"), { days: 1 })).toBe(winter("04", "10:00"));
  });

  it("keeps the wall-clock time to the millisecond across a clock change", () => {
    const friday = ms("2027-03-26T12:34:56.789+01:00");
    const monday = ms("2027-03-29T12:34:56.789+02:00");
    expect(shop.add(friday, { days: 1 })).toBe(monday);
    expect(shop.subtract(monday, { days: 1 })).toBe(friday);
  });

  it("moves a skipped time forward and takes the first of a repeated one", () => {
    const always = stockholm(EVERY_DAY);
    expect(always.add(ms("2027-03-27T02:30+01:00"), { days: 1 })).toBe(
      ms("2027-03-28T03:30+02:00"),
    );
    expect(always.add(ms("2027-10-30T02:30+02:00"), { days: 1 })).toBe(
      ms("2027-10-31T02:30+02:00"),
    );
  });

  it("is null when 366 dates in a row have no working day", () => {
    const at = winter("04", "10:00");
    expect(stockholm({}).add(at, { days: 1 })).toBeNull();
    expect(stockholm(EVERY_DAY, { "2027-01-05/2028-01-05": [] }).add(at, { days: 1 })).toBeNull();
    expect(stockholm(EVERY_DAY, { "2027-01-05/2028-01-04": [] }).add(at, { days: 1 })).toBe(
      ms("2028-01-05T10:00+01:00"),
    );
  });

  it("is null past the year 9999 and before the year 101", () => {
    const always = stockholm(EVERY_DAY);
    expect(always.add(Date.parse("9999-12-30T12:00Z"), { days: 2 })).toBeNull();
    expect(always.subtract(Date.parse("0101-01-02T12:00Z"), { days: 2 })).toBeNull();
  });

  // The date 2011-12-30 did not exist in Apia. It has hours in the tables, so it counts, and a
  // result on it moves forward to the 31st, as a skipped time does.
  it("counts a date that a zone skipped, and moves a result on it forward", () => {
    const apia = openingHours({ timeZone: "Pacific/Apia", week: EVERY_DAY });
    const at = ms("2011-12-29T10:00-10:00");
    const after = ms("2011-12-31T10:00+14:00");
    expect(apia.add(at, { days: 1 })).toBe(after);
    expect(apia.add(at, { days: 2 })).toBe(after);
    expect(apia.add(at, { days: 3 })).toBe(ms("2012-01-01T10:00+14:00"));
    expect(apia.daysBetween(at, after)).toBe(2);
    expect(apia.subtract(after, { days: 1 })).toBe(after);
    expect(apia.subtract(after, { days: 2 })).toBe(at);
  });
});

describe("daysBetween", () => {
  it("counts the working days after a up to and including b", () => {
    expect(shop.daysBetween("2027-01-09", "2027-01-13")).toBe(3);
    expect(shop.daysBetween("2027-01-04", "2027-01-07")).toBe(3);
    expect(shop.daysBetween(winter("04", "23:00"), winter("05", "01:00"))).toBe(1);
  });

  it("counts from b up to but not including a backwards", () => {
    expect(shop.daysBetween("2027-01-09", "2027-01-06")).toBe(-3);
    expect(shop.daysBetween("2027-01-13", "2027-01-09")).toBe(-2);
  });

  it("is zero, never -0, for one date or for closed dates", () => {
    expect(shop.daysBetween("2027-01-04", "2027-01-04")).toBe(0);
    expect(shop.daysBetween("2027-01-10", "2027-01-09")).toBe(0);
  });

  it("refuses what names no date", () => {
    expect(() => shop.daysBetween("monday", "2027-01-04")).toThrow(
      '"monday" is not a date in YYYY-MM-DD form',
    );
  });
});

describe("refusals", () => {
  const SHAPE = "amount must be an object such as { hours: 8 } or { days: 3 }, got";
  const BOTH =
    "days cannot be combined with hours or minutes, because the order would be ambiguous; use two calls";

  it.each([
    [undefined, `${SHAPE} nothing`],
    [null, `${SHAPE} null`],
    [8, `${SHAPE} a number`],
    [[1], `${SHAPE} an array`],
    [new Map(), `${SHAPE} an object`],
    [{}, "amount has no unit; pass { hours }, { minutes } or { days }"],
    [{ hours: undefined }, "amount has no unit; pass { hours }, { minutes } or { days }"],
    [{ day: 1 }, '"day" is not a unit; use hours, minutes or days'],
    [{ hours: 1, weeks: 1 }, '"weeks" is not a unit; use hours, minutes or days'],
    [{ days: 1, hours: 1 }, BOTH],
    [{ days: 1, minutes: 0 }, BOTH],
    [{ hours: "2" }, "hours must be a finite number, got a string"],
    [{ minutes: Number.NaN }, "minutes must be a finite number, got NaN"],
    [{ days: Infinity }, "days must be a finite number, got Infinity"],
    [{ days: 1.5 }, "days must be a whole number, got 1.5; for part of a day, use hours"],
  ])("refuses %o", (amount, message) => {
    for (const method of [shop.add, shop.subtract]) {
      const call = () => method(0, amount as { hours: number });
      expect(call).toThrow(TypeError);
      expect(call).toThrow(new TypeError(message));
    }
  });

  it.each(["hours", "minutes", "days"])("points to the opposite method for negative %s", (unit) => {
    const amount = { [unit]: -1 } as { hours: number };
    expect(() => shop.add(0, amount)).toThrow(
      new TypeError(`${unit} must not be negative, got -1; use subtract with a positive amount`),
    );
    expect(() => shop.subtract(0, amount)).toThrow(
      new TypeError(`${unit} must not be negative, got -1; use add with a positive amount`),
    );
  });

  it("accepts an explicitly undefined unit beside another", () => {
    const at = winter("04", "10:00");
    expect(shop.add(at, { days: 1, hours: undefined })).toBe(winter("05", "10:00"));
    expect(shop.add(at, { hours: 1, days: undefined })).toBe(winter("04", "11:00"));
  });

  it("refuses a string as a moment", () => {
    const text = "2027-01-04" as unknown as number;
    expect(() => shop.add(text, { hours: 1 })).toThrow("Expected a Date");
    expect(() => shop.between(0, text)).toThrow("Expected a Date");
  });
});
