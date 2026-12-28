import { afterEach, describe, expect, it, vi } from "vitest";
import { HORIZON_MS } from "../src/intervals";
import { OpeningHoursError } from "../src/parse";
import { openingHours } from "../src/schedule";
import type { ScheduleDefinition } from "../src/types";
import { ms, SEASONAL, SHOP, STOCKHOLM } from "./fixtures";

const hours = openingHours(SHOP);
const at = (iso: string): Date => new Date(iso);

describe("openingHours", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a frozen schedule in the definition's zone", () => {
    expect(hours.timeZone).toBe(STOCKHOLM);
    expect(Object.isFrozen(hours)).toBe(true);
  });

  it("is open at the opening moment and closed at the closing moment", () => {
    expect(hours.isOpen(at("2027-01-04T08:59:59.999+01:00"))).toBe(false);
    expect(hours.isOpen(at("2027-01-04T09:00+01:00"))).toBe(true);
    expect(hours.isOpen(at("2027-01-04T17:59:59.999+01:00"))).toBe(true);
    expect(hours.isOpen(at("2027-01-04T18:00+01:00"))).toBe(false);
  });

  it("follows a range past midnight", () => {
    expect(hours.isOpen(at("2027-01-10T01:59+01:00"))).toBe(true);
    expect(hours.isOpen(at("2027-01-10T02:00+01:00"))).toBe(false);
  });

  it("applies exceptions", () => {
    expect(hours.isOpen(at("2027-12-24T12:59+01:00"))).toBe(true);
    expect(hours.isOpen(at("2027-12-24T14:00+01:00"))).toBe(false);
    expect(hours.isOpen(at("2027-12-25T19:00+01:00"))).toBe(false);
    expect(hours.nextOpen(at("2027-07-12T00:00+02:00"))).toEqual(at("2027-07-26T09:00+02:00"));
  });

  it("gives the next change, while open and while closed", () => {
    expect(hours.nextChange(at("2027-01-04T10:00+01:00"))).toEqual({
      type: "closes",
      at: at("2027-01-04T18:00+01:00"),
    });
    expect(hours.nextChange(at("2027-01-05T10:00+01:00"))).toEqual({
      type: "opens",
      at: at("2027-01-08T09:00+01:00"),
    });
  });

  it("looks strictly after the moment for the next opening and closing", () => {
    // skips the current period
    expect(hours.nextOpen(at("2027-01-04T10:00+01:00"))).toEqual(at("2027-01-08T09:00+01:00"));
    expect(hours.nextOpen(at("2027-01-04T09:00+01:00"))).toEqual(at("2027-01-08T09:00+01:00"));
    // close of the next period
    expect(hours.nextClose(at("2027-01-05T10:00+01:00"))).toEqual(at("2027-01-08T12:00+01:00"));
    expect(hours.nextClose(at("2027-01-04T18:00+01:00"))).toEqual(at("2027-01-08T12:00+01:00"));
  });

  it("closes at the right moment across clock changes", () => {
    expect(hours.nextClose(at("2027-03-27T20:00+01:00"))).toEqual(at("2027-03-28T01:00Z"));
    expect(hours.nextClose(at("2027-10-30T20:00+02:00"))).toEqual(at("2027-10-31T00:00Z"));
  });

  it("answers in the kind it was asked in", () => {
    const from = ms("2027-01-04T10:00+01:00");
    expect(hours.nextOpen(from)).toBe(ms("2027-01-08T09:00+01:00"));
    expect(hours.nextClose(from)).toBe(ms("2027-01-04T18:00+01:00"));
    expect(hours.nextChange(from)).toEqual({
      type: "closes",
      at: ms("2027-01-04T18:00+01:00"),
    });
  });

  it("means now when nothing is passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2027-01-04T10:00+01:00"));
    expect(hours.isOpen()).toBe(true);
    expect(hours.nextClose()).toEqual(at("2027-01-04T18:00+01:00"));
    expect(hours.nextOpen()).toEqual(at("2027-01-08T09:00+01:00"));
    expect(hours.nextChange()).toEqual({ type: "closes", at: at("2027-01-04T18:00+01:00") });
  });

  it("follows a season and the closure nested inside it", () => {
    const seasonal = openingHours(SEASONAL);
    expect(seasonal.isOpen(at("2027-04-04T12:00+02:00"))).toBe(true);
    expect(seasonal.isOpen(at("2027-07-04T12:00+02:00"))).toBe(false);
    expect(seasonal.nextOpen(at("2027-05-12T21:00+02:00"))).toEqual(at("2027-05-17T12:00+02:00"));
  });

  it("reports no change for a place open around the clock", () => {
    const allDay = ["00:00-24:00"] as const;
    const always = openingHours({
      timeZone: STOCKHOLM,
      week: {
        mon: allDay,
        tue: allDay,
        wed: allDay,
        thu: allDay,
        fri: allDay,
        sat: allDay,
        sun: allDay,
      },
    });
    const from = at("2027-01-04T10:00+01:00");
    expect(always.isOpen(from)).toBe(true);
    expect(always.nextChange(from)).toBeNull();
    expect(always.nextOpen(from)).toBeNull();
    expect(always.nextClose(from)).toBeNull();
  });

  it("reports no change when nothing is scheduled", () => {
    const never = openingHours({ timeZone: STOCKHOLM, week: {} });
    const from = at("2027-01-04T10:00+01:00");
    expect(never.isOpen(from)).toBe(false);
    expect(never.nextChange(from)).toBeNull();
    expect(never.nextOpen(from)).toBeNull();
    expect(never.nextClose(from)).toBeNull();
  });

  it("does not close at midnight between periods that touch", () => {
    const late = openingHours({
      timeZone: STOCKHOLM,
      week: { mon: ["00:00-24:00"], tue: ["00:00-12:00"] },
    });
    expect(late.nextClose(at("2027-01-04T10:00+01:00"))).toEqual(at("2027-01-05T12:00+01:00"));
  });

  it("gives no answer beyond the horizon", () => {
    const once = openingHours({
      timeZone: STOCKHOLM,
      week: {},
      exceptions: { "2028-01-10": ["09:00-10:00"] },
    });
    const opening = ms("2028-01-10T09:00+01:00");
    expect(once.nextOpen(at("2027-01-04T09:00+01:00"))).toBeNull();
    expect(once.nextOpen(at("2027-03-01T09:00+01:00"))).toEqual(new Date(opening));
    expect(once.nextOpen(opening - HORIZON_MS)).toBe(opening);
    expect(once.nextOpen(opening - HORIZON_MS - 1)).toBeNull();
    expect(once.nextChange(opening - HORIZON_MS - 1)).toBeNull();
    expect(once.nextClose(opening - HORIZON_MS)).toBeNull();
  });

  it("throws for a bad definition, saying where", () => {
    const bad = { timeZone: STOCKHOLM, week: { fri: ["9-5"] } } as unknown as ScheduleDefinition;
    expect(() => openingHours(bad)).toThrow(OpeningHoursError);
    expect(() => openingHours(bad)).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ path: "week.fri[0]" })] }),
    );
  });

  it("does not change when the definition is changed afterwards", () => {
    const copy: ScheduleDefinition = JSON.parse(JSON.stringify(SHOP));
    const own = openingHours(copy);
    (copy.week as { mon: string[] }).mon = [];
    copy.timeZone = "UTC";
    expect(own.isOpen(at("2027-01-04T10:00+01:00"))).toBe(true);
    expect(own.timeZone).toBe(STOCKHOLM);
  });

  it("refuses a moment given as a string", () => {
    expect(() => hours.isOpen("2027-01-04" as unknown as Date)).toThrow(TypeError);
  });

  // Cost is counted in Intl calls, the expensive part, so that the guard does not depend on speed.
  it("stays cheap for a place open around the clock", () => {
    const allDay = ["00:00-24:00"] as const;
    const week = {
      mon: allDay,
      tue: allDay,
      wed: allDay,
      thu: allDay,
      fri: allDay,
      sat: allDay,
      sun: allDay,
    };
    const always = openingHours({ timeZone: STOCKHOLM, week });
    const from = ms("2027-01-04T10:00+01:00");
    const calls = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
    const count = (query: () => unknown): number => {
      calls.mockClear();
      query();
      return calls.mock.calls.length;
    };
    expect(count(() => always.isOpen(from))).toBeGreaterThan(0);
    expect(count(() => always.isOpen(from))).toBeLessThan(60);
    expect(count(() => always.nextOpen(from))).toBeLessThan(2000);
    expect(count(() => always.nextClose(from))).toBeLessThan(2000);
    expect(count(() => always.nextChange(from))).toBeLessThan(2000);
    calls.mockRestore();
  });
});
