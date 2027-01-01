import { describe, expect, it } from "vitest";
import { dayNumber } from "../src/calendar";
import { compile, OpeningHoursError, parseRange, validate } from "../src/parse";
import { SEASON, SEASONAL, SHOP, STOCKHOLM } from "./fixtures";

const def = (extra: object): object => ({ timeZone: STOCKHOLM, week: {}, ...extra });
const fri = (second: unknown): object => def({ week: { fri: ["09:00-12:00", second] } });
const exceptions = (value: object): object => def({ exceptions: value });
const at = (key: string): string => `exceptions["${key}"]`;

describe("parseRange", () => {
  it("reads a range as minutes, running into the next day when the end is not later", () => {
    expect(parseRange("00:00-24:00")).toEqual({ start: 0, end: 1440 });
    expect(parseRange("00:00-00:00")).toEqual({ start: 0, end: 1440 });
    expect(parseRange("09:00-09:00")).toEqual({ start: 540, end: 1980 });
    expect(parseRange("23:59-00:00")).toEqual({ start: 1439, end: 1440 });
  });

  it("returns null for anything else", () => {
    for (const bad of ["9-5", "24:00-02:00", "09:00-24:01", "09:00-18:00\n", 900, null]) {
      expect(parseRange(bad)).toBeNull();
    }
  });
});

