import { afterEach, describe, expect, it, vi } from "vitest";
import { openingHours } from "../src/schedule";
import type { DateInput, Weekday } from "../src/types";
import { SEASON, SEASONAL, SHOP, STOCKHOLM } from "./fixtures";

const hours = openingHours(SHOP);
const seasonal = openingHours(SEASONAL);
const r = (start: string, end: string, endsNextDay = false) => ({ start, end, endsNextDay });
/** Passes a value the types refuse: what plain JavaScript could pass, or a stand-in for Temporal. */
const bad = (value: unknown): DateInput => value as DateInput;
/** Stands in for a Temporal value, which is recognised by its tag. */
const fake = (kind: string, text: string) => ({
  [Symbol.toStringTag]: `Temporal.${kind}`,
  toString: () => text,
});

describe("on", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives the ranges that start on a date", () => {
    expect(hours.on("2027-01-04")).toEqual({
      date: "2027-01-04",
      ranges: [r("09:00", "18:00")],
      exception: false,
      season: null,
    });
    expect(hours.on("2027-01-09").ranges).toEqual([r("18:00", "02:00", true)]);
    expect(hours.on("2027-01-10").ranges).toEqual([]); // Saturday's tail is not listed under Sunday
  });

  it("says when an exception supplied the ranges", () => {
    expect(hours.on("2027-12-24")).toEqual({
      date: "2027-12-24",
      ranges: [r("09:00", "13:00")],
      exception: true,
      season: null,
    });
    expect(hours.on("2027-12-25")).toEqual({
      date: "2027-12-25",
      ranges: [],
      exception: true,
      season: null,
    });
  });

  it("says which season a date is in", () => {
    expect(seasonal.on("2027-04-03")).toEqual({
      date: "2027-04-03",
      ranges: [r("09:00", "18:00")],
      exception: false,
      season: SEASON,
    });
    expect(seasonal.on("2027-05-14")).toEqual({
      date: "2027-05-14",
      ranges: [],
      exception: true,
      season: null,
    });
  });

  it("writes the end of a whole day as 24:00", () => {
    const always = openingHours({ timeZone: STOCKHOLM, week: { mon: ["00:00-24:00"] } });
    expect(always.on("2027-01-04").ranges).toEqual([r("00:00", "24:00")]);
  });

  it("takes a moment as its date in the schedule's zone", () => {
    const at = new Date("2027-01-03T23:30Z"); // already Monday in Stockholm
    expect(hours.on(at).date).toBe("2027-01-04");
    expect(hours.on(at.getTime()).date).toBe("2027-01-04");
  });

  it("means today in the schedule's zone when nothing is passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-03T23:30Z"));
    expect(hours.on().date).toBe("2027-01-04");
  });

  it("takes a PlainDate", () => {
    expect(hours.on(bad(fake("PlainDate", "2027-12-24"))).ranges).toEqual([r("09:00", "13:00")]);
  });

  it("refuses a string that is not a real date", () => {
    expect(() => hours.on("2027-2-3")).toThrow(TypeError);
    expect(() => hours.on("2027-02-30")).toThrow('"2027-02-30" is not a date in YYYY-MM-DD form');
    expect(() => hours.on("")).toThrow('"" is not a date in YYYY-MM-DD form');
    expect(() => hours.on("2027-01-04T09:00")).toThrow(TypeError);
  });

  it.each([
    ["null", null],
    ["a plain object", { year: 2027, month: 1, day: 4 }],
    ["an invalid Date", new Date("nonsense")],
    ["NaN", Number.NaN],
    ["a PlainDateTime", fake("PlainDateTime", "2027-01-04T09:00:00")],
    ["a PlainYearMonth", fake("PlainYearMonth", "2027-01")],
  ])("refuses %s, saying what to pass", (_, value) => {
    expect(() => hours.on(bad(value))).toThrow(TypeError);
    expect(() => hours.on(bad(value))).toThrow(
      'pass a "YYYY-MM-DD" string or a Temporal.PlainDate',
    );
    expect(() => hours.week({ on: bad(value) })).toThrow(TypeError);
  });

  it("returns fresh data on every call", () => {
    const first = hours.on("2027-01-04");
    first.ranges.push(r("20:00", "21:00"));
    Object.assign(first.ranges[0] ?? {}, { start: "00:00" });
    expect(hours.on("2027-01-04").ranges).toEqual([r("09:00", "18:00")]);
  });
});

