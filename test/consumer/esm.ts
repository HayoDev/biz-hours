// A consumer project that imports the built package as ESM, with no Temporal types.
import { openingHours, type ScheduleDefinition } from "biz-hours";
import { formatWeek } from "biz-hours/format";
import { toSchemaOrg } from "biz-hours/schema-org";

const def: ScheduleDefinition = { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } };
// @ts-expect-error not a range
export const bad1: ScheduleDefinition = { timeZone: "UTC", week: { mon: ["9-5"] } };
// @ts-expect-error not a day
export const bad2: ScheduleDefinition = { timeZone: "UTC", week: { monday: ["09:00-18:00"] } };

const hours = openingHours(def);
export const a: Date | null = hours.nextOpen();
export const b: Date | null = hours.nextOpen(new Date());
export const c: number | null = hours.nextOpen(0);
// @ts-expect-error a string is not a moment
hours.isOpen("2027-01-04");

export const labels: string[] = formatWeek(hours.week(), {
  closed: "Closed",
  allDay: "Open 24 hours",
}).map((row) => row.hours);
export const opens: string | undefined = toSchemaOrg(def).openingHoursSpecification[0]?.opens;