describe("compile", () => {
  it("compiles the regular week", () => {
    expect(validate(SHOP)).toEqual([]);
    const c = compile(SHOP);
    expect(c.timeZone).toBe(STOCKHOLM);
    expect(c.week[0]).toEqual([{ start: 540, end: 1080 }]);
    expect(c.week[1]).toEqual([]);
    expect(c.week[4]).toEqual([
      { start: 540, end: 720 },
      { start: 780, end: 1080 },
    ]);
    expect(c.week[5]).toEqual([{ start: 1080, end: 1560 }]);
  });

  it("sorts and merges overlapping and touching ranges within a day", () => {
    const c = compile(def({ week: { mon: ["17:00-19:00", "09:00-12:00", "12:00-18:00"] } }));
    expect(c.week[0]).toEqual([{ start: 540, end: 1140 }]);
  });

  it("applies exceptions", () => {
    const c = compile(SHOP);
    expect(c.rangesOn(dayNumber(2027, 1, 4))).toEqual({
      ranges: [{ start: 540, end: 1080 }],
      exception: false,
      season: null,
    });
    expect(c.rangesOn(dayNumber(2027, 12, 24))).toEqual({
      ranges: [{ start: 540, end: 780 }],
      exception: true,
      season: null,
    });
    const closed = { ranges: [], exception: true, season: null };
    expect(c.rangesOn(dayNumber(2027, 12, 25))).toEqual(closed);
    expect(c.rangesOn(dayNumber(2027, 7, 20))).toEqual(closed);
  });

  it("lets a single date win over a span that covers it", () => {
    const c = compile(exceptions({ "2027-07-12/2027-07-25": [], "2027-07-20": ["10:00-12:00"] }));
    expect(c.rangesOn(dayNumber(2027, 7, 20)).ranges).toEqual([{ start: 600, end: 720 }]);
  });

  it("applies seasonal weeks", () => {
    const g = compile(SEASONAL);
    // Wednesday before the season
    expect(g.rangesOn(dayNumber(2027, 3, 31))).toEqual({
      ranges: [{ start: 600, end: 1080 }],
      exception: false,
      season: null,
    });
    expect(g.rangesOn(dayNumber(2027, 4, 1))).toEqual({
      ranges: [{ start: 540, end: 1260 }],
      exception: false,
      season: SEASON,
    });
    // Sunday: open in season only
    expect(g.rangesOn(dayNumber(2027, 4, 4)).ranges).toEqual([{ start: 600, end: 1080 }]);
    // nested closure wins over the season
    expect(g.rangesOn(dayNumber(2027, 5, 14))).toEqual({
      ranges: [],
      exception: true,
      season: null,
    });
    // single date wins
    expect(g.rangesOn(dayNumber(2027, 5, 17))).toEqual({
      ranges: [{ start: 720, end: 960 }],
      exception: true,
      season: null,
    });
    expect(g.rangesOn(dayNumber(2027, 6, 30)).season).toBe(SEASON); // the last day is inside
    expect(g.rangesOn(dayNumber(2027, 7, 4)).ranges).toEqual([]); // Sunday after the season
  });

  it("gives the week in force, ignoring list-valued keys", () => {
    const g = compile(SEASONAL);
    expect(g.weekOn(dayNumber(2027, 5, 14)).season).toBe(SEASON);
    expect(g.weekOn(dayNumber(2027, 7, 1)).season).toBeNull();
    expect(g.weekOn(dayNumber(2027, 7, 1)).week).toEqual(g.week);
  });

  it("takes the week of the innermost span", () => {
    const inner = "2027-05-01/2027-05-31";
    const c = compile(
      exceptions({ [inner]: { mon: ["10:00-11:00"] }, [SEASON]: { mon: ["09:00-18:00"] } }),
    );
    expect(c.rangesOn(dayNumber(2027, 5, 3)).season).toBe(inner);
    expect(c.weekOn(dayNumber(2027, 5, 3)).season).toBe(inner);
    expect(c.rangesOn(dayNumber(2027, 6, 7)).season).toBe(SEASON);
  });

  it("closes a missing day in a seasonal week, and the whole span for {}", () => {
    const span = "2027-01-04/2027-01-10";
    const c = compile(def({ week: { mon: ["09:00-18:00"] }, exceptions: { [span]: {} } }));
    expect(c.rangesOn(dayNumber(2027, 1, 4))).toEqual({
      ranges: [],
      exception: false,
      season: span,
    });
  });

  it("is unaffected by later mutation of the input", () => {
    const input = {
      timeZone: STOCKHOLM,
      week: { mon: ["09:00-18:00"] },
      exceptions: {
        "2027-12-24": ["09:00-13:00"],
        [SEASON]: { mon: ["10:00-12:00"] },
      } as Record<string, unknown>,
    };
    const c = compile(input);
    input.timeZone = "UTC";
    input.week.mon.push("19:00-20:00");
    (input.exceptions["2027-12-24"] as string[]).length = 0;
    (input.exceptions[SEASON] as { mon: string[] }).mon[0] = "00:00-24:00";
    input.exceptions["2027-01-04"] = [];

    expect(c.timeZone).toBe(STOCKHOLM);
    expect(c.week[0]).toEqual([{ start: 540, end: 1080 }]);
    expect(c.rangesOn(dayNumber(2027, 1, 4)).ranges).toEqual([{ start: 540, end: 1080 }]);
    expect(c.rangesOn(dayNumber(2027, 12, 24)).ranges).toEqual([{ start: 540, end: 780 }]);
    expect(c.rangesOn(dayNumber(2027, 4, 5)).ranges).toEqual([{ start: 600, end: 720 }]);
  });

  it("throws an OpeningHoursError listing every issue", () => {
    const bad = { timeZone: "Mars/Olympus", week: { fri: ["13:00-25:00"] } };
    let error: unknown;
    try {
      compile(bad);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(OpeningHoursError);
    expect((error as OpeningHoursError).name).toBe("OpeningHoursError");
    expect((error as OpeningHoursError).issues).toEqual(validate(bad));
    expect((error as OpeningHoursError).message).toBe(
      'Invalid opening hours:\n- timeZone: "Mars/Olympus" is not an IANA time zone\n' +
        "- week.fri[0]: end is not a valid time",
    );
  });

  it("names the failing path in the message", () => {
    expect(() => compile(fri("13:00-25:00"))).toThrow(
      "Invalid opening hours:\n- week.fri[1]: end is not a valid time",
    );
  });
});

describe("validate issues", () => {
  const one = (input: unknown, path: string, message: string): void => {
    expect(validate(input)).toEqual([{ path, message }]);
  };

  it("rejects a definition that is not an object", () => {
    for (const input of [null, undefined, 42, "x", [], new Map()]) {
      one(input, "", "definition must be an object");
    }
  });

  it("requires a time zone", () => {
    one({ week: {} }, "timeZone", "timeZone is required");
    one(def({ timeZone: 5 }), "timeZone", "timeZone is required");
  });

  it("rejects a time zone that is not an IANA name", () => {
    for (const zone of ["Mars/Olympus", "+01:00", "-05:00", ""]) {
      one(def({ timeZone: zone }), "timeZone", `"${zone}" is not an IANA time zone`);
    }
  });

  it("accepts a zone name in any letter case", () => {
    expect(validate(def({ timeZone: "europe/stockholm" }))).toEqual([]);
  });

  it("requires a week", () => {
    one({ timeZone: STOCKHOLM }, "week", "week is required");
  });

  it("requires the week to be an object", () => {
    for (const week of [null, [], "mon", new Map()]) {
      one(def({ week }), "week", "week must be an object");
    }
  });

  it("rejects an unknown day", () => {
    one(
      def({ week: { monday: ["09:00-18:00"] } }),
      "week.monday",
      "unknown day; use mon, tue, wed, thu, fri, sat or sun",
    );
  });

  it("requires a day to be a list", () => {
    one(def({ week: { fri: "09:00-18:00" } }), "week.fri", "must be a list of ranges");
  });

  it("treats a day set to undefined as closed", () => {
    expect(validate(def({ week: { fri: undefined } }))).toEqual([]);
  });

  it("rejects something that is not a range", () => {
    for (const bad of ["9-5", 900, null]) {
      one(fri(bad), "week.fri[1]", "not in the form 09:00-17:00");
    }
    const holed = ["09:00-12:00"];
    holed.length = 2;
    one(def({ week: { fri: holed } }), "week.fri[1]", "not in the form 09:00-17:00");
  });

  it("rejects a start that is not a time", () => {
    for (const bad of ["24:00-02:00", "09:60-10:00"]) {
      one(fri(bad), "week.fri[1]", "start is not a valid time");
    }
  });

  it("rejects an end that is not a time", () => {
    one(fri("09:00-25:00"), "week.fri[1]", "end is not a valid time");
    one(fri("09:00-24:30"), "week.fri[1]", "end is not a valid time");
  });

  it("requires exceptions to be an object", () => {
    for (const value of [null, [], 1]) {
      one(def({ exceptions: value }), "exceptions", "exceptions must be an object");
    }
  });

  it("rejects a key that is not a date or a span", () => {
    one(
      exceptions({ "2027-2-3": [] }),
      at("2027-2-3"),
      "not a date (YYYY-MM-DD) or a span (YYYY-MM-DD/YYYY-MM-DD)",
    );
  });

  it("rejects a date that does not exist", () => {
    for (const key of ["2027-02-30", "2027-02-01/2027-02-30"]) {
      one(exceptions({ [key]: [] }), at(key), "not a real calendar date");
    }
  });

  it("rejects a span that ends before it starts", () => {
    const key = "2027-07-25/2027-07-12";
    one(exceptions({ [key]: [] }), at(key), "span ends before it starts");
  });

  it("rejects spans that partly overlap, at the later key", () => {
    const first = "2027-07-10/2027-07-20";
    const later = "2027-07-01/2027-07-10";
    one(exceptions({ [first]: [], [later]: [] }), at(later), `partly overlaps the span "${first}"`);
  });

  it("reports each span once, naming the first span it overlaps", () => {
    const first = "2027-07-01/2027-07-10";
    const second = "2027-07-05/2027-07-15";
    const third = "2027-07-08/2027-07-20";
    const message = `partly overlaps the span "${first}"`;
    expect(validate(exceptions({ [first]: [], [second]: [], [third]: [] }))).toEqual([
      { path: at(second), message },
      { path: at(third), message },
    ]);
  });

  it("reports as many issues as there are overlapping spans, not pairs of them", () => {
    const date = (day: number): string =>
      new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10);
    // Each span starts a day after the one before and ends a day after it.
    const spans = Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => [`${date(1 + i)}/${date(3 + i)}`, []]),
    );
    expect(validate(exceptions(spans))).toHaveLength(499);
  });

  it("writes an issue without a path as the message alone", () => {
    let thrown: unknown;
    try {
      compile(null);
    } catch (error) {
      thrown = error;
    }
    expect((thrown as Error).message).toBe(
      "Invalid opening hours:\n- definition must be an object",
    );
  });

  it("accepts nested spans and spans that only sit next to each other", () => {
    const nested = { "2027-07-01/2027-07-31": [], "2027-07-01/2027-07-10": [] };
    expect(validate(exceptions(nested))).toEqual([]);
    const adjacent = { "2027-07-01/2027-07-10": [], "2027-07-11/2027-07-20": [] };
    expect(validate(exceptions(adjacent))).toEqual([]);
  });

  it("checks ranges inside an exception", () => {
    const path = `${at("2027-12-24")}[0]`;
    one(exceptions({ "2027-12-24": ["9-5"] }), path, "not in the form 09:00-17:00");
    one(exceptions({ "2027-12-24": ["09:00-25:00"] }), path, "end is not a valid time");
  });

  it("requires an exception value to be a list or a week", () => {
    for (const value of ["09:00-13:00", null, 5, undefined]) {
      one(
        exceptions({ "2027-12-24": value }),
        at("2027-12-24"),
        "must be a list of ranges or a week",
      );
    }
  });

  it("rejects a week on a single date", () => {
    one(
      exceptions({ "2027-05-17": { monday: 1 } }),
      at("2027-05-17"),
      "a single date takes a list of ranges, not a week",
    );
  });

  it("checks a seasonal week like the regular week", () => {
    expect(
      validate(exceptions({ [SEASON]: { monday: [], sat: ["9-5"], sun: "10:00-18:00" } })),
    ).toEqual([
      {
        path: `${at(SEASON)}.monday`,
        message: "unknown day; use mon, tue, wed, thu, fri, sat or sun",
      },
      {
        path: `${at(SEASON)}.sat[0]`,
        message: "not in the form 09:00-17:00",
      },
      { path: `${at(SEASON)}.sun`, message: "must be a list of ranges" },
    ]);
  });

  it("rejects an unknown property", () => {
    one(def({ exception: {} }), "exception", "unknown property");
  });

  it("reports every problem at once", () => {
    const input = { timeZone: "Mars/Olympus", week: { fri: ["09:00-12:00", "13:00-25:00"] } };
    expect(validate(input)).toHaveLength(2);
  });

  it("orders issues as timeZone, week, exceptions, unknown properties", () => {
    const input = {
      extra: 1,
      exceptions: { b: [], a: [] },
      week: { sun: 1, mon: 1 },
    };
    expect(validate(input).map((issue) => issue.path)).toEqual([
      "timeZone",
      "week.sun",
      "week.mon",
      at("b"),
      at("a"),
      "extra",
    ]);
  });

  it("never throws on junk", () => {
    for (const junk of [
      null,
      undefined,
      42,
      "x",
      [],
      { timeZone: 5 },
      { timeZone: STOCKHOLM, week: null },
      { timeZone: STOCKHOLM, week: { mon: "09:00-18:00" } },
      { timeZone: STOCKHOLM, week: { mon: [900, null] } },
      { timeZone: STOCKHOLM, week: {}, exceptions: [] },
    ]) {
      expect(validate(junk).length).toBeGreaterThan(0);
    }
  });
});
