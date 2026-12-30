// Loads the built package as ESM and runs each entry point once; a failure exits non-zero.
import assert from "node:assert/strict";
import { openingHours } from "biz-hours";
import { OpenStatusElement } from "biz-hours/element";
import { formatWeek } from "biz-hours/format";
import { toSchemaOrg } from "biz-hours/schema-org";
import { openStatus, statusText, watchStatus } from "biz-hours/status";

const def = { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } };
const hours = openingHours(def);

assert.equal(hours.isOpen(new Date("2027-01-04T10:00+01:00")), true);
const rows = formatWeek(hours.week(), { locale: "en", closed: "Closed", allDay: "All day" });
assert.equal(rows[0]?.days, "Monday");
assert.equal(toSchemaOrg(def).openingHoursSpecification[0]?.opens, "09:00");

const at = new Date("2027-01-04T10:00+01:00");
assert.equal(statusText(openStatus(hours, { at })), "Open · closes at 6:00 PM");
const seen = [];
watchStatus(def, {}, (status) => seen.push(status.timeZone))();
assert.deepEqual(seen, ["Europe/Stockholm"]);
// Importing the tag where there is no `HTMLElement` registers nothing and throws nothing.
assert.equal(typeof OpenStatusElement, "function");
