import { describe, expect, it, vi } from "vitest";
import { HORIZON_MS, type Interval, openIntervals } from "../src/intervals";
import { compile } from "../src/parse";
import { ms, SEASONAL, SHOP, STOCKHOLM } from "./fixtures";

/** The first `n` intervals as `[start, end]` pairs. */
function take(gen: Generator<Interval>, n: number): [number, number][] {
  const pairs: [number, number][] = [];
  while (pairs.length < n) {
    const next = gen.next();
    if (next.done) break;
    pairs.push([next.value.start, next.value.end]);
  }
  return pairs;
}

const shop = compile(SHOP);
const schedule = (week: object, timeZone = STOCKHOLM) => compile({ timeZone, week });
const allDay = ["00:00-24:00"];
const ALWAYS = schedule({
  mon: allDay,
  tue: allDay,
  wed: allDay,
  thu: allDay,
  fri: allDay,
  sat: allDay,
  sun: allDay,
});
const NIGHT = schedule({ mon: allDay, tue: ["00:00-12:00"] });
const APIA = schedule({ fri: ["09:00-17:00"], sat: ["08:00-12:00"] }, "Pacific/Apia");

describe("openIntervals forward", () => {
  it("lists intervals from an opening moment", () => {
    expect(take(openIntervals(shop, ms("2027-01-04T09:00+01:00")), 4)).toEqual([
      [ms("2027-01-04T09:00+01:00"), ms("2027-01-04T18:00+01:00")],
      [ms("2027-01-08T09:00+01:00"), ms("2027-01-08T12:00+01:00")],
      [ms("2027-01-08T13:00+01:00"), ms("2027-01-08T18:00+01:00")],
      [ms("2027-01-09T18:00+01:00"), ms("2027-01-10T02:00+01:00")],
    ]);
  });

  it("yields the whole interval from inside it", () => {
    const [first] = take(openIntervals(shop, ms("2027-01-04T10:00+01:00")), 1);
    expect(first?.[0]).toBe(ms("2027-01-04T09:00+01:00"));
  });

  it("skips an interval from exactly its closing moment", () => {
    const [first] = take(openIntervals(shop, ms("2027-01-04T18:00+01:00")), 1);
    expect(first?.[0]).toBe(ms("2027-01-08T09:00+01:00"));
  });

  it("closes at 03:00 when 02:00 does not exist", () => {
    const [first] = take(openIntervals(shop, ms("2027-03-27T20:00+01:00")), 1);
    expect(first?.[1]).toBe(ms("2027-03-28T01:00Z"));
  });

  it("closes at the first 02:00 when it happens twice", () => {
    const [first] = take(openIntervals(shop, ms("2027-10-30T20:00+02:00")), 1);
    expect(first?.[1]).toBe(ms("2027-10-31T00:00Z"));
  });

  it("merges across midnight", () => {
    expect(take(openIntervals(NIGHT, ms("2027-01-04T00:00+01:00")), 1)).toEqual([
      [ms("2027-01-04T00:00+01:00"), ms("2027-01-05T12:00+01:00")],
    ]);
  });

  it("yields one interval around the clock", () => {
    const from = ms("2027-01-04T10:00+01:00");
    const all = take(openIntervals(ALWAYS, from), 3);
    expect(all).toHaveLength(1);
    const [start, end] = all[0] as [number, number];
    expect(start).toBeLessThanOrEqual(from);
    expect(from - start).toBeGreaterThan(HORIZON_MS);
    expect(end - from).toBeGreaterThan(HORIZON_MS);
  });

  it("yields nothing when nothing is scheduled", () => {
    expect(take(openIntervals(schedule({}), ms("2027-01-04T10:00+01:00")), 1)).toEqual([]);
  });

  it("keeps a past-midnight range that runs into a closed date", () => {
    const closed = compile({ ...SHOP, exceptions: { ...SHOP.exceptions, "2027-01-10": [] } });
    expect(take(openIntervals(closed, ms("2027-01-09T12:00+01:00")), 1)).toEqual([
      [ms("2027-01-09T18:00+01:00"), ms("2027-01-10T02:00+01:00")],
    ]);
  });

  it("uses an exception in place of the day", () => {
    const [first, second] = take(openIntervals(shop, ms("2027-12-24T00:00+01:00")), 2);
    expect(first).toEqual([ms("2027-12-24T09:00+01:00"), ms("2027-12-24T13:00+01:00")]);
    expect(second?.[0]).toBe(ms("2027-12-27T09:00+01:00"));
  });

  it("changes hours at a season boundary", () => {
    const [first, second] = take(openIntervals(compile(SEASONAL), ms("2027-06-30T12:00+02:00")), 2);
    expect(first?.[1]).toBe(ms("2027-06-30T21:00+02:00"));
    expect(second).toEqual([ms("2027-07-01T10:00+02:00"), ms("2027-07-01T18:00+02:00")]);
  });

  it("orders ranges that a clock-change gap moves past each other", () => {
    const night = schedule({ sun: ["02:30-02:45", "03:00-03:20"] });
    expect(take(openIntervals(night, ms("2027-03-28T00:00+01:00")), 2)).toEqual([
      [ms("2027-03-28T01:00Z"), ms("2027-03-28T01:20Z")],
      [ms("2027-03-28T01:30Z"), ms("2027-03-28T01:45Z")],
    ]);
  });

  it("drops a range that a clock-change gap swallows", () => {
    const night = schedule({ sun: ["02:00-03:00"] });
    expect(take(openIntervals(night, ms("2027-03-28T00:00+01:00")), 1)).toEqual([
      [ms("2027-04-04T02:00+02:00"), ms("2027-04-04T03:00+02:00")],
    ]);
  });

  // Converted first, 00:00-03:00 would end at 01:00Z and 02:30-06:00 would start at 01:30Z, since
  // 02:30 does not exist that night: two periods with a gap between them.
  it("merges ranges on the wall clock before a clock change is applied", () => {
    const night = schedule({ sun: ["00:00-03:00", "02:30-06:00"] });
    expect(take(openIntervals(night, ms("2027-03-27T12:00+01:00")), 1)).toEqual([
      [ms("2027-03-27T23:00Z"), ms("2027-03-28T04:00Z")],
    ]);
  });

  // Toronto's clocks went from 23:30 on 30 March 1919 to 00:30 on the 31st. Sunday's 23:45 is then
  // 04:45Z, past the 04:30Z at which Monday's 00:30 opens, though 00:00 on Monday only reads 05:00Z.
  it("merges across a clock-change gap that straddles midnight", () => {
    const night = schedule({ sun: ["22:00-23:45"], mon: ["00:30-02:00"] }, "America/Toronto");
    expect(take(openIntervals(night, ms("1919-03-30T12:00Z")), 1)).toEqual([
      [ms("1919-03-31T03:00Z"), ms("1919-03-31T06:00Z")],
    ]);
  });

  it("merges the ranges of a skipped day into the next one", () => {
    expect(take(openIntervals(APIA, ms("2011-12-29T00:00Z")), 1)).toEqual([
      [ms("2011-12-30T18:00Z"), ms("2011-12-31T03:00Z")],
    ]);
  });

  it("keeps the real start of an interval that began before the walk", () => {
    const long = schedule({ thu: allDay, fri: allDay, sat: allDay, sun: allDay });
    expect(take(openIntervals(long, ms("2027-01-10T12:00+01:00")), 1)).toEqual([
      [ms("2027-01-06T23:00Z"), ms("2027-01-10T23:00Z")],
    ]);
  });

  it("reads only the first days to yield the first interval", () => {
    const rangesOn = vi.fn(shop.rangesOn);
    openIntervals({ ...shop, rangesOn }, ms("2027-01-04T09:00+01:00")).next();
    expect(rangesOn.mock.calls.length).toBeLessThan(10);
  });
});

