import { describe, expect, it } from "vitest";
import { openStatus, type StatusOptions } from "../src/open-status";
import { openingHours } from "../src/schedule";
import { type StatusWords, statusText } from "../src/status";
import type { ScheduleDefinition } from "../src/types";
import { bikeShopDef, STOCKHOLM } from "./fixtures";

/** Intl separates with non-breaking and thin spaces, which differ between locale data versions. */
// One for one, so that a doubled space still shows.
const n = (text: string): string => text.replace(/\s/g, " ");

const shop = openingHours(bikeShopDef);
/** A moment on the Stockholm clock, in winter. */
const at = (day: string, time: string): Date => new Date(`2027-01-${day}T${time}+01:00`);
const monday = (time: string): Date => at("04", time);

const place = (week: ScheduleDefinition["week"]): ScheduleDefinition => ({
  timeZone: STOCKHOLM,
  week,
});
const mondays = place({ mon: ["09:00-18:00"] });
const bar = place({ fri: ["18:00-02:00"] });
/** Open from Monday 00:00 to Tuesday 18:00 in one period. */
const long = place({ mon: ["00:00-24:00"], tue: ["00:00-18:00"] });
const DAY = ["00:00-24:00"] as const;
const always = place({ mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: DAY, sat: DAY, sun: DAY });

const SWEDISH: StatusWords = {
  open: "Öppet · stänger {day} {time}",
  closingSoon: "Stänger snart · {time}",
  closed: "Stängt · öppnar {day} {time}",
  openingSoon: "Öppnar snart · {time}",
  alwaysOpen: "Öppet dygnet runt",
  closedUntilFurtherNotice: "Stängt",
};

const label = (def: ScheduleDefinition, options: StatusOptions): string =>
  n(statusText(openStatus(def, options)));

describe("statusText", () => {
  it.each<[string, ScheduleDefinition, StatusOptions, string]>([
    ["open", bikeShopDef, { at: monday("10:00") }, "Open · closes at 6:00 PM"],
    [
      "closing soon",
      bikeShopDef,
      { at: monday("17:45"), closingSoon: { minutes: 30 } },
      "Closing soon · 6:00 PM",
    ],
    ["opens later today", bikeShopDef, { at: monday("07:00") }, "Closed · opens at 9:00 AM"],
    [
      "opening soon",
      bikeShopDef,
      { at: monday("08:40"), openingSoon: { minutes: 30 } },
      "Opening soon · 9:00 AM",
    ],
    ["opens tomorrow", bikeShopDef, { at: monday("19:00") }, "Closed · opens tomorrow at 9:00 AM"],
    [
      "opens in two days",
      bikeShopDef,
      { at: at("09", "15:00") },
      "Closed · opens Monday at 9:00 AM",
    ],
    ["opens in six days", mondays, { at: at("05", "10:00") }, "Closed · opens Monday at 9:00 AM"],
    [
      "opens in seven days",
      mondays,
      { at: monday("19:00") },
      "Closed · opens January 11 at 9:00 AM",
    ],
    ["closes after midnight", bar, { at: at("08", "23:00") }, "Open · closes at 2:00 AM"],
    ["closes tomorrow", long, { at: monday("10:00") }, "Open · closes tomorrow at 6:00 PM"],
    ["closes in 24 hours", long, { at: monday("18:00") }, "Open · closes at 6:00 PM"],
    ["never closes", always, { at: monday("10:00") }, "Open 24 hours"],
    ["never opens", place({}), { at: monday("10:00") }, "Closed"],
  ])("writes %s in English", (_name, def, options, expected) => {
    expect(label(def, options)).toBe(expected);
  });

  it("writes the times of the place, in the words and the locale given", () => {
    const options = { locale: "sv-SE", words: SWEDISH };
    const write = (time: string): string =>
      n(statusText(openStatus(shop, { at: monday(time) }), options));
    expect(write("10:00")).toBe("Öppet · stänger 18:00");
    expect(write("19:00")).toBe("Stängt · öppnar i morgon 09:00");
  });

  it("takes a list of locales and follows the first one", () => {
    const status = openStatus(shop, { at: monday("19:00") });
    const locale = ["sv-SE", "en"];
    expect(n(statusText(status, { locale, words: SWEDISH }))).toBe(
      "Stängt · öppnar i morgon 09:00",
    );
    expect(() => statusText(status, { locale } as never)).toThrow(TypeError);
  });

  it("uses English for any English locale, and for an empty list", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    expect(n(statusText(status, { locale: "en-GB" }))).toBe("Open · closes at 18:00");
    expect(n(statusText(status, { locale: [] as never }))).toBe("Open · closes at 6:00 PM");
  });

  it("gives a function the time and day, and returns what it returns", () => {
    const seen: unknown[] = [];
    const open = (parts: { time: string; day: string }): string => {
      seen.push({ time: n(parts.time), day: parts.day });
      return "  Come  in  ";
    };
    const status = openStatus(shop, { at: monday("10:00") });
    expect(statusText(status, { words: { open } })).toBe("  Come  in  ");
    expect(seen).toEqual([{ time: "6:00 PM", day: "" }]);
  });

  it("keeps the other English words when some are replaced", () => {
    const words = { open: "Open until {time}", closed: undefined };
    const write = (time: string): string =>
      n(statusText(openStatus(shop, { at: monday(time) }), { words }));
    expect(write("10:00")).toBe("Open until 6:00 PM");
    expect(write("07:00")).toBe("Closed · opens at 9:00 AM");
  });

  it("fills a placeholder every time it appears, and trims the space left over", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    const words = { open: " {day}  {time}, {time} {day} " };
    expect(n(statusText(status, { words }))).toBe("6:00 PM, 6:00 PM");
  });

  it("refuses another language without words", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    const call = (): string => statusText(status, { locale: "sv-SE" } as never);
    expect(call).toThrow(TypeError);
    expect(call).toThrow("words");
  });

  it("names the words another language lacks", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    const { closed, alwaysOpen, ...words } = SWEDISH;
    const call = (): string => statusText(status, { locale: "sv-SE", words } as never);
    expect(call).toThrow(TypeError);
    expect(call).toThrow(/missing: closed, alwaysOpen$/);
  });

  it("asks for words in the types", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    // @ts-expect-error a locale that is not English needs words
    expect(() => statusText(status, { locale: "sv-SE" })).toThrow(TypeError);
    // @ts-expect-error and needs all of them
    expect(() => statusText(status, { locale: "sv-SE", words: { open: "Öppet" } })).toThrow(
      TypeError,
    );
  });
});
