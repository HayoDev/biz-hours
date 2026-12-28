// What the two sources said when read on 2026-12-28:
// - Google, https://developers.google.com/search/docs/appearance/structured-data/local-business
//   (last updated 2026-09-08)
// - schema.org, https://schema.org/OpeningHoursSpecification
//
// Past midnight: Google says to "define opening and closing hours using a single
// OpeningHoursSpecification property"; schema.org says a `closes` less than `opens` spans over the
// next day.
// All day: Google says `00:00` to `23:59`. schema.org is silent.
// Closed: Google says to "set both opens and closes properties to "00:00"". schema.org says "The
// place is open if the opens property is specified, and closed otherwise." Owner decision
// 2026-12-28, ruling R4: Google's form is written, and both forms are read as closed.
// Seasons: Google defines them with `validFrom` and `validThrough`, and says hours without the two
// "are valid year-round". Neither page shows `dayOfWeek` together with dates, so the encoding of a
// seasonal week is this library's reading of the vocabulary.
//
// Owner decision 2026-12-28, ruling R3: every entry, dated or not, is written to
// `openingHoursSpecification`, as Google documents. `specialOpeningHoursSpecification` is not
// written.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dayNumber, formatDate, parseDate, WEEKDAYS } from "../src/calendar";
import { compile, OpeningHoursError } from "../src/parse";
import { openingHours } from "../src/schedule";
import { fromSchemaOrg, toSchemaOrg } from "../src/schema-org";
import type { ScheduleDefinition } from "../src/types";
import { SEASON, SEASONAL, SHOP, STOCKHOLM } from "./fixtures";
import { definition, RUNS, TIMEOUT, week, ZONES } from "./generators";

const S = (o: object) => ({ "@type": "OpeningHoursSpecification", ...o });
const day = (d: string) => `https://schema.org/${d}`;
const D5 = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map(day);
const DATED = { validFrom: "2027-04-01", validThrough: "2027-06-30" };
const CHRISTMAS = { validFrom: "2027-12-24", validThrough: "2027-12-24" };

const write = (def: ScheduleDefinition) => toSchemaOrg(def).openingHoursSpecification;
const readBack = (specs: unknown) => fromSchemaOrg(specs, { timeZone: STOCKHOLM });
const at = (parts: Partial<ScheduleDefinition>): ScheduleDefinition => ({
  timeZone: STOCKHOLM,
  week: {},
  ...parts,
});
const ok = (parts: Partial<ScheduleDefinition>) => ({ ok: true, definition: at(parts) });
const bad = (path: string, message: string) => ({ ok: false, issues: [{ path, message }] });

