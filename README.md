# biz-hours

biz-hours answers whether a place is open, when that changes, and which hours to display, from a
schedule written as plain JSON. It handles three things that are easy to get wrong. Time zones:
hours are read in the place's own zone, wherever the code runs. Hours past midnight:
`"18:00-02:00"` ends the next day. Clock changes: opening and closing times follow the clock on the
wall. It has no runtime dependencies, ships as ESM and CommonJS with type definitions, and runs on
Node 20 or later and in current browsers.

## Install

```bash
npm install biz-hours
```

```ts
import { openingHours } from "biz-hours";

const bikeShop = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"], sat: ["10:00-14:00"] },
  exceptions: { "2027-12-25": [] },
});

const at = new Date("2027-01-04T10:00+01:00"); // a Monday
const open = bikeShop.isOpen(at); // → true
const change = bikeShop.nextChange(at); // → closes at 2027-01-04T17:00:00.000Z
const christmas = bikeShop.on("2027-12-25"); // → no ranges, exception: true
```

Leave out the argument of `isOpen` or `nextChange` to ask about now.

## The schedule format

```ts
import { openingHours, type ScheduleDefinition } from "biz-hours";

const definition: ScheduleDefinition = {
  timeZone: "Europe/Stockholm",
  week: {
    mon: ["09:00-18:00"],
    fri: ["09:00-12:00", "13:00-18:00"],
    sat: ["18:00-02:00"],
  },
  exceptions: {
    "2027-12-24": ["09:00-13:00"],
    "2027-12-25": [],
    "2027-07-12/2027-07-25": [],
  },
};

const sundayNight = new Date("2027-01-10T01:00+01:00");
const open = openingHours(definition).isOpen(sundayNight); // → true, from Saturday's range
```

- `timeZone` is required. It is an IANA time zone name such as `Europe/Stockholm`, in any letter
  case. Offsets such as `"+01:00"` are refused.
- `week` is required and may be `{}`. Its keys are `mon` `tue` `wed` `thu` `fri` `sat` `sun`. A
  missing day, or an empty list, means closed.
- A range is `"HH:MM-HH:MM"` in 24-hour time. `24:00` is allowed as an end. `"00:00-24:00"` is open
  all day.
- An end at or before the start runs into the next day. A range belongs to the day it starts on.
- `exceptions` is optional. A key is a date, `YYYY-MM-DD`, or an inclusive span,
  `YYYY-MM-DD/YYYY-MM-DD`. An exception replaces the ranges that would start on those dates. `[]`
  means closed.
- An exception does not cut a range that started the evening before.
- A single date wins over any span. A span inside another span wins over the outer one. Spans that
  only partly overlap are refused.
- Overlapping or touching ranges on the same day are merged. This happens on the wall clock, before
  clock changes are applied.
- `isOpen` and the `next*` queries also join periods that touch at midnight: Saturday `18:00-24:00`
  and Sunday `00:00-02:00` close on Sunday at 02:00. `on` and `week` keep each day's ranges apart.
- Unknown properties and unknown day names are refused.
- Moments are supported in the years 101 to 9999. A moment outside that range is not supported.

### Seasonal weeks

A span can hold a whole week instead of a list. This bike shop stays open longer in spring, closes
for four days in May, and has short hours on one Monday.

```ts
import { openingHours } from "biz-hours";

const winter = ["10:00-18:00"] as const;
const spring = ["09:00-21:00"] as const;

const bikeShop = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: winter, tue: winter, wed: winter, thu: winter, fri: winter },
  exceptions: {
    "2027-04-01/2027-06-30": {
      mon: spring,
      tue: spring,
      wed: spring,
      thu: spring,
      fri: spring,
    },
    "2027-05-13/2027-05-16": [],
    "2027-05-17": ["12:00-16:00"],
  },
});

const april = bikeShop.on("2027-04-05"); // → 09:00-21:00, season: "2027-04-01/2027-06-30"
const closure = bikeShop.on("2027-05-14"); // → no ranges, exception: true
const shortDay = bikeShop.on("2027-05-17"); // → 12:00-16:00, exception: true
```

A week in a span has the same form as `week`, so a missing day is closed. A single date takes a
list, not a week. Seasons are dated: write one span for each year.

## API

### `biz-hours`

