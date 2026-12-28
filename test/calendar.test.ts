import { describe, expect, it } from "vitest";
import {
  dayNumber,
  formatDate,
  fromDayNumber,
  parseDate,
  WEEKDAYS,
  weekdayIndex,
} from "../src/calendar";

describe("day numbers", () => {
  it("counts whole days since 1970-01-01", () => {
    expect(dayNumber(1970, 1, 1)).toBe(0);
    expect(dayNumber(2027, 1, 4)).toBe(20822);
  });

  it("converts a day number back to a date", () => {
    expect(fromDayNumber(20822)).toEqual({ year: 2027, month: 1, day: 4 });
  });
});

describe("weekdays", () => {
  it("lists the week from Monday", () => {
    expect(WEEKDAYS).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  });

  it("numbers Monday as 0, also before 1970", () => {
    expect(weekdayIndex(20822)).toBe(0); // Monday
    expect(weekdayIndex(0)).toBe(3); // 1970-01-01 was a Thursday
    expect(weekdayIndex(-1)).toBe(2);
    expect(weekdayIndex(-4)).toBe(6);
  });
});

describe("dates as text", () => {
  it("parses a real YYYY-MM-DD date", () => {
    expect(parseDate("2027-01-04")).toBe(20822);
    expect(parseDate("2028-02-29")).not.toBeNull();
  });

  it("rejects dates that do not exist and other forms", () => {
    expect(parseDate("2027-02-29")).toBeNull();
    expect(parseDate("2027-13-01")).toBeNull();
    expect(parseDate("2027-01-00")).toBeNull();
    expect(parseDate("2027-2-3")).toBeNull();
    expect(parseDate("2027-01-04T00:00")).toBeNull();
    expect(parseDate("2027-01-04\n")).toBeNull();
  });

  it("formats a day number as YYYY-MM-DD", () => {
    expect(formatDate(20822)).toBe("2027-01-04");
  });

  it("keeps years below 100, which Date.UTC would move to the 1900s", () => {
    expect(formatDate(parseDate("0099-01-01") as number)).toBe("0099-01-01");
  });
});
