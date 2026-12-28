import { afterEach, describe, expect, it, vi } from "vitest";
import { readMoment, temporalKind } from "../src/moment";
import { STOCKHOLM } from "./fixtures";

const T0 = Date.parse("2027-01-04T08:00Z");

/** A hand-made `Temporal.Instant`: `round` leads to `add`, and `add` to the result. */
function fakeInstant() {
  const result = { toZonedDateTimeISO: vi.fn((_zone: string) => "zoned result") };
  const rounded = { add: vi.fn((_duration: object) => result) };
  const instant = {
    [Symbol.toStringTag]: "Temporal.Instant",
    epochMilliseconds: T0,
    round: vi.fn((_options: object) => rounded),
    toZonedDateTimeISO: vi.fn(),
  };
  return { instant, rounded, result };
}

describe("readMoment", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads a Date and returns a new one", () => {
    const d = new Date(T0);
    const m = readMoment(d, STOCKHOLM);
    expect(m.ms).toBe(T0);
    expect(m.wrap(m.ms + 1000)).toEqual(new Date(T0 + 1000));
    expect(m.wrap(m.ms)).not.toBe(d);
  });

  it("reads a number and returns a number", () => {
    const m = readMoment(5, STOCKHOLM);
    expect(m.ms).toBe(5);
    expect(m.wrap(7)).toBe(7);
  });

  it("reads the clock when nothing is passed, and returns a Date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(T0));
    const m = readMoment(undefined, STOCKHOLM);
    expect(m.ms).toBe(T0);
    expect(m.wrap(0)).toEqual(new Date(0));
  });

  it("rounds an Instant to the millisecond and moves it", () => {
    const { instant, rounded, result } = fakeInstant();
    const m = readMoment(instant, STOCKHOLM);
    expect(m.ms).toBe(T0);
    expect(m.wrap(T0 + 1000)).toBe(result);
    expect(instant.round).toHaveBeenCalledWith({
      smallestUnit: "millisecond",
      roundingMode: "floor",
    });
    expect(rounded.add).toHaveBeenCalledWith({ milliseconds: 1000 });
    expect(result.toZonedDateTimeISO).not.toHaveBeenCalled();
  });

  it("returns a ZonedDateTime in the schedule's zone", () => {
    const { instant, rounded, result } = fakeInstant();
    const zoned = {
      [Symbol.toStringTag]: "Temporal.ZonedDateTime",
      epochMilliseconds: T0,
      timeZoneId: "America/New_York",
      toInstant: vi.fn(() => instant),
    };
    const m = readMoment(zoned, STOCKHOLM);
    expect(m.ms).toBe(T0);
    expect(m.wrap(T0 - 1000)).toBe("zoned result");
    expect(zoned.toInstant).toHaveBeenCalled();
    expect(instant.round).toHaveBeenCalledWith({
      smallestUnit: "millisecond",
      roundingMode: "floor",
    });
    expect(rounded.add).toHaveBeenCalledWith({ milliseconds: -1000 });
    expect(result.toZonedDateTimeISO).toHaveBeenCalledWith(STOCKHOLM);
  });

  it("reads Date.now once when nothing is passed", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(42);
    try {
      expect(readMoment(undefined, STOCKHOLM).ms).toBe(42);
      expect(now).toHaveBeenCalledTimes(1);
    } finally {
      now.mockRestore();
    }
  });

  it.each([1e16, -1e16, 1.8e18])("refuses %s, which no Date can hold", (bad) => {
    expect(() => readMoment(bad, STOCKHOLM)).toThrow(TypeError);
    expect(() => readMoment(bad, STOCKHOLM)).toThrow(
      "Expected a Date, a number of epoch milliseconds, a Temporal.Instant or a Temporal.ZonedDateTime, but got a number outside the range of a Date.",
    );
  });

  it("accepts the last millisecond a Date can hold", () => {
    expect(readMoment(8.64e15, STOCKHOLM).ms).toBe(8.64e15);
  });

  describe.each(["Instant", "ZonedDateTime"])("a broken Temporal.%s", (kind) => {
    it.each([
      ["missing", {}],
      ["NaN", { epochMilliseconds: Number.NaN }],
      ["a string", { epochMilliseconds: "5" }],
      ["out of range", { epochMilliseconds: 1e16 }],
    ])("is refused when epochMilliseconds is %s", (_name, fields) => {
      const bad = { [Symbol.toStringTag]: `Temporal.${kind}`, ...fields };
      expect(() => readMoment(bad, STOCKHOLM)).toThrow(TypeError);
      expect(() => readMoment(bad, STOCKHOLM)).toThrow(
        `Expected a Date, a number of epoch milliseconds, a Temporal.Instant or a Temporal.ZonedDateTime, but got a Temporal.${kind} without a valid epochMilliseconds.`,
      );
    });
  });

  // Review Focus 1: never a silent parse, never "now".
  it.each([
    ["2027-01-04T09:00", "a string"],
    [new Date(Number.NaN), "an invalid Date"],
    [Number.NaN, "NaN"],
    [Number.POSITIVE_INFINITY, "Infinity"],
    [Number.NEGATIVE_INFINITY, "-Infinity"],
    [null, "null"],
    [{}, "an object"],
    [[], "an array"],
    [true, "a boolean"],
    [5n, "a bigint"],
    [Symbol("at"), "a symbol"],
    [() => 0, "a function"],
  ])("refuses %s", (bad, description) => {
    expect(() => readMoment(bad, STOCKHOLM)).toThrow(TypeError);
    expect(() => readMoment(bad, STOCKHOLM)).toThrow(
      `Expected a Date, a number of epoch milliseconds, a Temporal.Instant or a Temporal.ZonedDateTime, but got ${description}.`,
    );
  });

  it("names a Temporal value that is not a moment", () => {
    const plain = { [Symbol.toStringTag]: "Temporal.PlainDateTime" };
    expect(() => readMoment(plain, STOCKHOLM)).toThrow(TypeError);
    expect(() => readMoment(plain, STOCKHOLM)).toThrow(
      "A Temporal.PlainDateTime does not name a moment. Pass a Temporal.Instant or a Temporal.ZonedDateTime.",
    );
  });
});

describe("temporalKind", () => {
  it("reads the kind from the string tag", () => {
    expect(temporalKind({ [Symbol.toStringTag]: "Temporal.PlainDate" })).toBe("PlainDate");
  });

  it.each([undefined, null, 5, "Temporal.Instant", {}, new Date(0)])("is null for %s", (value) => {
    expect(temporalKind(value)).toBeNull();
  });
});