describe("toSchemaOrg", () => {
  it("writes the weekly ranges, then the dated exceptions, to one list", () => {
    const out = toSchemaOrg(SHOP);
    expect(Object.keys(out)).toEqual(["openingHoursSpecification"]);
    expect(out.openingHoursSpecification).toEqual([
      S({ dayOfWeek: [day("Monday")], opens: "09:00", closes: "18:00" }),
      S({ dayOfWeek: [day("Friday")], opens: "09:00", closes: "12:00" }),
      S({ dayOfWeek: [day("Friday")], opens: "13:00", closes: "18:00" }),
      S({ dayOfWeek: [day("Saturday")], opens: "18:00", closes: "02:00" }),
      S({ opens: "09:00", closes: "13:00", ...CHRISTMAS }),
      S({ opens: "00:00", closes: "00:00", validFrom: "2027-12-25", validThrough: "2027-12-25" }),
      S({ opens: "00:00", closes: "00:00", validFrom: "2027-07-12", validThrough: "2027-07-25" }),
    ]);
  });

  it("writes seasonal weeks between the regular week and the dated exceptions", () => {
    expect(write(SEASONAL)).toEqual([
      S({ dayOfWeek: D5, opens: "10:00", closes: "18:00" }),
      S({ dayOfWeek: [day("Saturday")], opens: "10:00", closes: "16:00" }),
      S({ dayOfWeek: D5, opens: "09:00", closes: "21:00", ...DATED }),
      S({ dayOfWeek: [day("Saturday")], opens: "09:00", closes: "18:00", ...DATED }),
      S({ dayOfWeek: [day("Sunday")], opens: "10:00", closes: "18:00", ...DATED }),
      S({ opens: "00:00", closes: "00:00", validFrom: "2027-05-13", validThrough: "2027-05-16" }),
      S({ opens: "12:00", closes: "16:00", validFrom: "2027-05-17", validThrough: "2027-05-17" }),
    ]);
  });

  it("lists the days a season closes, so it never falls back to the regular week", () => {
    const def = at({ exceptions: { [SEASON]: { mon: ["09:00-17:00"] } } });
    const rest = ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(day);
    expect(write(def)).toEqual([
      S({ dayOfWeek: [day("Monday")], opens: "09:00", closes: "17:00", ...DATED }),
      S({ dayOfWeek: rest, opens: "00:00", closes: "00:00", ...DATED }),
    ]);
    expect(readBack(write(def))).toEqual({ ok: true, definition: def });
  });

  it("keeps a season that is closed all week", () => {
    const def = at({ week: { mon: ["09:00-17:00"] }, exceptions: { [SEASON]: {} } });
    expect(readBack(write(def))).toEqual({ ok: true, definition: def });
  });

  it("gives one entry to the days that share a range", () => {
    const hours = ["09:00-18:00"] as const;
    const def = at({ week: { mon: hours, tue: hours, wed: hours, thu: hours, fri: hours } });
    expect(write(def)).toEqual([S({ dayOfWeek: D5, opens: "09:00", closes: "18:00" })]);
  });

  it("writes weekly ranges as given, without merging them", () => {
    const def = at({ week: { mon: ["10:00-14:00", "09:00-11:00", "10:00-14:00"] } });
    expect(write(def)).toEqual([
      S({ dayOfWeek: [day("Monday")], opens: "10:00", closes: "14:00" }),
      S({ dayOfWeek: [day("Monday")], opens: "09:00", closes: "11:00" }),
    ]);
  });

  it.each(["00:00-24:00", "00:00-00:00"] as const)("writes all day (%s) as 23:59", (range) => {
    const out = write(at({ week: { mon: [range] } }));
    expect(out).toEqual([S({ dayOfWeek: [day("Monday")], opens: "00:00", closes: "23:59" })]);
    expect(readBack(out)).toEqual(ok({ week: { mon: ["00:00-24:00"] } }));
  });

  it("writes an end at midnight as 00:00, which reads back as the same hours", () => {
    const def = at({ week: { mon: ["18:00-24:00"] } });
    const out = write(def);
    expect(out).toEqual([S({ dayOfWeek: [day("Monday")], opens: "18:00", closes: "00:00" })]);
    expect(readBack(out)).toEqual(ok({ week: { mon: ["18:00-00:00"] } }));
    expect(compile(at({ week: { mon: ["18:00-00:00"] } })).week).toEqual(compile(def).week);
  });

  it("leaves out a one-day span that the same single date overrides", () => {
    const def = at({
      exceptions: { "2027-12-24/2027-12-24": ["10:00-11:00"], "2027-12-24": ["09:00-13:00"] },
    });
    const out = write(def);
    expect(out).toEqual([S({ opens: "09:00", closes: "13:00", ...CHRISTMAS })]);
    expect(readBack(out)).toEqual(ok({ exceptions: { "2027-12-24": ["09:00-13:00"] } }));
  });

  it("keeps the hours of a single date over a one-day span of the same date", () => {
    const def: ScheduleDefinition = {
      timeZone: "UTC",
      week: {},
      exceptions: {
        "2027-01-04": ["09:00-10:00"],
        "2027-01-04/2027-01-04": ["12:00-13:00"],
      },
    };
    const result = fromSchemaOrg(write(def), { timeZone: "UTC" });
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const expected = openingHours(def).on("2027-01-04");
    expect(expected.ranges).toEqual([{ start: "09:00", end: "10:00", endsNextDay: false }]);
    expect(openingHours(result.definition).on("2027-01-04")).toEqual(expected);
  });

  it("writes a one-day span on its own", () => {
    const def = at({ exceptions: { "2027-12-24/2027-12-24": ["10:00-11:00"] } });
    expect(write(def)).toEqual([S({ opens: "10:00", closes: "11:00", ...CHRISTMAS })]);
  });

  it("throws OpeningHoursError for an invalid definition", () => {
    const def = at({ week: { mon: ["09:00-18:60"] } });
    expect(() => toSchemaOrg(def)).toThrow(OpeningHoursError);
    expect(() => toSchemaOrg(def)).toThrow("week.mon[0]: end is not a valid time");
  });
});

