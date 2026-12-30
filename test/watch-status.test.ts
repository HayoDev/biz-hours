import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpeningHoursError } from "../src/index";
import { openingHours } from "../src/schedule";
import { type OpenStatus, watchStatus } from "../src/status";
import type { ScheduleDefinition } from "../src/types";
import { bikeShopDef, STOCKHOLM } from "./fixtures";

const shop = openingHours(bikeShopDef);
/** A time in Stockholm; the 4th is a Monday. */
const january = (day: number, time: string): Date =>
  new Date(`2027-01-${String(day).padStart(2, "0")}T${time}+01:00`);
const monday = (time: string): Date => january(4, time);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_DELAY = 2_147_483_647;

/** The part of `document` that the watch uses, keeping count of its listeners. */
class Page extends EventTarget {
  visibilityState = "visible";
  readonly listeners = new Set<unknown>();

  override addEventListener(type: string, listener: () => void): void {
    this.listeners.add(listener);
    super.addEventListener(type, listener);
  }

  override removeEventListener(type: string, listener: () => void): void {
    this.listeners.delete(listener);
    super.removeEventListener(type, listener);
  }

  turn(visibilityState: "visible" | "hidden"): void {
    this.visibilityState = visibilityState;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

/** The part of `window` that the watch uses, keeping the types it listens for. */
class View extends EventTarget {
  readonly listeners = new Map<string, unknown>();

  override addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
    super.addEventListener(type, listener);
  }

  override removeEventListener(type: string, listener: () => void): void {
    if (this.listeners.get(type) === listener) this.listeners.delete(type);
    super.removeEventListener(type, listener);
  }
}

function usePage(): Page {
  const page = new Page();
  vi.stubGlobal("document", page);
  return page;
}

function useView(): View {
  const view = new View();
  vi.stubGlobal("window", view);
  return view;
}

/** A watch of the shop (or of `hours`), with what its callback got. */
function watch(hours: Parameters<typeof watchStatus>[0] = shop, options = {}) {
  const callback = vi.fn<(status: OpenStatus) => void>();
  const stop = watchStatus(hours, options, callback);
  const last = (): OpenStatus | undefined => callback.mock.lastCall?.[0];
  return { callback, stop, last };
}

const advanceTo = (moment: Date): void => {
  vi.advanceTimersByTime(moment.getTime() - Date.now());
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(monday("10:00"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("watchStatus", () => {
  it("calls back with the status before it returns", () => {
    const { callback, last } = watch();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(last()?.state).toBe("open");
  });

  it("calls back at the closing", () => {
    const { callback, last } = watch();
    advanceTo(monday("18:00"));
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.state).toBe("closed");
  });

  it("calls back when it gets close to the closing, and at it", () => {
    const { callback } = watch(shop, { closingSoon: { minutes: 30 } });
    advanceTo(monday("17:29:59.999"));
    expect(callback).toHaveBeenCalledTimes(1);
    advanceTo(monday("17:30"));
    expect(callback).toHaveBeenCalledTimes(2);
    advanceTo(monday("17:59:59.999"));
    expect(callback).toHaveBeenCalledTimes(2);
    advanceTo(monday("18:00"));
    expect(callback.mock.calls.map(([status]) => status.state)).toEqual([
      "open",
      "closing-soon",
      "closed",
    ]);
  });

  it("calls back at midnight, when the next opening is no longer tomorrow", () => {
    vi.setSystemTime(monday("19:00"));
    const { callback, last } = watch();
    advanceTo(january(5, "00:00"));
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.state).toBe("closed");
    advanceTo(january(5, "08:59:59.999"));
    expect(callback).toHaveBeenCalledTimes(2);
    advanceTo(january(5, "09:00"));
    expect(callback).toHaveBeenCalledTimes(3);
    expect(last()?.state).toBe("open");
  });

  it("keeps one timer", () => {
    const { callback, stop } = watch();
    expect(vi.getTimerCount()).toBe(1);
    callback.mockImplementation(() => expect(vi.getTimerCount()).toBe(1));
    advanceTo(january(11, "10:00"));
    expect(callback.mock.calls.length).toBeGreaterThan(10);
    expect(vi.getTimerCount()).toBe(1);
    stop();
  });

  it("splits a wait that is too long for one timer", () => {
    const timeout = vi.spyOn(globalThis, "setTimeout");
    // Opens 40 days after the Monday the test starts on.
    const { callback, last } = watch({
      timeZone: STOCKHOLM,
      week: {},
      exceptions: { "2027-02-13": ["09:00-18:00"] },
    });
    vi.advanceTimersByTime(25 * DAY);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    advanceTo(new Date("2027-02-06T23:59:59.999+01:00"));
    expect(callback).toHaveBeenCalledTimes(1);
    advanceTo(new Date("2027-02-07T00:00+01:00"));
    expect(callback).toHaveBeenCalledTimes(2);
    advanceTo(new Date("2027-02-13T09:00+01:00"));
    expect(last()?.state).toBe("open");
    const delays = timeout.mock.calls.map(([, delay]) => delay ?? 0);
    expect(Math.max(...delays)).toBe(MAX_DELAY);
  });

  it("calls back once for hours that never change, and only looks again now and then", () => {
    const timeout = vi.spyOn(globalThis, "setTimeout");
    const always = ["00:00-24:00"] as const;
    const week = {
      mon: always,
      tue: always,
      wed: always,
      thu: always,
      fri: always,
      sat: always,
      sun: always,
    };
    const { callback, last } = watch({ timeZone: STOCKHOLM, week });
    expect(last()?.nextUpdate).toBeNull();
    vi.advanceTimersByTime(100 * DAY);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    expect(timeout.mock.calls.map(([, delay]) => delay)).toEqual(Array(5).fill(MAX_DELAY));
  });

  it("notices a change that was too far ahead to be named", () => {
    // Opens more than 366 days after the start.
    const { callback, last } = watch({
      timeZone: STOCKHOLM,
      week: {},
      exceptions: { "2028-03-01": ["09:00-18:00"] },
    });
    expect(last()).toMatchObject({ state: "closed", change: null, nextUpdate: null });
    vi.advanceTimersByTime(100 * DAY);
    expect(callback.mock.calls.length).toBeGreaterThan(1);
    expect(last()?.change).toEqual({ type: "opens", at: new Date("2028-03-01T09:00+01:00") });
    advanceTo(new Date("2028-03-01T09:00+01:00"));
    expect(last()?.state).toBe("open");
  });

  it("waits again when the timer fires early", () => {
    const { callback, last } = watch();
    vi.setSystemTime(monday("09:59:59.999"));
    vi.advanceTimersByTime(8 * HOUR);
    expect(Date.now()).toBe(monday("17:59:59.999").getTime());
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.state).toBe("closed");
  });

  it("calls back once when the page is seen again after a sleep", () => {
    const page = usePage();
    const { callback, last } = watch();
    vi.setSystemTime(january(6, "12:00"));
    page.turn("visible");
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.state).toBe("open");
    expect(last()?.nextUpdate).toEqual(january(6, "18:00"));
    expect(vi.getTimerCount()).toBe(1);
    advanceTo(january(6, "18:00"));
    expect(callback).toHaveBeenCalledTimes(3);
  });

  it("does not call back when the page is seen and nothing has changed", () => {
    const page = usePage();
    const { callback } = watch();
    vi.advanceTimersByTime(5 * MINUTE);
    page.turn("visible");
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("does not look again when the page is hidden", () => {
    const page = usePage();
    const { callback } = watch();
    vi.setSystemTime(january(6, "12:00"));
    page.turn("hidden");
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it.each(["pageshow", "focus"])("looks again on %s of the window", (type) => {
    usePage();
    const view = useView();
    const { callback, last } = watch();
    view.dispatchEvent(new Event(type));
    expect(callback).toHaveBeenCalledTimes(1);
    // A visible page on a computer that slept, with its timer paused.
    vi.setSystemTime(january(6, "12:00"));
    view.dispatchEvent(new Event(type));
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.nextUpdate).toEqual(january(6, "18:00"));
    expect(vi.getTimerCount()).toBe(1);
  });

  it("works by the timer alone without a document", () => {
    vi.stubGlobal("document", undefined);
    const { callback, stop } = watch();
    advanceTo(monday("18:00"));
    expect(callback).toHaveBeenCalledTimes(2);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves nothing behind when stopped, also twice", () => {
    const page = usePage();
    const view = useView();
    const { callback, stop } = watch();
    expect(page.listeners.size).toBe(1);
    expect([...view.listeners.keys()]).toEqual(["pageshow", "focus"]);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(view.listeners.size).toBe(0);
    vi.advanceTimersByTime(7 * DAY);
    page.turn("visible");
    view.dispatchEvent(new Event("focus"));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(stop).not.toThrow();
  });

  it("can be stopped from inside the callback", () => {
    const page = usePage();
    const view = useView();
    let calls = 0;
    const stop: () => void = watchStatus(shop, {}, () => {
      calls += 1;
      if (calls === 2) stop();
    });
    vi.advanceTimersByTime(7 * DAY);
    expect(calls).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(view.listeners.size).toBe(0);
  });

  it("can be stopped by a callback that runs before there is a stop function", () => {
    let stop: (() => void) | undefined;
    watchStatus(shop, {}, () => stop?.())();
    stop = watchStatus(shop, {}, () => stop?.());
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves nothing behind when the first callback throws", () => {
    const page = usePage();
    const view = useView();
    const failure = new Error("no element to write to");
    expect(() =>
      watchStatus(shop, {}, () => {
        throw failure;
      }),
    ).toThrow(failure);
    expect(vi.getTimerCount()).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(view.listeners.size).toBe(0);
  });

  it("keeps watching when a later callback throws", () => {
    const failure = new Error("no element to write to");
    const { callback } = watch();
    callback.mockImplementationOnce(() => {
      throw failure;
    });
    expect(() => advanceTo(monday("18:00"))).toThrow(failure);
    expect(vi.getTimerCount()).toBe(1);
    advanceTo(january(5, "09:00"));
    expect(callback.mock.lastCall?.[0].state).toBe("open");
  });

  it("is about now, also when JavaScript passes an `at`", () => {
    const { callback, last } = watch(shop, { at: monday("10:00") });
    advanceTo(monday("18:00"));
    expect(callback).toHaveBeenCalledTimes(2);
    expect(last()?.state).toBe("closed");
  });

  it("refuses a soon length that is no duration", () => {
    const page = usePage();
    const view = useView();
    expect(() => watch(shop, { closingSoon: { minutes: -5 } })).toThrow(TypeError);
    expect(vi.getTimerCount()).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(view.listeners.size).toBe(0);
  });

  it("takes plain JSON as it takes the object", () => {
    const json = watch(bikeShopDef);
    const object = watch(shop);
    advanceTo(january(5, "10:00"));
    expect(json.callback.mock.calls).toEqual(object.callback.mock.calls);
    expect(json.callback.mock.calls.length).toBeGreaterThan(2);
  });

  it("refuses a schedule that is not valid, leaving nothing behind", () => {
    const page = usePage();
    const view = useView();
    const broken = { week: {} } as unknown as ScheduleDefinition;
    expect(() => watch(broken)).toThrow(OpeningHoursError);
    expect(vi.getTimerCount()).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(view.listeners.size).toBe(0);
  });
});
