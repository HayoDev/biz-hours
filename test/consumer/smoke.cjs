// Loads the built package from CommonJS and runs each entry point once; a failure exits non-zero.
const assert = require("node:assert/strict");
const { openingHours } = require("biz-hours");
const { formatWeek } = require("biz-hours/format");
const { toSchemaOrg } = require("biz-hours/schema-org");

const def = { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } };
const hours = openingHours(def);

assert.equal(hours.isOpen(new Date("2027-01-04T10:00+01:00")), true);
const rows = formatWeek(hours.week(), { locale: "en", closed: "Closed", allDay: "All day" });
assert.equal(rows[0]?.days, "Monday");
assert.equal(toSchemaOrg(def).openingHoursSpecification[0]?.opens, "09:00");
