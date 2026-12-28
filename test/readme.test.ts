/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatHours, formatWeek } from "../src/format";
import { OpeningHoursError, openingHours, validate } from "../src/index";
import { fromSchemaOrg, toSchemaOrg } from "../src/schema-org";
import type { ScheduleDefinition } from "../src/types";

// Every `ts` block of the README is copied here between `// readme` and `// readme end`, without its
// imports, and run. The first test fails when the README and these copies differ.

/** Removes the indentation that all lines share, and the blank lines at the ends. */
function dedent(text: string): string {
  const lines = text.split("\n");
  const indents = lines.filter((line) => line.trim() !== "").map((line) => line.search(/\S/));
  const indent = Math.min(...indents);
  return lines
    .map((line) => line.slice(indent))
    .join("\n")
    .trim();
}

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
const readmeBlocks = [...read("../README.md").matchAll(/^```(?:ts|js)\n([\s\S]*?)^```$/gm)].map(
  (match) => match[1] ?? "",
);
const IMPORT = /^import .* from "biz-hours(?:\/format|\/schema-org)?";$/gm;

/** A label with the thin and narrow spaces that `Intl` writes turned into ordinary ones. */
const plain = (text: string | undefined): string => (text ?? "").replace(/\s/g, " ");

describe("README examples", () => {
  it("are all run by this file, word for word", () => {
    const copies = [
      ...read("./readme.test.ts").matchAll(/^ *\/\/ readme\n([\s\S]*?)\/\/ readme end$/gm),
    ];
    expect(copies.map((match) => dedent(match[1] ?? "")).sort()).toEqual(
      readmeBlocks.map((block) => dedent(block.replace(IMPORT, ""))).sort(),
    );
  });

  it("import every function they use", () => {
    const names =
      /\b(openingHours|validate|OpeningHoursError|formatHours|formatWeek|toSchemaOrg|fromSchemaOrg)(?=\()/g;
    for (const block of readmeBlocks) {
      const imports = (block.match(IMPORT) ?? []).join("\n");
      const used = [...block.replace(IMPORT, "").matchAll(names)].map((match) => match[1] ?? "");
      for (const name of used) expect(imports, block).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("the first example", () => {
    // readme
    const bikeShop = openingHours({
      timeZone: "Europe/Stockholm",
      week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"], sat: ["10:00-14:00"] },
      exceptions: { "2027-12-25": [] },
    });

    const at = new Date("2027-01-04T10:00+01:00"); // a Monday
    const open = bikeShop.isOpen(at); // → true
    const change = bikeShop.nextChange(at); // → closes at 2027-01-04T17:00:00.000Z
    const christmas = bikeShop.on("2027-12-25"); // → no ranges, exception: true
    // readme end
    expect(open).toBe(true);
    expect(change).toEqual({ type: "closes", at: new Date("2027-01-04T17:00:00.000Z") });
    expect(christmas).toMatchObject({ ranges: [], exception: true });
  });

  it("the schedule format", () => {
    // readme
    const definition: ScheduleDefinition = {
      timeZone: "Europe/Stockholm",
      week: {
        mon: ["09:00-18:00"],
        fri: ["09:00-12:00", "13:00-18:00"],
        sat: ["18:00-02:00"],
      },
      exceptions: {
        "2027-12-24": ["09:00-13:00"],
        "2027-12-25": [],
        "2027-07-12/2027-07-25": [],
      },
    };

    const sundayNight = new Date("2027-01-10T01:00+01:00");
    const open = openingHours(definition).isOpen(sundayNight); // → true, from Saturday's range
    // readme end
    expect(open).toBe(true);
  });

  it("seasonal weeks", () => {
    // readme
    const winter = ["10:00-18:00"] as const;
    const spring = ["09:00-21:00"] as const;

    const bikeShop = openingHours({
      timeZone: "Europe/Stockholm",
      week: { mon: winter, tue: winter, wed: winter, thu: winter, fri: winter },
      exceptions: {
        "2027-04-01/2027-06-30": {
          mon: spring,
          tue: spring,
          wed: spring,
          thu: spring,
          fri: spring,
        },
        "2027-05-13/2027-05-16": [],
        "2027-05-17": ["12:00-16:00"],
      },
    });

    const april = bikeShop.on("2027-04-05"); // → 09:00-21:00, season: "2027-04-01/2027-06-30"
    const closure = bikeShop.on("2027-05-14"); // → no ranges, exception: true
    const shortDay = bikeShop.on("2027-05-17"); // → 12:00-16:00, exception: true
    // readme end
    expect(april.ranges).toEqual([{ start: "09:00", end: "21:00", endsNextDay: false }]);
    expect(april.season).toBe("2027-04-01/2027-06-30");
    expect(closure).toMatchObject({ ranges: [], exception: true });
    expect(shortDay.ranges).toEqual([{ start: "12:00", end: "16:00", endsNextDay: false }]);
    expect(shortDay.exception).toBe(true);
  });

  it("the core API", () => {
    // readme
    const hours = openingHours({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });
    const at = new Date("2027-01-04T10:00+01:00");

    const zone = hours.timeZone; // → "Europe/Stockholm"
    const open = hours.isOpen(at); // → true
    const change = hours.nextChange(at); // → { type: "closes", at: 2027-01-04T17:00:00.000Z }
    const opens = hours.nextOpen(at); // → 2027-01-11T08:00:00.000Z
    const closes = hours.nextClose(at); // → 2027-01-04T17:00:00.000Z
    const day = hours.on("2027-01-04"); // → ranges: [{ start: "09:00", end: "18:00", ... }]
    const rows = hours.week({ weekStart: "sun" }); // → Sunday, Monday, Tuesday to Saturday
    const issues = validate({ timeZone: "Europe/Stockholm" }); // → one issue, at "week"
    const error = new OpeningHoursError(issues); // what openingHours throws; it has .issues
    // readme end
    expect(zone).toBe("Europe/Stockholm");
    expect(open).toBe(true);
    expect(change).toEqual({ type: "closes", at: new Date("2027-01-04T17:00:00.000Z") });
    expect(opens).toEqual(new Date("2027-01-11T08:00:00.000Z"));
    expect(closes).toEqual(new Date("2027-01-04T17:00:00.000Z"));
    expect(day.ranges).toEqual([{ start: "09:00", end: "18:00", endsNextDay: false }]);
    expect(rows.map((row) => row.days)).toEqual([
      ["sun"],
      ["mon"],
      ["tue", "wed", "thu", "fri", "sat"],
    ]);
    expect(issues.map((issue) => issue.path)).toEqual(["week"]);
    expect(error.issues).toEqual(issues);
  });

  it("the format API", () => {
    // readme
    const range = { start: "18:00", end: "02:00", endsNextDay: true };
    const text = formatHours(range, { locale: "sv-SE" }); // → "18:00–02:00"
    const rows = [{ days: ["sun" as const], ranges: [] }];
    const table = formatWeek(rows, { locale: "en-GB", closed: "Closed", allDay: "Open 24 hours" });
    // → [{ days: "Sunday", hours: "Closed" }]
    // readme end
    expect(text).toBe("18:00–02:00");
    expect(table).toEqual([{ days: "Sunday", hours: "Closed" }]);
  });

  it("the schema-org API", () => {
    // readme
    const written = toSchemaOrg({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });
    const result = fromSchemaOrg(written.openingHoursSpecification, {
      timeZone: "Europe/Stockholm",
    });
    // → { ok: true, definition: { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } } }
    // readme end
    expect(result).toEqual({
      ok: true,
      definition: { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
    });
  });

  it("moments in and out", () => {
    // readme
    const hours = openingHours({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });

    const fromDate = hours.nextClose(new Date("2027-01-04T09:00Z")); // → a Date
    const fromNumber = hours.nextClose(Date.parse("2027-01-04T09:00Z")); // → 1799082000000
    // readme end
    expect(fromDate).toEqual(new Date("2027-01-04T17:00Z"));
    expect(fromNumber).toBe(1799082000000);
  });

  it("clock changes", () => {
    // readme
    const bakery = openingHours({ timeZone: "Europe/Stockholm", week: { sat: ["22:00-04:00"] } });

    const hoursOpen = (saturday: string): number => {
      const opens = bakery.nextOpen(Date.parse(`${saturday}T12:00Z`)) ?? 0;
      const closes = bakery.nextClose(opens) ?? 0;
      return (closes - opens) / 3_600_000;
    };

    const ordinary = hoursOpen("2027-03-20"); // → 6
    const forward = hoursOpen("2027-03-27"); // → 5
    const back = hoursOpen("2027-10-30"); // → 7
    // readme end
    expect([ordinary, forward, back]).toEqual([6, 5, 7]);
  });

  it("the week table", () => {
    // readme
    const bikeShop = openingHours({
      timeZone: "Europe/Stockholm",
      week: {
        mon: ["09:00-18:00"],
        tue: ["09:00-18:00"],
        wed: ["09:00-18:00"],
        thu: ["09:00-18:00"],
        fri: ["09:00-19:00"],
        sat: ["10:00-14:00"],
      },
    });

    const table = formatWeek(bikeShop.week(), {
      locale: "en-GB",
      closed: "Closed",
      allDay: "Open 24 hours",
    });
    // → Monday – Thursday: 09:00–18:00
    //   Friday: 09:00–19:00
    //   Saturday: 10:00–14:00
    //   Sunday: Closed
    // readme end
    expect(table.map((row) => `${plain(row.days)}: ${plain(row.hours)}`)).toEqual([
      "Monday – Thursday: 09:00–18:00",
      "Friday: 09:00–19:00",
      "Saturday: 10:00–14:00",
      "Sunday: Closed",
    ]);
  });

  it("writing structured data", () => {
    // readme
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Store",
      name: "A bike shop",
      ...toSchemaOrg({
        timeZone: "Europe/Stockholm",
        week: { mon: ["09:00-18:00"] },
        exceptions: { "2027-12-25": [] },
      }),
    };

    const [monday, christmas] = jsonLd.openingHoursSpecification;
    // monday → dayOfWeek: ["https://schema.org/Monday"], opens: "09:00", closes: "18:00"
    // christmas → opens: "00:00", closes: "00:00", validFrom and validThrough: "2027-12-25"
    // readme end
    expect(monday).toEqual({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["https://schema.org/Monday"],
      opens: "09:00",
      closes: "18:00",
    });
    expect(christmas).toEqual({
      "@type": "OpeningHoursSpecification",
      opens: "00:00",
      closes: "00:00",
      validFrom: "2027-12-25",
      validThrough: "2027-12-25",
    });
    expect(jsonLd.openingHoursSpecification).toHaveLength(2);
  });

  it("reading structured data", () => {
    // readme
    const result = fromSchemaOrg(
      [
        { dayOfWeek: "Monday", opens: "00:00", closes: "23:59" },
        { dayOfWeek: "Tuesday" },
        { dayOfWeek: "Wednesday", opens: "09:00" },
      ],
      { timeZone: "Europe/Stockholm" },
    );
    // → { ok: false, issues: [{ path: "[2].closes", message: "closes is not a valid time" }] }
    // readme end
    expect(result).toEqual({
      ok: false,
      issues: [{ path: "[2].closes", message: "closes is not a valid time" }],
    });
  });

  it("validating stored data", () => {
    // readme
    const data: unknown = JSON.parse(
      '{ "timeZone": "Europe/Stockholm", "week": { "fri": ["09:00-25:00"] } }',
    );

    const issues = validate(data);
    // → [{ path: "week.fri[0]", message: "end is not a valid time" }]

    const hours = issues.length === 0 ? openingHours(data as ScheduleDefinition) : null; // → null
    // readme end
    expect(issues).toEqual([{ path: "week.fri[0]", message: "end is not a valid time" }]);
    expect(hours).toBeNull();
  });
});