describe("openIntervals backward", () => {
  it("lists earlier intervals from a lunch break", () => {
    expect(take(openIntervals(shop, ms("2027-01-08T12:30+01:00"), -1), 2)).toEqual([
      [ms("2027-01-08T09:00+01:00"), ms("2027-01-08T12:00+01:00")],
      [ms("2027-01-04T09:00+01:00"), ms("2027-01-04T18:00+01:00")],
    ]);
  });

  it("skips an interval from exactly its opening moment", () => {
    const [first] = take(openIntervals(shop, ms("2027-01-08T09:00+01:00"), -1), 1);
    expect(first?.[0]).toBe(ms("2027-01-04T09:00+01:00"));
  });

  // Mirror of the forward case: the same Monday-to-Tuesday interval, and the one a week before.
  it("merges across midnight", () => {
    expect(take(openIntervals(NIGHT, ms("2027-01-06T00:00+01:00"), -1), 2)).toEqual([
      [ms("2027-01-04T00:00+01:00"), ms("2027-01-05T12:00+01:00")],
      [ms("2026-12-28T00:00+01:00"), ms("2026-12-29T12:00+01:00")],
    ]);
  });

  it("yields one interval around the clock", () => {
    const from = ms("2027-01-04T10:00+01:00");
    const all = take(openIntervals(ALWAYS, from, -1), 3);
    expect(all).toHaveLength(1);
    const [start, end] = all[0] as [number, number];
    expect(end).toBeGreaterThanOrEqual(from);
    expect(end - from).toBeGreaterThan(HORIZON_MS);
    expect(from - start).toBeGreaterThan(HORIZON_MS);
  });

  it("yields nothing when nothing is scheduled", () => {
    expect(take(openIntervals(schedule({}), ms("2027-01-04T10:00+01:00"), -1), 1)).toEqual([]);
  });

  // Mirror of the forward case: the same two intervals on 2027-03-28, latest first.
  it("orders ranges that a clock-change gap moves past each other", () => {
    const night = schedule({ sun: ["02:30-02:45", "03:00-03:20"] });
    expect(take(openIntervals(night, ms("2027-03-29T00:00+02:00"), -1), 2)).toEqual([
      [ms("2027-03-28T01:30Z"), ms("2027-03-28T01:45Z")],
      [ms("2027-03-28T01:00Z"), ms("2027-03-28T01:20Z")],
    ]);
  });

  // Mirror of the forward case: the same merged interval; before it, Saturday 24 December
  // 08:00-12:00, when Apia was still ten hours behind UTC.
  it("merges the ranges of a skipped day into the next one", () => {
    expect(take(openIntervals(APIA, ms("2012-01-01T00:00Z"), -1), 2)).toEqual([
      [ms("2011-12-30T18:00Z"), ms("2011-12-31T03:00Z")],
      [ms("2011-12-24T18:00Z"), ms("2011-12-24T22:00Z")],
    ]);
  });

  // St John's clocks fell back from 00:01 on Sunday 7 November 2010 to 23:01 on Saturday, so at the
  // second 23:30 on Saturday the Sunday range had already begun, at the first 00:00.
  it("finds an interval that began on the next calendar date before clocks fell back", () => {
    const night = schedule({ sun: ["00:00-01:00"] }, "America/St_Johns");
    const from = ms("2010-11-06T23:30-03:30");
    const sunday = [ms("2010-11-07T02:30Z"), ms("2010-11-07T04:30Z")];
    expect(take(openIntervals(night, from, -1), 1)).toEqual([sunday]);
    // Forward agrees: the same interval, so the place is open at `from`.
    expect(take(openIntervals(night, from), 1)).toEqual([sunday]);
  });

  it("keeps the real end of an interval that runs on past the walk", () => {
    const long = schedule({ mon: allDay, tue: allDay, wed: allDay, thu: allDay, fri: allDay });
    expect(take(openIntervals(long, ms("2027-01-04T12:00+01:00"), -1), 1)).toEqual([
      [ms("2027-01-03T23:00Z"), ms("2027-01-08T23:00Z")],
    ]);
  });

  // Apia skipped Friday 30 December 2011. Thursday 12:00 (22:00Z, UTC-10) runs to 02:00, which
  // became Saturday 02:00 (UTC+14); Saturday 00:00-23:59 overlaps it and ends at 09:59Z.
  it("keeps the real end beside a skipped day", () => {
    const long = schedule({ thu: ["12:00-02:00"], sat: ["00:00-23:59"] }, "Pacific/Apia");
    expect(take(openIntervals(long, ms("2011-12-30T02:13Z"), -1), 1)).toEqual([
      [ms("2011-12-29T22:00Z"), ms("2011-12-31T09:59Z")],
    ]);
  });

  it("reads only the first days to yield the first interval", () => {
    const rangesOn = vi.fn(shop.rangesOn);
    openIntervals({ ...shop, rangesOn }, ms("2027-01-08T12:30+01:00"), -1).next();
    expect(rangesOn.mock.calls.length).toBeLessThan(10);
  });
});