describe("fromSchemaOrg", () => {
  it.each([
    ["a shop", SHOP],
    ["a shop with seasons", SEASONAL],
  ])("reads back what was written for %s", (_name, def) => {
    expect(readBack(write(def))).toEqual({ ok: true, definition: def });
  });

  it("accepts one day as a string, every spelling of a day, and seconds", () => {
    const specs = [
      { dayOfWeek: "Monday", opens: "09:00:00", closes: "18:00:00" },
      { dayOfWeek: "http://schema.org/Tuesday", opens: "09:00", closes: "18:00" },
      { dayOfWeek: ["https://schema.org/Wednesday"], opens: "09:00", closes: "18:00" },
    ];
    const hours = ["09:00-18:00"] as const;
    expect(readBack(specs)).toEqual(ok({ week: { mon: hours, tue: hours, wed: hours } }));
  });

  it("reads equal dates with dayOfWeek as a week under a span key", () => {
    const specs = [S({ dayOfWeek: "Friday", opens: "09:00", closes: "12:00", ...CHRISTMAS })];
    expect(readBack(specs)).toEqual(
      ok({ exceptions: { "2027-12-24/2027-12-24": { fri: ["09:00-12:00"] } } }),
    );
  });

  describe.each([
    ["00:00 and 00:00", { opens: "00:00", closes: "00:00" }],
    ["00:00:00 and 00:00:00", { opens: "00:00:00", closes: "00:00:00" }],
    ["neither opens nor closes", {}],
    ["undefined times", { opens: undefined, closes: undefined }],
  ])("closed, written as %s", (_name, times) => {
    it("closes a date", () => {
      const specs = [S({ ...times, ...CHRISTMAS })];
      expect(readBack(specs)).toEqual(ok({ exceptions: { "2027-12-24": [] } }));
    });

    it("closes a day of a season", () => {
      const specs = [
        S({ dayOfWeek: "Monday", opens: "09:00", closes: "17:00", ...DATED }),
        S({ dayOfWeek: "Sunday", ...times, ...DATED }),
      ];
      expect(readBack(specs)).toEqual(ok({ exceptions: { [SEASON]: { mon: ["09:00-17:00"] } } }));
    });

    it("closes a weekday", () => {
      const specs = [S({ dayOfWeek: "Sunday", ...times })];
      expect(readBack(specs)).toEqual(ok({}));
    });
  });

  it("reads an empty list as never open", () => {
    expect(readBack([])).toEqual(ok({}));
  });

  it("reads back a closed date next to a one-day season that is closed all week", () => {
    const def: ScheduleDefinition = {
      timeZone: "UTC",
      week: {},
      exceptions: { "2027-01-04": [], "2027-01-04/2027-01-04": {} },
    };
    expect(fromSchemaOrg(write(def), { timeZone: "UTC" })).toEqual({ ok: true, definition: def });
  });

  const monday = { dayOfWeek: "Monday", opens: "09:00", closes: "18:00" };

  it("reports dates used both with and without dayOfWeek", () => {
    const specs = [
      { ...monday, ...DATED },
      { opens: "09:00", closes: "18:00", ...DATED },
    ];
    expect(readBack(specs)).toEqual(bad("[1]", "this span has entries with and without dayOfWeek"));
  });

  it("reports dates used without and then with dayOfWeek", () => {
    const specs = [
      { opens: "09:00", closes: "18:00", ...DATED },
      { ...monday, ...DATED },
    ];
    expect(readBack(specs)).toEqual(bad("[1]", "this span has entries with and without dayOfWeek"));
  });

  const CONTRADICTION = "closed in one entry and open in another";
  const OPEN = { opens: "09:00", closes: "10:00" };
  const KINDS = [
    ["a weekday", { dayOfWeek: "Monday" }],
    ["a day of a season", { dayOfWeek: "Monday", ...DATED }],
    ["a date", CHRISTMAS],
    ["a span", DATED],
  ] as const;

  describe.each([
    ["00:00 and 00:00", { opens: "00:00", closes: "00:00" }],
    ["no times", {}],
  ])("closed, written as %s", (_name, closed) => {
    it.each(KINDS)("reports %s that is also given hours later", (_kind, which) => {
      const specs = [
        { ...which, ...closed },
        { ...which, ...OPEN },
      ];
      expect(readBack(specs)).toEqual(bad("[1]", CONTRADICTION));
    });

    it.each(KINDS)("reports %s that is closed after being given hours", (_kind, which) => {
      const specs = [
        { ...which, ...OPEN },
        { ...which, ...closed },
      ];
      expect(readBack(specs)).toEqual(bad("[1]", CONTRADICTION));
    });

    it.each(KINDS)("accepts %s closed twice", (_kind, which) => {
      const specs = [
        { ...which, ...closed },
        { ...which, opens: "00:00", closes: "00:00" },
      ];
      expect(readBack(specs).ok).toBe(true);
    });
  });

  it("reports a later entry once, however many of its days contradict", () => {
    const dayOfWeek = ["Monday", "Tuesday"];
    const specs = [{ dayOfWeek }, { dayOfWeek, ...OPEN }];
    expect(readBack(specs)).toEqual(bad("[1]", CONTRADICTION));
  });

  it("treats the same day in the regular week and in a season as different days", () => {
    const specs = [
      { dayOfWeek: "Monday", ...OPEN },
      { dayOfWeek: "Monday", ...DATED },
    ];
    expect(readBack(specs).ok).toBe(true);
  });

  it.each(["validFrom", "validThrough"])("reports %s on its own", (property) => {
    expect(readBack([{ ...monday, [property]: "2027-04-01" }])).toEqual(
      bad("[0]", "validFrom and validThrough must both be given"),
    );
  });

  it("reports an entry with neither dayOfWeek nor dates", () => {
    expect(readBack([{ opens: "09:00", closes: "18:00" }])).toEqual(
      bad("[0]", "needs dayOfWeek, or validFrom and validThrough"),
    );
  });

  it.each([
    ["Funday", "Funday"],
    ["https://schema.org/PublicHolidays", "https://schema.org/PublicHolidays"],
    [["Monday", "mon"], "mon"],
  ])("reports the day %j", (dayOfWeek, shown) => {
    expect(readBack([{ ...monday, dayOfWeek }])).toEqual(
      bad("[0].dayOfWeek", `"${shown}" is not a day from Monday to Sunday`),
    );
  });

  const NOT_A_NAME = "dayOfWeek must be a day name or a list of day names";

  it.each([
    ["a number", 1],
    ["null", null],
    ["an object", { toString: 1 }],
    ["a nested array", [["Monday"]]],
  ])("reports %s as a day without showing it", (_name, dayOfWeek) => {
    expect(readBack([{ ...monday, dayOfWeek }])).toEqual(bad("[0].dayOfWeek", NOT_A_NAME));
  });

  it("does not throw on a deeply nested dayOfWeek", () => {
    let dayOfWeek: unknown = "Monday";
    for (let i = 0; i < 20_000; i++) dayOfWeek = [dayOfWeek];
    expect(readBack([{ ...monday, dayOfWeek }])).toEqual(bad("[0].dayOfWeek", NOT_A_NAME));
  });

  it("does not throw however many issues validate finds", () => {
    const first = dayNumber(2027, 1, 1);
    // Long enough that spreading the issues into a call would overflow the stack.
    const count = 200_000;
    const specs = Array.from({ length: count }, (_, i) => ({
      validFrom: formatDate(first + i),
      validThrough: formatDate(first + i + count),
    }));
    const result = readBack(specs);
    expect(result.ok ? 0 : result.issues.length).toBe(count - 1); // one for every span but the first
  });

  it("counts a day named more than once in an entry once", () => {
    const dayOfWeek = ["Monday", "http://schema.org/Monday", "https://schema.org/Monday"];
    expect(readBack([{ ...monday, dayOfWeek }])).toEqual(ok({ week: { mon: ["09:00-18:00"] } }));
  });

  it("reports a dayOfWeek that names no day, rather than reading the entry as a date", () => {
    expect(readBack([{ ...monday, dayOfWeek: [], ...DATED }])).toEqual(
      bad("[0].dayOfWeek", "dayOfWeek lists no day; name at least one, or leave it out"),
    );
  });

  describe.each(["opens", "closes"])("%s", (property) => {
    const message = `${property} is not a valid time`;

    it.each(["9:00", "24:00", "09:60", "09:00:30", "09:00Z", "", 900, null])(
      "rejects %j",
      (value) => {
        expect(readBack([{ ...monday, [property]: value }])).toEqual(
          bad(`[0].${property}`, message),
        );
      },
    );

    it("is required when the other time is given", () => {
      const spec = { ...monday, [property]: undefined };
      expect(readBack([spec])).toEqual(bad(`[0].${property}`, message));
    });
  });

  it("does not read null times as closed", () => {
    expect(readBack([{ ...monday, opens: null, closes: null }])).toEqual({
      ok: false,
      issues: [
        { path: "[0].opens", message: "opens is not a valid time" },
        { path: "[0].closes", message: "closes is not a valid time" },
      ],
    });
  });

  it.each(["2027-02-30", "2027-4-1", "2027-04-01/2027-06-30", "2027-04-01T00:00", 2027, null])(
    "reports the date %j",
    (value) => {
      expect(readBack([{ ...monday, validFrom: value, validThrough: "2027-06-30" }])).toEqual(
        bad("[0].validFrom", "validFrom is not a date (YYYY-MM-DD)"),
      );
    },
  );

  it.each([null, undefined, "Monday", 1, []])("reports the entry %j", (entry) => {
    expect(readBack([entry])).toEqual(bad("[0]", "expected an OpeningHoursSpecification object"));
  });

  it.each([undefined, null, {}, "[]"])("reports input that is not a list: %j", (specs) => {
    expect(readBack(specs)).toEqual(
      bad("", "expected a list of OpeningHoursSpecification objects"),
    );
  });

  it("reports every entry that is wrong", () => {
    expect(readBack([{ ...monday, opens: "x" }, monday, {}])).toEqual({
      ok: false,
      issues: [
        { path: "[0].opens", message: "opens is not a valid time" },
        { path: "[2]", message: "needs dayOfWeek, or validFrom and validThrough" },
      ],
    });
  });

  it("returns the timeZone issue for a bad zone", () => {
    expect(fromSchemaOrg([monday], { timeZone: "Mars/Olympus" })).toEqual(
      bad("timeZone", '"Mars/Olympus" is not an IANA time zone'),
    );
  });

  it("returns what validate finds in the assembled definition", () => {
    const specs = [
      { validFrom: "2027-01-01", validThrough: "2027-01-10" },
      { validFrom: "2027-01-05", validThrough: "2027-01-15" },
    ];
    expect(readBack(specs)).toEqual(
      bad(
        'exceptions["2027-01-05/2027-01-15"]',
        'partly overlaps the span "2027-01-01/2027-01-10"',
      ),
    );
  });
});