```text
openingHours(definition: ScheduleDefinition): OpeningHours
validate(definition: unknown): Issue[]
new OpeningHoursError(issues: readonly Issue[])

hours.timeZone: string
hours.isOpen(at?: MomentInput): boolean
hours.nextChange(at?: MomentInput): Change | null
hours.nextOpen(at?: MomentInput): moment | null
hours.nextClose(at?: MomentInput): moment | null
hours.on(date?: DateInput): DayHours
hours.week(options?: { weekStart?: Weekday; on?: DateInput }): WeekRow[]
hours.add(at: MomentInput, amount: WorkingTime): moment | null
hours.subtract(at: MomentInput, amount: WorkingTime): moment | null
hours.between(a: MomentInput, b: MomentInput): number
hours.daysBetween(a: DateInput, b: DateInput): number
```

```ts
import { OpeningHoursError, openingHours, validate } from "biz-hours";

const hours = openingHours({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });
const at = new Date("2027-01-04T10:00+01:00");

const zone = hours.timeZone; // → "Europe/Stockholm"
const open = hours.isOpen(at); // → true
const change = hours.nextChange(at); // → { type: "closes", at: 2027-01-04T17:00:00.000Z }
const opens = hours.nextOpen(at); // → 2027-01-11T08:00:00.000Z
const closes = hours.nextClose(at); // → 2027-01-04T17:00:00.000Z
const day = hours.on("2027-01-04"); // → ranges: [{ start: "09:00", end: "18:00", ... }]
const rows = hours.week({ weekStart: "sun" }); // → Sunday, Monday, Tuesday to Saturday
const issues = validate({ timeZone: "Europe/Stockholm" }); // → one issue, at "week"
const error = new OpeningHoursError(issues); // what openingHours throws; it has .issues
const ready = hours.add(at, { hours: 10 }); // → 2027-01-11T10:00:00.000Z
const latest = hours.subtract(at, { days: 1 }); // → 2026-12-28T09:00:00.000Z
const worked = hours.between(at, ready ?? at); // → 36000000, ten hours
const counted = hours.daysBetween("2027-01-04", "2027-01-18"); // → 2
```

- `openingHours` copies the definition, so changing the object later changes nothing. It throws
  `OpeningHoursError` for an invalid one.
- A place is open at its opening moment and closed at its closing moment.
- `nextOpen` skips a period that is already running. `nextClose` gives the end of the current
  period, or of the next one while the place is closed.
- `nextChange`, `nextOpen` and `nextClose` return `null` when nothing changes within 366 days, such
  as for a place that is always open.
- `on` returns `{ date, ranges, exception, season }`. Each range is `{ start, end, endsNextDay }`.
  `exception` is true when a list in `exceptions` supplied the ranges. `season` is the key of the
  span whose week supplied them, or `null`. Without an argument, `on` answers for today in the
  schedule's zone.
- A `DateInput` is a `"YYYY-MM-DD"` string, a `Temporal.PlainDate`, or a moment, which means its
  date in the schedule's zone.
- A `WorkingTime` is `{ hours, minutes }` or `{ days }`, never both. Amounts are finite and not
  negative, and `days` is a whole number. Anything else throws a `TypeError`. Zero returns `at`.
- Hours and minutes count only open time, as real elapsed time. `add` gives the earliest moment by
  which the amount has passed, so using up a period ends at its closing. `subtract` gives the latest
  moment from which the amount remains until `at`.
- A working day is a date in the schedule's zone on which a range starts. `add` and `subtract` with
  `days` do not count the date of `at` and keep its wall-clock time, even outside opening hours.
- `between` is negative when `b` is before `a`. `daysBetween` counts the working days after `a`'s
  date up to and including `b`'s; backwards, minus those from `b`'s date up to but not including
  `a`'s.
- `add` and `subtract` return `null` when 366 days pass without an opening, or when the answer would
  lie outside the years 101 to 9999.

The types `Change`, `DateInput`, `DayHours`, `DisplayRange`, `InstantLike`, `Issue`, `Mirror`,
`MomentInput`, `OpeningHours`, `PlainDateLike`, `RangeString`, `ScheduleDefinition`, `Weekday`,
`WeekHours`, `WeekRow`, `WorkingTime` and `ZonedDateTimeLike` are exported too.

### `biz-hours/format`

```text
formatHours(range: DisplayRange, options?: { locale?: string | readonly string[] }): string
formatWeek(rows: readonly WeekRow[], options): Array<{ days: string; hours: string }>
  options: { locale?, closed: string, allDay: string, weekday?: "long" | "short" | "narrow" }
```

