// What the comparisons against Temporal generate. Temporal is read only while a property runs, so
// that importing this file is harmless where there is none.
import * as fc from "fast-check";

export const ZONES = [
  "Europe/Stockholm",
  "America/New_York",
  "America/Sao_Paulo",
  "Australia/Lord_Howe",
  "Asia/Kathmandu",
  "Pacific/Apia",
  "UTC",
] as const;

/** How many times each property runs. */
export const RUNS: number = Number(process.env.FC_RUNS ?? 500);

const NEAR = 36 * 3_600_000;

export interface ZonedMoment {
  zone: (typeof ZONES)[number];
  epochMs: number;
  /** The clock change the moment was moved close to, or `null` if it was left as generated. */
  change: number | null;
}

/**
 * A moment from 1970 to 2100 in one of the zones. Where `near` is true it is moved to within 36
 * hours of the zone's next clock change; a zone with no later change keeps it as generated.
 */
export function zonedMoment(near: fc.Arbitrary<boolean> = fc.boolean()): fc.Arbitrary<ZonedMoment> {
  return fc
    .record({
      zone: fc.constantFrom(...ZONES),
      epochMs: fc.integer({ min: Date.UTC(1970, 0, 1), max: Date.UTC(2101, 0, 1) - 1 }),
      near,
      shift: fc.integer({ min: -NEAR, max: NEAR }),
    })
    .map(({ zone, epochMs, near, shift }) => {
      const next = near
        ? Temporal.Instant.fromEpochMilliseconds(epochMs)
            .toZonedDateTimeISO(zone)
            .getTimeZoneTransition("next")
        : null;
      if (!next) return { zone, epochMs, change: null };
      const change = next.epochMilliseconds;
      return { zone, epochMs: change + shift, change };
    });
}
