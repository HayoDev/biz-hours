// A consumer project that requires the built package from CommonJS, with no Temporal types.
import core = require("biz-hours");
import format = require("biz-hours/format");
import schemaOrg = require("biz-hours/schema-org");
import status = require("biz-hours/status");

type ScheduleDefinition = core.ScheduleDefinition;
const { openingHours } = core;
const { formatWeek } = format;
const { toSchemaOrg } = schemaOrg;
const { openStatus, statusText, watchStatus } = status;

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

export const current: status.OpenStatus = openStatus(hours, {
  at: new Date("2027-01-04T10:00+01:00"),
});
export const text: string = statusText(current);
export const stop: () => void = watchStatus(def, {}, (next) => {
  const seen: status.OpenStatus = next;
  statusText(seen);
});
// @ts-expect-error a watch is always about now
watchStatus(def, { at: 0 }, () => {});