```ts
import { formatHours, formatWeek } from "biz-hours/format";

const range = { start: "18:00", end: "02:00", endsNextDay: true };
const text = formatHours(range, { locale: "sv-SE" }); // → "18:00–02:00"
const rows = [{ days: ["sun" as const], ranges: [] }];
const table = formatWeek(rows, { locale: "en-GB", closed: "Closed", allDay: "Open 24 hours" });
// → [{ days: "Sunday", hours: "Closed" }]
```

The types `FormatOptions` and `WeekLabels` are exported too.

### `biz-hours/schema-org`

```text
toSchemaOrg(definition: ScheduleDefinition): { openingHoursSpecification: [...] }
fromSchemaOrg(specs: unknown, options: { timeZone: string }):
  { ok: true; definition: ScheduleDefinition } | { ok: false; issues: Issue[] }
```

```ts
import { fromSchemaOrg, toSchemaOrg } from "biz-hours/schema-org";

const written = toSchemaOrg({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });
const result = fromSchemaOrg(written.openingHoursSpecification, {
  timeZone: "Europe/Stockholm",
});
// → { ok: true, definition: { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } } }
```

The type `OpeningHoursSpecification` is exported too.

## `Date`, numbers and Temporal

A moment can be given in four ways. The answer comes back in the same kind.

| You pass                     | You get back                                    |
| ---------------------------- | ----------------------------------------------- |
| nothing (now)                | `Date`                                          |
| `Date`                       | `Date`                                          |
| number of epoch milliseconds | number                                          |
| `Temporal.Instant`           | `Temporal.Instant`                              |
| `Temporal.ZonedDateTime`     | `Temporal.ZonedDateTime` in the schedule's zone |

```ts
import { openingHours } from "biz-hours";

const hours = openingHours({ timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } });

const fromDate = hours.nextClose(new Date("2027-01-04T09:00Z")); // → a Date
const fromNumber = hours.nextClose(Date.parse("2027-01-04T09:00Z")); // → 1799082000000
```

No polyfill is needed. The library never reads a global `Temporal`. It recognises Temporal values by
their shape, so values from a polyfill work, and the published types do not need Temporal types.
Strings, `Temporal.PlainDateTime` and `Temporal.PlainDate` are refused where a moment is expected,
because they do not name one. `on` and `week` also take a date: a `"YYYY-MM-DD"` string or a
`Temporal.PlainDate`.

## Clock changes and time zones

- All times in a schedule are wall-clock times in its `timeZone`. The time zone of the server or
  browser does not affect the answers.
- A time that a clock change skips moves forward by the length of the gap.
- A time that happens twice means the first of the two.
- A range that a gap leaves empty is dropped.
- A range that spans a clock change is shorter or longer in real time.

In Stockholm the clocks go forward on 2027-03-28 and back on 2027-10-31. A night bakery open
Saturday 22:00 to 04:00 is open for five hours on the first of those nights and seven on the second.

```ts
import { openingHours } from "biz-hours";

const bakery = openingHours({ timeZone: "Europe/Stockholm", week: { sat: ["22:00-04:00"] } });

const hoursOpen = (saturday: string): number => {
  const opens = bakery.nextOpen(Date.parse(`${saturday}T12:00Z`)) ?? 0;
  const closes = bakery.nextClose(opens) ?? 0;
  return (closes - opens) / 3_600_000;
};

const ordinary = hoursOpen("2027-03-20"); // → 6
const forward = hoursOpen("2027-03-27"); // → 5
const back = hoursOpen("2027-10-30"); // → 7
```

## Display

`week()` returns rows of consecutive days with the same hours, as data. `biz-hours/format` turns the
rows into text in any locale that the runtime's `Intl` supports. You supply the words for closed and
open all day.

```ts
import { openingHours } from "biz-hours";
import { formatWeek } from "biz-hours/format";

const bikeShop = openingHours({
  timeZone: "Europe/Stockholm",
  week: {
    mon: ["09:00-18:00"],
    tue: ["09:00-18:00"],
    wed: ["09:00-18:00"],
    thu: ["09:00-18:00"],
    fri: ["09:00-19:00"],
    sat: ["10:00-14:00"],
  },
});

const table = formatWeek(bikeShop.week(), {
  locale: "en-GB",
  closed: "Closed",
  allDay: "Open 24 hours",
});
// → Monday – Thursday: 09:00–18:00
//   Friday: 09:00–19:00
//   Saturday: 10:00–14:00
//   Sunday: Closed
```

