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

/** Whether a value is a number of epoch milliseconds that a `Date` can hold. */
function isEpochMs(value: unknown): value is number {
  return typeof value === "number" && Math.abs(value) <= 8.64e15;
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
export function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (value instanceof Date) return "an invalid Date";
  if (Array.isArray(value)) return "an array";
  const kind = temporalKind(value);
  if (kind) return `a Temporal.${kind}`;
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

/** The error for a value that names no moment. */
function refuse(description: string): TypeError {
  return new TypeError(
    `Expected a Date, a number of epoch milliseconds, a Temporal.Instant or a Temporal.ZonedDateTime, but got ${description}.`,
  );
}

/** The `epochMilliseconds` of a Temporal value; throws `TypeError` if it holds no moment. */
function epochMsOf(value: unknown, kind: string): number {
  const { epochMilliseconds } = value as { epochMilliseconds?: unknown };
  if (isEpochMs(epochMilliseconds)) return epochMilliseconds;
  throw refuse(`a Temporal.${kind} without a valid epochMilliseconds`);
}

/**
 * Reads a moment; `undefined` means now. Throws `TypeError` for anything that names no moment.
 * `timeZone` is the zone a returned `ZonedDateTime` is in.
 */
export function readMoment(at: unknown, timeZone: string): Moment {
  // The only clock read in the library.
  const value = at === undefined ? new Date(Date.now()) : at;
  if (value instanceof Date) {
    const ms = value.getTime();
    if (!Number.isNaN(ms)) return { ms, wrap: (target) => new Date(target) };
  }
  if (isEpochMs(value)) {
    return { ms: value, wrap: (target) => target };
  }
  const kind = temporalKind(value);
  if (kind === "Instant") {
    const instant = value as MovableInstant;
    const ms = epochMsOf(instant, kind);
    return { ms, wrap: (target) => move(instant, ms, target) };
  }
  if (kind === "ZonedDateTime") {
    const zoned = value as ZonedDateTimeLike;
    const ms = epochMsOf(zoned, kind);
    return {
      ms,
      wrap: (target) =>
        move(zoned.toInstant() as MovableInstant, ms, target).toZonedDateTimeISO(timeZone),
    };
  }
  if (kind === null) {
    // A finite number is refused only for its size.
    const tooLarge = typeof value === "number" && Number.isFinite(value);
    throw refuse(tooLarge ? "a number outside the range of a Date" : describeValue(value));
  }
  throw new TypeError(
    `A Temporal.${kind} does not name a moment. Pass a Temporal.Instant or a Temporal.ZonedDateTime.`,
  );
}
