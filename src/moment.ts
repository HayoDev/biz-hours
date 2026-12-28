// Reads an `at` argument into epoch milliseconds, and wraps results back into the caller's kind.
import type { InstantLike, ZonedDateTimeLike } from "./types";

/** A moment as epoch milliseconds, with the way back to the kind the caller passed. */
export interface Moment {
  ms: number;
  wrap(ms: number): unknown;
}

/** The part of a `Temporal.Instant` that moving one needs. */
interface MovableInstant extends InstantLike {
  round(options: { smallestUnit: "millisecond"; roundingMode: "floor" }): {
    add(duration: { milliseconds: number }): InstantLike;
  };
}

/** The kind of a Temporal value, such as `Instant`, or `null` for anything else. */
export function temporalKind(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  const tag = (value as { [Symbol.toStringTag]?: unknown })[Symbol.toStringTag];
  return typeof tag === "string" && tag.startsWith("Temporal.") ? tag.slice(9) : null;
}

/** An instant moved from `ms` to `target`, without the input's microseconds and nanoseconds. */
function move(instant: MovableInstant, ms: number, target: number): InstantLike {
  return instant
    .round({ smallestUnit: "millisecond", roundingMode: "floor" })
    .add({ milliseconds: target - ms });
}

/** What a refused value is, for an error message. */
function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (value instanceof Date) return "an invalid Date";
  if (Array.isArray(value)) return "an array";
  if (typeof value === "number") return String(value);
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

/**
 * Reads a moment; `undefined` means now. Throws `TypeError` for anything that names no moment.
 * `timeZone` is the zone a returned `ZonedDateTime` is in.
 */
export function readMoment(at: unknown, timeZone: string): Moment {
  // The only clock read in the library.
  const value = at === undefined ? new Date() : at;
  if (value instanceof Date) {
    const ms = value.getTime();
    if (!Number.isNaN(ms)) return { ms, wrap: (target) => new Date(target) };
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return { ms: value, wrap: (target) => target };
  }
  const kind = temporalKind(value);
  if (kind === "Instant") {
    const instant = value as MovableInstant;
    const ms = instant.epochMilliseconds;
    return { ms, wrap: (target) => move(instant, ms, target) };
  }
  if (kind === "ZonedDateTime") {
    const zoned = value as ZonedDateTimeLike;
    const ms = zoned.epochMilliseconds;
    return {
      ms,
      wrap: (target) =>
        move(zoned.toInstant() as MovableInstant, ms, target).toZonedDateTimeISO(timeZone),
    };
  }
  const accepted = "a Temporal.Instant or a Temporal.ZonedDateTime";
  throw new TypeError(
    kind === null
      ? `Expected a Date, a number of epoch milliseconds, ${accepted}, but got ${describeValue(value)}.`
      : `A Temporal.${kind} does not name a moment. Pass ${accepted}.`,
  );
}