`Intl` may write thin or narrow spaces inside labels, so do not compare a label with text typed
with ordinary spaces.

Rows start on Monday unless you set `weekStart`, and do not wrap around. `week({ on: date })` gives
the week in force on that date, which is the season's week inside a season. Exceptions given as a
list do not show in `week()`; use `on()` for a particular date.

A label for a range that runs into the next day shows both times, with AM or PM where the locale has
them, and no dates. `formatHours` builds a new `Intl.DateTimeFormat` on each call, so use
`formatWeek` for tables.

## Structured data

`biz-hours/schema-org` converts a schedule to and from schema.org `OpeningHoursSpecification`
objects, the data search engines read about a local business.

```ts
import { toSchemaOrg } from "biz-hours/schema-org";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Store",
  name: "A bike shop",
  ...toSchemaOrg({
    timeZone: "Europe/Stockholm",
    week: { mon: ["09:00-18:00"] },
    exceptions: { "2027-12-25": [] },
  }),
};

const [monday, christmas] = jsonLd.openingHoursSpecification;
// monday → dayOfWeek: ["https://schema.org/Monday"], opens: "09:00", closes: "18:00"
// christmas → opens: "00:00", closes: "00:00", validFrom and validThrough: "2027-12-25"
```

Writing:

- `toSchemaOrg` returns `{ openingHoursSpecification }`, one array in the form Google's
  local-business documentation uses. `specialOpeningHoursSpecification` is never written.
- The array holds the regular week, then the seasonal weeks, then the dated exceptions. The time
  zone is not included.
- A closed date or seasonal day is written the way Google documents it, with `opens` and `closes`
  both `"00:00"`. A closed day of the regular week has no entry.
- A range that is open all day is written as `00:00` to `23:59`.
- A seasonal week is written as entries with `dayOfWeek` together with `validFrom` and
  `validThrough`. This is this library's reading of the vocabulary. Neither schema.org's page nor
  Google's shows it.

Reading:

```ts
import { fromSchemaOrg } from "biz-hours/schema-org";

const result = fromSchemaOrg(
  [
    { dayOfWeek: "Monday", opens: "00:00", closes: "23:59" },
    { dayOfWeek: "Tuesday" },
    { dayOfWeek: "Wednesday", opens: "09:00" },
  ],
  { timeZone: "Europe/Stockholm" },
);
// → { ok: false, issues: [{ path: "[2].closes", message: "closes is not a valid time" }] }
```

- Reading is strict. An entry that cannot be read without guessing is an issue, and nothing is
  returned but the issues. Only `dayOfWeek`, `opens`, `closes`, `validFrom` and
  `validThrough` are read; other properties are ignored.
- `00:00` to `23:59` is read as open all day, `00:00-24:00`.
- Closed is read from `opens` and `closes` both `"00:00"`, and from an entry with neither, which is
  schema.org's own definition. An entry with only one of the two is an issue.
- A day or date that one entry closes and another opens is refused with
  `closed in one entry and open in another`.
- Nested date spans are allowed. Partly overlapping spans are refused.
- A problem with an entry has the path `[i]` or `[i].property`. Problems that `validate` finds in the
  resulting definition keep their own paths, such as `exceptions["2027-05-01/2027-05-10"]`.

## Validating stored data

`validate` lists everything wrong with a definition and does not throw. Use it where a person edits
the data, such as a CMS form. Each issue has a `path` and a `message`.

```ts
import { openingHours, type ScheduleDefinition, validate } from "biz-hours";

const data: unknown = JSON.parse(
  '{ "timeZone": "Europe/Stockholm", "week": { "fri": ["09:00-25:00"] } }',
);

const issues = validate(data);
// → [{ path: "week.fri[0]", message: "end is not a valid time" }]

const hours = issues.length === 0 ? openingHours(data as ScheduleDefinition) : null; // → null
```

Data from JSON has no useful type, so pass it on with `openingHours(data as ScheduleDefinition)`.
The cast is safe to write: `openingHours` checks the data itself and throws `OpeningHoursError`,
with the same list in `error.issues`.

## What it does not do

- Holiday data. You pass your own closed dates.
- Booking slots, staff calendars or capacity.
- Repeating rules such as "every second Tuesday" or "first Monday of the month".
- OpenStreetMap `opening_hours` syntax.
- Parsing free text such as "Mon-Fri 9am-5pm".
- General date handling beyond what opening hours need.

## Roadmap

Working-time maths, `add`, `subtract` and `between`, is planned for the next release.

## Licence

MIT
