// The public object: moment queries over the interval walk.
import { HORIZON_MS, isOpenAt, openIntervals } from "./intervals";
import { readMoment } from "./moment";
import { compile } from "./parse";
import type { Change, MomentInput, OpeningHours, ScheduleDefinition } from "./types";

/**
 * Creates a schedule from a definition, which is copied: changing it later changes nothing here.
 * Throws `OpeningHoursError` if the definition is not valid.
 *
 * @example
 * import { openingHours } from "biz-hours";
 *
 * const bikeShop = openingHours({
 *   timeZone: "Europe/Stockholm",
 *   week: { mon: ["09:00-18:00"] },
 * });
 * bikeShop.isOpen(new Date("2027-01-04T10:00+01:00")); // true
 */
export function openingHours(def: ScheduleDefinition): OpeningHours {
  const schedule = compile(def);
  const { timeZone } = schedule;

  // No query returns a boundary at or before `from`, so none needs the near side of the first
  // interval.
  const ahead = (from: number) => openIntervals(schedule, from, 1, false);

  /** Whether a boundary is near enough to `from` to be an answer. */
  const near = (boundary: number, from: number): boolean => boundary - from <= HORIZON_MS;

  /** The boundary picked by `find` in the kind of `at`, or `null` if there is none near enough. */
  function answer(at: unknown, find: (from: number) => number | undefined): unknown {
    const { ms, wrap } = readMoment(at, timeZone);
    const boundary = find(ms);
    return boundary !== undefined && near(boundary, ms) ? wrap(boundary) : null;
  }

  function isOpen(at?: MomentInput): boolean {
    const { ms } = readMoment(at, timeZone);
    return isOpenAt(schedule, ms);
  }

  function nextChange(at?: MomentInput): Change<unknown> | null {
    const { ms, wrap } = readMoment(at, timeZone);
    // The place is open in this interval, or it is the next one to open.
    const [first] = ahead(ms);
    if (!first) return null;
    const open = first.start <= ms;
    const boundary = open ? first.end : first.start;
    if (!near(boundary, ms)) return null;
    return { type: open ? "closes" : "opens", at: wrap(boundary) };
  }

  function nextOpen(at?: MomentInput): unknown {
    return answer(at, (from) => {
      for (const { start } of ahead(from)) {
        if (start > from) return start;
      }
      return undefined;
    });
  }

  function nextClose(at?: MomentInput): unknown {
    return answer(at, (from) => {
      const [first] = ahead(from);
      return first?.end;
    });
  }

  // The casts are for results typed by the input, which only the moment reader knows.
  return Object.freeze({
    timeZone,
    isOpen,
    nextChange: nextChange as OpeningHours["nextChange"],
    nextOpen: nextOpen as OpeningHours["nextOpen"],
    nextClose: nextClose as OpeningHours["nextClose"],
  });
}