describe("week", () => {
  const winter = [
    { days: ["mon", "tue", "wed", "thu", "fri"], ranges: [r("10:00", "18:00")] },
    { days: ["sat"], ranges: [r("10:00", "16:00")] },
    { days: ["sun"], ranges: [] },
  ];
  const spring = [
    { days: ["mon", "tue", "wed", "thu", "fri"], ranges: [r("09:00", "21:00")] },
    { days: ["sat"], ranges: [r("09:00", "18:00")] },
    { days: ["sun"], ranges: [r("10:00", "18:00")] },
  ];

  it("groups consecutive days with the same hours", () => {
    expect(hours.week()).toEqual([
      { days: ["mon"], ranges: [r("09:00", "18:00")] },
      { days: ["tue", "wed", "thu"], ranges: [] },
      { days: ["fri"], ranges: [r("09:00", "12:00"), r("13:00", "18:00")] },
      { days: ["sat"], ranges: [r("18:00", "02:00", true)] },
      { days: ["sun"], ranges: [] },
    ]);
  });

  it("starts at weekStart without wrapping around", () => {
    expect(hours.week({ weekStart: "sun" })[0]).toEqual({ days: ["sun"], ranges: [] });
    expect(seasonal.week({ weekStart: "sat" }).map((row) => row.days)).toEqual([
      ["sat"],
      ["sun"],
      ["mon", "tue", "wed", "thu", "fri"],
    ]);
  });

  it("keeps days apart when only their closing times differ", () => {
    const late = openingHours({
      timeZone: STOCKHOLM,
      week: { mon: ["00:00-24:00"], tue: ["00:00-12:00"] },
    });
    expect(late.week().slice(0, 2)).toEqual([
      { days: ["mon"], ranges: [r("00:00", "24:00")] },
      { days: ["tue"], ranges: [r("00:00", "12:00")] },
    ]);
  });

  it("is the season's week on a date inside a season, else the regular one", () => {
    expect(seasonal.week()).toEqual(winter);
    // inside the nested closure the season's week still shows
    expect(seasonal.week({ on: "2027-05-14" })).toEqual(spring);
    expect(seasonal.week({ on: "2027-07-01" })).toEqual(winter);
    // already 1 April in Stockholm
    expect(seasonal.week({ on: new Date("2027-03-31T22:30Z") })).toEqual(spring);
  });

  it("refuses a date that is not one", () => {
    expect(() => seasonal.week({ on: "2027-02-30" })).toThrow(
      '"2027-02-30" is not a date in YYYY-MM-DD form',
    );
  });

  it("refuses an unknown weekStart", () => {
    const weekStart = "monday" as Weekday;
    expect(() => hours.week({ weekStart })).toThrow(TypeError);
    expect(() => hours.week({ weekStart })).toThrow("use mon, tue, wed, thu, fri, sat or sun");
  });

  it.each([
    ["null", null, "null"],
    ["a string", "2027-04-05", "a string"],
    ["a number", 1, "a number"],
    ["an array", ["sun"], "an array"],
  ])("refuses %s as options, saying what to pass", (_, value, got) => {
    const options = value as { weekStart?: Weekday };
    expect(() => hours.week(options)).toThrow(TypeError);
    expect(() => hours.week(options)).toThrow(
      `week options must be an object such as { weekStart: "sun" } or { on: "2027-04-05" }, got ${got}`,
    );
  });

  it("takes undefined or an empty object as no options", () => {
    expect(hours.week(undefined)).toEqual(hours.week());
    expect(hours.week({})).toEqual(hours.week());
  });

  it("returns fresh data on every call", () => {
    const first = hours.week();
    first[0]?.days.push("tue");
    first[0]?.ranges.pop();
    first.pop();
    expect(hours.week()).toHaveLength(5);
    expect(hours.week()[0]).toEqual({ days: ["mon"], ranges: [r("09:00", "18:00")] });
  });
});
