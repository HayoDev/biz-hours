import { describe, expect, it } from "vitest";
import { dayNumber } from "../src/calendar";
import { isValidTimeZone, toEpoch, toLocal } from "../src/timezone";
import { ms, STOCKHOLM } from "./fixtures";

// The expected values were computed with native Temporal.
const day = dayNumber;

describe("toLocal", () => {
  it("reads the wall-clock fields of a moment in a zone", () => {
    expect(toLocal(ms("2027-01-04T08:00Z"), STOCKHOLM)).toEqual({
      year: 2027,
      month: 1,
      day: 4,
      hour: 9,
      minute: 0,
      second: 0,
    });
    expect(toLocal(ms("2027-01-04T03:15Z"), "Asia/Kathmandu")).toMatchObject({
      day: 4,
      hour: 9,
      minute: 0,
    });
  });

  it("jumps when the clocks do", () => {
    expect(toLocal(ms("2027-03-28T00:59:59Z"), STOCKHOLM)).toMatchObject({
      day: 28,
      hour: 1,
      minute: 59,
      second: 59,
    });
    expect(toLocal(ms("2027-03-28T01:00:00Z"), STOCKHOLM)).toMatchObject({
      day: 28,
      hour: 3,
      minute: 0,
    });
  });
});

describe("toEpoch", () => {
  it("finds the moment of a wall time", () => {
    expect(toEpoch(day(2027, 1, 4), 540, STOCKHOLM)).toBe(ms("2027-01-04T08:00Z"));
    expect(toEpoch(day(2027, 1, 4), 0, "UTC")).toBe(ms("2027-01-04T00:00Z"));
  });

  it("moves a time in a gap forward by the gap", () => {
    expect(toEpoch(day(2027, 3, 28), 120, STOCKHOLM)).toBe(ms("2027-03-28T01:00Z"));
    expect(toEpoch(day(2027, 3, 28), 150, STOCKHOLM)).toBe(ms("2027-03-28T01:30Z"));
    expect(toEpoch(day(2027, 3, 14), 150, "America/New_York")).toBe(ms("2027-03-14T07:30Z"));
    // Midnight does not exist.
    expect(toEpoch(day(2018, 11, 4), 0, "America/Sao_Paulo")).toBe(ms("2018-11-04T03:00Z"));
    // A 30-minute gap.
    expect(toEpoch(day(2027, 10, 3), 135, "Australia/Lord_Howe")).toBe(ms("2027-10-02T15:45Z"));
    // The whole day was skipped.
    expect(toEpoch(day(2011, 12, 30), 540, "Pacific/Apia")).toBe(ms("2011-12-30T19:00Z"));
  });

  it("takes the first occurrence of a repeated time", () => {
    expect(toEpoch(day(2027, 10, 31), 150, STOCKHOLM)).toBe(ms("2027-10-31T00:30Z"));
    expect(toEpoch(day(2027, 11, 7), 90, "America/New_York")).toBe(ms("2027-11-07T05:30Z"));
    expect(toEpoch(day(2027, 4, 4), 105, "Australia/Lord_Howe")).toBe(ms("2027-04-03T14:45Z"));
  });
});

describe("isValidTimeZone", () => {
  it("accepts zone names in any letter case", () => {
    for (const zone of [STOCKHOLM, "europe/stockholm", "UTC"]) {
      expect(isValidTimeZone(zone)).toBe(true);
    }
  });

  it("refuses unknown names, offsets and anything but a string", () => {
    for (const zone of ["Mars/Olympus", "", "+01:00", "-05:00", 5, null]) {
      expect(isValidTimeZone(zone)).toBe(false);
    }
  });
});