/** The first 14 dates of every exception key. */
function exceptionDates(def: ScheduleDefinition): string[] {
  return Object.keys(def.exceptions ?? {}).flatMap((key) => {
    const [from = "", to = from] = key.split("/");
    const first = parseDate(from) ?? dayNumber(1970, 1, 1);
    const length = Math.min((parseDate(to) ?? first) - first + 1, 14);
    return Array.from({ length }, (_, i) => formatDate(first + i));
  });
}

/** Whether a definition holds `00:00-23:59`, which is read back as `00:00-24:00`. */
function hasAlmostAllDay(def: ScheduleDefinition): boolean {
  const weeks = [def.week];
  const lists: (readonly string[])[] = [];
  for (const value of Object.values(def.exceptions ?? {})) {
    if (Array.isArray(value)) lists.push(value);
    else weeks.push(value as ScheduleDefinition["week"]);
  }
  for (const week of weeks) lists.push(...WEEKDAYS.map((name) => week[name] ?? []));
  return lists.some((list) => list.includes("00:00-23:59"));
}

/** Checks that reading what was written for a definition gives the same hours. */
function expectRoundTrip(def: ScheduleDefinition): void {
  const result = fromSchemaOrg(write(def), { timeZone: def.timeZone });
  if (!result.ok) {
    expect(result.issues).toEqual([]);
    return;
  }
  const before = openingHours(def);
  const after = openingHours(result.definition);
  expect(after.week()).toEqual(before.week());
  for (const date of exceptionDates(def)) {
    expect(after.on(date)).toEqual(before.on(date));
    expect(after.week({ on: date })).toEqual(before.week({ on: date }));
  }
}

describe("round trip", () => {
  const cases = fc
    .tuple(fc.constantFrom(...ZONES), fc.integer({ min: 0, max: Date.UTC(2035, 0, 1) }))
    .chain(([timeZone, epochMs]) => definition(timeZone, epochMs));

  it(
    "gives back the same hours for any valid definition",
    async () => {
      await fc.assert(
        fc.property(cases, (def) => {
          fc.pre(!hasAlmostAllDay(def));
          expectRoundTrip(def);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );

  // The general generator seldom puts a single date and a one-day span on the same date.
  const list = week.map((hours) => hours.mon ?? []);
  const sameDate = fc
    .record({ regular: week, single: list, span: fc.oneof(list, week) })
    .map(({ regular, single, span }) =>
      at({
        week: regular,
        exceptions: { "2027-01-04": single, "2027-01-04/2027-01-04": span },
      }),
    );

  it(
    "gives back the same hours for a single date next to a one-day span of it",
    async () => {
      await fc.assert(
        fc.property(sameDate, (def) => {
          fc.pre(!hasAlmostAllDay(def));
          expectRoundTrip(def);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT,
  );
});
