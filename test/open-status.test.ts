import { afterEach, describe, expect, it, vi } from "vitest";
import { OpeningHoursError } from "../src/index";
import { openStatus, toOpeningHours } from "../src/open-status";
import { openingHours } from "../src/schedule";
import { bikeShopDef, STOCKHOLM } from "./fixtures";

const shop = openingHours(bikeShopDef);
const at = (iso: string): Date => new Date(iso);
const monday = (time: string): Date => at(`2027-01-04T${time}+01:00`);

/** Open from Monday 00:00 to Tuesday 18:00 in one period. */
const longOpening = {
  timeZone: STOCKHOLM,
  week: { mon: ["00:00-24:00"], tue: ["00:00-18:00"] },
} as const;

afterEach(() => {
  vi.useRealTimers();
});

describe("openStatus", () => {
  it("says open, with the closing as the change and the next update", () => {
    const status = openStatus(shop, { at: monday("10:00") });
    expect(status).toEqual({
      state: "open",
      isOpen: true,
      change: { type: "closes", at: at("2027-01-04T17:00Z") },
      nextUpdate: at("2027-01-04T17:00Z"),
      at: monday("10:00"),
      timeZone: STOCKHOLM,
    });
  });

  it("says closing soon from exactly that long before the closing", () => {
    const status = openStatus(shop, { at: monday("17:30"), closingSoon: { minutes: 30 } });
    expect(status.state).toBe("closing-soon");
    expect(status.isOpen).toBe(true);
  });

  it("says open one millisecond before that, and updates when it starts", () => {
    const status = openStatus(shop, {
      at: monday("17:29:59.999"),
      closingSoon: { minutes: 30 },
    });
    expect(status.state).toBe("open");
    expect(status.nextUpdate).toEqual(at("2027-01-04T16:30Z"));
  });

  it("never says soon without the option, or with a length of nothing", () => {
    expect(openStatus(shop, { at: monday("17:45") }).state).toBe("open");
    expect(openStatus(shop, { at: monday("17:45"), closingSoon: {} }).state).toBe("open");
    expect(openStatus(shop, { at: monday("08:59"), openingSoon: { minutes: 0 } }).state).toBe(
      "closed",
    );
  });

  it("adds the hours and minutes of a soon length", () => {
    const status = openStatus(shop, {
      at: monday("16:30"),
      closingSoon: { hours: 1, minutes: 30 },
    });
    expect(status.state).toBe("closing-soon");
  });

  it("says closed before the opening, and updates when opening soon starts", () => {
    const status = openStatus(shop, { at: monday("07:00"), openingSoon: { hours: 1 } });
    expect(status.state).toBe("closed");
    expect(status.nextUpdate).toEqual(at("2027-01-04T07:00Z"));
  });

  it("says opening soon", () => {
    const status = openStatus(shop, { at: monday("08:40"), openingSoon: { minutes: 30 } });
    expect(status.state).toBe("opening-soon");
    expect(status.isOpen).toBe(false);
  });

  it("updates at midnight in the place's zone while closed overnight", () => {
    const status = openStatus(shop, { at: monday("19:00") });
    expect(status.state).toBe("closed");
    expect(status.change?.type).toBe("opens");
    expect(status.nextUpdate).toEqual(at("2027-01-04T23:00Z"));
  });

  it("updates six days before a change, when its date turns into a weekday", () => {
    const mondays = { timeZone: STOCKHOLM, week: { mon: ["09:00-18:00"] } } as const;
    const status = openStatus(mondays, { at: monday("19:00") });
    expect(status.change?.at).toEqual(at("2027-01-11T09:00+01:00"));
    expect(status.nextUpdate).toEqual(at("2027-01-05T00:00+01:00"));
  });

  it("has nothing to update for a place that never closes", () => {
    const day = ["00:00-24:00"] as const;
    const status = openStatus(
      {
        timeZone: STOCKHOLM,
        week: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day },
      },
      { at: monday("10:00") },
    );
    expect(status).toMatchObject({ state: "open", change: null, nextUpdate: null });
  });

  it("has nothing to update for a place that never opens", () => {
    const status = openStatus({ timeZone: STOCKHOLM, week: {} }, { at: monday("10:00") });
    expect(status).toMatchObject({ state: "closed", change: null, nextUpdate: null });
  });

  it("updates a day before a closing that is further away", () => {
    const status = openStatus(longOpening, { at: monday("10:00") });
    expect(status.change?.at).toEqual(at("2027-01-05T18:00+01:00"));
    expect(status.nextUpdate).toEqual(monday("18:00"));
  });

  it("takes a schedule as plain JSON, however often", () => {
    const options = { at: monday("10:00") };
    expect(openStatus(bikeShopDef, options)).toEqual(openStatus(shop, options));
    expect(openStatus(bikeShopDef, options)).toEqual(openStatus(bikeShopDef, options));
  });

  it("refuses a broken schedule", () => {
    const broken = { timeZone: STOCKHOLM, week: { mon: ["9-5"] } } as never;
    expect(() => openStatus(broken)).toThrow(OpeningHoursError);
  });

  it("holds Dates whatever kind the moment is", () => {
    const status = openStatus(shop, { at: monday("10:00").getTime() });
    expect(status.at).toEqual(monday("10:00"));
    expect(status.change?.at).toEqual(at("2027-01-04T17:00Z"));
  });

  it("is for now without a moment", () => {
    vi.useFakeTimers();
    vi.setSystemTime(monday("10:00"));
    expect(openStatus(shop).at).toEqual(monday("10:00"));
  });

  it.each([
    { minutes: -5 },
    { minutes: Number.NaN },
    { hours: Number.POSITIVE_INFINITY },
    30 as never,
    null as never,
  ])("refuses %o as a soon length", (soon) => {
    for (const option of ["closingSoon", "openingSoon"] as const) {
      const call = (): unknown => openStatus(shop, { at: monday("10:00"), [option]: soon });
      expect(call).toThrow(TypeError);
      expect(call).toThrow(option);
    }
  });

  it.each([
    [{ minutes: "30" }, "got minutes: a string"],
    [{ hours: -1 }, "got hours: -1"],
    [{ minutes: Number.NaN }, "got minutes: NaN"],
  ])("says what the parts of a soon length must be, for %o", (soon, got) => {
    const call = (): unknown =>
      openStatus(shop, { at: monday("10:00"), closingSoon: soon as never });
    expect(call).toThrow("each part must be a finite number of 0 or more");
    expect(call).toThrow(got);
  });

  it("updates at the place's midnights across a clock change", () => {
    const status = openStatus(shop, { at: at("2027-03-27T19:00+01:00") });
    expect(status.nextUpdate).toEqual(at("2027-03-27T23:00Z"));
    const after = openStatus(shop, { at: status.nextUpdate as Date });
    expect(after.nextUpdate).toEqual(at("2027-03-28T22:00Z"));
  });

  it("never names the moment itself as the next update for a soon length with a fraction", () => {
    const closingSoon = { minutes: 30.000001 };
    const before = openStatus(shop, { at: monday("17:00"), closingSoon });
    const then = openStatus(shop, { at: before.nextUpdate as Date, closingSoon });
    expect(then.state).toBe("closing-soon");
    expect(then.nextUpdate).toEqual(before.change?.at);
  });
});

describe("toOpeningHours", () => {
  it("uses an object as it is, and reads a definition once", () => {
    expect(toOpeningHours(shop)).toBe(shop);
    expect(toOpeningHours(bikeShopDef)).toBe(toOpeningHours(bikeShopDef));
  });
});
