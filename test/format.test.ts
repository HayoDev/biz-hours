import { afterEach, describe, expect, it, vi } from "vitest";
import { formatHours, formatWeek } from "../src/format";
import { openingHours } from "../src/schedule";
import { SHOP } from "./fixtures";

/** Intl separates with non-breaking and thin spaces, which differ between locale data versions. */
const n = (text: string): string => text.replace(/\s+/g, " ");
const r = (start: string, end: string, endsNextDay = false) => ({ start, end, endsNextDay });
const EN = { locale: "en-US", closed: "Closed", allDay: "Open 24 hours" };
const SV = { locale: "sv-SE", closed: "Stängt", allDay: "Dygnet runt" };

/** Makes `formatRange` refuse an end before the start, as some engines do. */
const refuseReversedRanges = () => {
  const native = Intl.DateTimeFormat.prototype.formatRange;
  return vi.spyOn(Intl.DateTimeFormat.prototype, "formatRange").mockImplementation(function (
    this: Intl.DateTimeFormat,
    start,
    end,
  ) {
    if (Number(end) < Number(start)) throw new RangeError("end is before start");
    return native.call(this, start, end);
  });
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formatHours", () => {
  it.each([
    ["en-US", r("09:00", "18:00"), "9:00 AM – 6:00 PM"],
    ["en-US", r("09:00", "11:30"), "9:00 – 11:30 AM"],
    ["sv-SE", r("09:00", "18:00"), "09:00–18:00"],
    ["en-US", r("18:00", "02:00", true), "6:00 PM – 2:00 AM"],
    ["sv-SE", r("18:00", "02:00", true), "18:00–02:00"],
    ["en-US", r("18:00", "24:00"), "6:00 PM – 12:00 AM"],
  ])("writes a range the %s way: %o", (locale, range, expected) => {
    expect(n(formatHours(range, { locale }))).toBe(expected);
  });

  it("takes a list of locales and uses the first one the runtime knows", () => {
    const text = formatHours(r("09:00", "18:00"), { locale: ["zz", "sv-SE"] });
    expect(n(text)).toBe("09:00–18:00");
  });

  it("uses the runtime's locale when none is given", () => {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale;
    expect(formatHours(r("09:00", "18:00"))).toBe(formatHours(r("09:00", "18:00"), { locale }));
  });

  it.each([
    ["en-US", "09:00", "9:00 AM – 9:00 AM"],
    ["sv-SE", "09:00", "09:00–09:00"],
    ["ja-JP", "09:00", "9時00分～9時00分"],
    ["bg-BG", "09:00", "9:00 ч. – 9:00 ч."],
    ["de-DE", "09:00", "09:00–09:00 Uhr"],
    ["en-US", "18:00", "6:00 PM – 6:00 PM"],
    ["ja-JP", "18:00", "18時00分～18時00分"],
    ["en-US", "12:00", "12:00 PM – 12:00 PM"],
    ["en-US", "00:00", "12:00 AM – 12:00 AM"],
  ])("writes both times of a 24-hour range in %s from %s", (locale, time, expected) => {
    expect(n(formatHours(r(time, time, true), { locale }))).toBe(expected);
  });

  it.each(["en-US", "sv-SE", "ja-JP", "bg-BG", "de-DE", "ko-KR"])(
    "writes a range into the next day as %s does when the engine refuses it",
    (locale) => {
      const range = r("18:00", "02:00", true);
      const native = formatHours(range, { locale });
      const spy = refuseReversedRanges();
      expect(formatHours(range, { locale })).toBe(native);
      expect(spy).toHaveBeenCalled();
    },
  );

  it.each([
    ["en-US", "6:00 PM – 12:00 AM"],
    ["sv-SE", "18:00–00:00"],
  ])("writes a refused range that ends at 24:00 in %s", (locale, expected) => {
    refuseReversedRanges();
    expect(n(formatHours(r("18:00", "24:00"), { locale }))).toBe(expected);
  });

  it("does not hide other errors of the engine", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "formatRange").mockImplementation(() => {
      throw new TypeError("broken engine");
    });
    expect(() => formatHours(r("09:00", "18:00"), { locale: "en-US" })).toThrow("broken engine");
  });
});

describe("formatWeek", () => {
  const rows = openingHours(SHOP).week();

  it("labels the days and the hours of every row", () => {
    expect(formatWeek(rows, EN).map((x) => [n(x.days), n(x.hours)])).toEqual([
      ["Monday", "9:00 AM – 6:00 PM"],
      ["Tuesday – Thursday", "Closed"],
      ["Friday", "9:00 AM – 12:00 PM, 1:00 – 6:00 PM"],
      ["Saturday", "6:00 PM – 2:00 AM"],
      ["Sunday", "Closed"],
    ]);
  });

  it("names the days in the locale", () => {
    expect(n(formatWeek(rows, SV)[1]?.days ?? "")).toBe("tisdag–torsdag");
  });

  it("takes the length of the day names", () => {
    expect(n(formatWeek(rows, { ...EN, weekday: "short" })[1]?.days ?? "")).toBe("Tue – Thu");
    expect(n(formatWeek(rows, { ...EN, weekday: "narrow" })[1]?.days ?? "")).toBe("T – T");
  });

  it("labels a row that runs from Sunday into the week", () => {
    const row = { days: ["sun" as const, "mon" as const, "tue" as const], ranges: [] };
    refuseReversedRanges();
    expect(n(formatWeek([row], EN)[0]?.days ?? "")).toBe("Sunday – Tuesday");
  });

  it("uses the all-day label for midnight to midnight only", () => {
    const allDay = formatWeek([{ days: ["mon"], ranges: [r("00:00", "24:00")] }], EN);
    expect(allDay[0]?.hours).toBe("Open 24 hours");
    const fromNine = formatWeek([{ days: ["mon"], ranges: [r("09:00", "09:00", true)] }], EN);
    expect(n(fromNine[0]?.hours ?? "")).toBe("9:00 AM – 9:00 AM");
  });
});
