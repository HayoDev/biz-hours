# biz-hours

**Opening hours for any website. No framework needed, and it works with all of them.**

<a href="https://github.com/HayoDev/biz-hours/releases/tag/v0.2.0">
  <img src="https://raw.githubusercontent.com/HayoDev/biz-hours/main/docs/biz-hours.webp" width="960" alt="At 01:00 on Sunday a noodle bar is full, but its website says closed. Saturday's hours, 18:00 to 02:00, end on Sunday. bar.isOpen() returns true and the website says open.">
</a>

biz-hours answers whether a place is open, when that changes, and which hours to display, from a
schedule written as plain JSON. It also does working-time maths: deadlines in open hours and dates
in working days. It handles three things that are easy to get wrong. Time zones: hours are read in
the place's own zone, wherever the code runs. Hours past midnight: `"18:00-02:00"` ends the next
day. Clock changes: opening and closing times follow the clock on the wall. It has no runtime
dependencies, ships as ESM and CommonJS with type definitions, and runs on Node 20 or later and in
current browsers.

Try it with your own hours on the [demo page](https://hayodev.github.io/biz-hours/).

## When to use it

Use biz-hours when the answer depends on when a place is open:

| You need to                                             | Use                                       |
| ------------------------------------------------------- | ----------------------------------------- |
| Show whether a shop is open now, and until when         | [the tag or `openStatus`](#live-status)   |
| Accept an order only during opening hours               | [`isOpen`](#api)                          |
| Find an SLA deadline, such as 8 business hours from now | [`add` with `hours`](#working-time)       |
| Add business days to a date, such as 3 days to deliver  | [`add` with `days`](#working-time)        |
| Measure a response time in business hours               | [`between`](#working-time)                |
| List the week's opening hours on a page                 | [`week` and `biz-hours/format`](#display) |

Use something else to read text such as "next Friday", for general date handling, for booking, or
for a list of public holidays: you pass your own closed dates. See
[what it does not do](#what-it-does-not-do).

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

## Live status

"Open · closes at 6:00 PM", kept up to date while the page is open. On any web page, with no
framework and no build step, load one script and write one tag:

```html
<script src="https://cdn.jsdelivr.net/npm/biz-hours@0.4/dist/open-status.js"></script>

<open-status
  hours='{ "timeZone": "Europe/Stockholm", "week": { "mon": ["09:00-18:00"] } }'
  closing-soon="30"
>
  Opening hours: Monday 09:00–18:00
</open-status>
```

The script holds all it needs and is under 8 kB gzipped. For WordPress and other systems, see
[hours from a CMS](#hours-from-a-cms). Until the script has run, the tag shows what is inside it, so
a cached page or a page without JavaScript shows your plain hours and never a wrong status.

### In a framework

biz-hours has no React, Vue or other framework components, and needs none. It is plain functions and
one HTML tag, and you use either in a component of your own. With the tag, import `biz-hours/element`
in place of the script. In React, Next.js and React Router, your component can look like this; in
TypeScript, add the [type of the tag](docs/frameworks.md#react) too:

```tsx
"use client";
import "biz-hours/element";

const hours = JSON.stringify({
  timeZone: "Europe/Stockholm",
  week: { mon: ["09:00-18:00"], sat: ["10:00-14:00"] },
});

export function ShopStatus() {
  return (
    <open-status hours={hours} closing-soon="30" suppressHydrationWarning>
      Opening hours: Monday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  );
}
```

The hours are in the HTML that the server sends, so this works with server rendering and static
pages. The other frameworks differ only in how they write an attribute, and some need one setting:

| You use                        | See                                                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| React, Next.js, React Router   | [React](docs/frameworks.md#react)                                                                                                                  |
| Vue, Nuxt                      | [Vue](docs/frameworks.md#vue), with the setting that both need                                                                                     |
| Astro                          | [Astro](docs/frameworks.md#astro)                                                                                                                  |
| Angular, Preact, Solid, Svelte | [Angular](docs/frameworks.md#angular), [Preact](docs/frameworks.md#preact), [Solid](docs/frameworks.md#solid), [Svelte](docs/frameworks.md#svelte) |

### The tag or the functions

The tag is a thin layer over plain functions, and you can use those on their own:

| You want                                          | Use                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| A live label with little code                     | the `<open-status>` tag                                                   |
| Your own markup, or the status as data            | `watchStatus` in [your component](docs/frameworks.md#a-label-of-your-own) |
| One answer, such as "can we take this order now?" | `isOpen` or `openStatus`, also on a server                                |

A status worked out once, on a server or in a build, is wrong as soon as the place opens or closes.
The tag and `watchStatus` keep it current in the browser.

### Change the words and the look

The tag shows one line of text. Its words are in the [table below](#the-functions), and you can
replace them: `text-open="Open until {time}"`. For another language set `locale` and all six
`text-*` attributes. For more than one line, use the functions.

Style the tag, and the label follows: it takes its colour and font. The current state is in the
`state` attribute: `open`, `closing-soon`, `closed` or `opening-soon`.

```html
<style>
  open-status[state="closed"] {
    color: firebrick;
  }
  open-status[state]::before {
    content: "● ";
  }
</style>
```

Add `aria-live="polite"` to the tag if changes should be read out.

### The functions

In JavaScript, `openStatus` returns the status as data, `statusText` writes the label and
`watchStatus` calls you again when either can have changed:

```ts
import type { ScheduleDefinition } from "biz-hours";
import { openStatus, statusText, watchStatus } from "biz-hours/status";

const bikeShop: ScheduleDefinition = {
  timeZone: "Europe/Stockholm",
  week: { mon: ["09:00-18:00"], tue: ["09:00-18:00"], sat: ["10:00-14:00"] },
};

const status = openStatus(bikeShop, {
  at: new Date("2027-01-04T17:45+01:00"), // a Monday; leave `at` out to ask about now
  closingSoon: { minutes: 30 },
});
const state = status.state; // → "closing-soon"
const label = statusText(status); // → "Closing soon · 6:00 PM"

const labels: string[] = [];
const stop = watchStatus(bikeShop, { closingSoon: { minutes: 30 } }, (current) => {
  labels.push(statusText(current)); // at once, and again after each change
});
stop(); // when the label leaves the page
```

The default texts, with times on the clock of the place, not the visitor's:

| Moment                                  | Default text                        |
| --------------------------------------- | ----------------------------------- |
| Open, closes today or within 24 hours   | Open · closes at 6:00 PM            |
| Within `closingSoon`                    | Closing soon · 6:00 PM              |
| Closed, opens later today               | Closed · opens at 9:00 AM           |
| Within `openingSoon`                    | Opening soon · 9:00 AM              |
| Closed, opens tomorrow                  | Closed · opens tomorrow at 9:00 AM  |
| Closed, opens 2 to 6 days from today    | Closed · opens Monday at 9:00 AM    |
| Closed, opens later than that           | Closed · opens January 7 at 9:00 AM |
| Open, with no closing within 366 days   | Open 24 hours                       |
| Closed, with no opening within 366 days | Closed                              |

A closing more than 24 hours away is named by its day in the same way.

English is built in. For another language, pass `locale` and all six phrases; `{time}` and `{day}`
are filled in by `Intl`:

```ts
import { openStatus, statusText } from "biz-hours/status";

const status = openStatus(
  { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
  { at: new Date("2027-01-04T10:00+01:00") },
);
const label = statusText(status, {
  locale: "sv-SE",
  words: {
    open: "Öppet · stänger {day} {time}",
    closingSoon: "Stänger snart · {time}",
    closed: "Stängt · öppnar {day} {time}",
    openingSoon: "Öppnar snart · {time}",
    alwaysOpen: "Öppet dygnet runt",
    closedUntilFurtherNotice: "Stängt",
  },
}); // → "Öppet · stänger 18:00"
```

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
- `between` is negative when `b` is before `a`, and takes moments at most 100 years apart.
- `daysBetween` counts the working days after `a`'s date up to and including `b`'s; backwards, minus
  those from `b`'s date up to but not including `a`'s.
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

### `biz-hours/status`

```text
openStatus(hours, options?: { at?: MomentInput; closingSoon?: Soon; openingSoon?: Soon }): OpenStatus
statusText(status: OpenStatus, options?: { locale?, words? }): string
watchStatus(hours, options: { closingSoon?, openingSoon? }, callback: (status) => void): () => void
  hours: a ScheduleDefinition or an openingHours object
  Soon: { hours?: number; minutes?: number }
  OpenStatus: { state, isOpen, change, nextUpdate, at, timeZone }
```

```ts
import { openStatus } from "biz-hours/status";

const status = openStatus(
  { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
  { at: new Date("2027-01-04T10:00+01:00") },
);
const open = status.isOpen; // → true
const change = status.change; // → { type: "closes", at: 2027-01-04T17:00:00.000Z }
const next = status.nextUpdate; // → 2027-01-04T17:00:00.000Z
```

- A broken schedule throws `OpeningHoursError`. A definition is read once for each object, so
  changing that object later has no effect: pass a new object to change the hours.
- `change` is what `nextChange(at)` returns. `nextUpdate` is the next moment at which the state or
  the label can differ. It is `null` when nothing changes, or when the next change is more than
  366 days ahead.
- Without `closingSoon` and `openingSoon` the "soon" states do not occur. A length is rounded to
  whole milliseconds. An option that is not an object, or a part that is negative or not a finite
  number, throws `TypeError`.
- `statusText` writes times as `Intl` does with `timeStyle: "short"`. A phrase is a template with
  `{time}` and `{day}`, or a function of `{ time, day }`. `locale` is `en` unless you set it, and any
  language but English needs all six phrases, or `statusText` throws `TypeError`.
- `watchStatus` calls back before it returns, then when the state or `nextUpdate` changes. In a
  browser it also looks again when the tab becomes visible, and when the window is shown or
  focused.
- It keeps one timer until you call the function it returns, also for hours that never change. In
  Node that timer keeps the process running.

The types `HoursInput`, `OpenStatus`, `Soon`, `StatusOptions`, `StatusPhrase`, `StatusState`,
`StatusTextOptions`, `StatusWords` and `WatchOptions` are exported too.

### `biz-hours/element`

```text
<open-status>
  hours: the schedule as JSON text
  closing-soon, opening-soon: minutes
  locale
  text-open, text-closing-soon, text-closed, text-opening-soon,
  text-always-open, text-closed-until-further-notice
  state: set by the tag
tag.hours: ScheduleDefinition | OpeningHours | string | null
tag.label: string | null, read-only
event statuschange, detail: { status: OpenStatus, label: string }
```

- Importing the module registers the tag. On a server, importing it does not throw.
- The schedule is JSON text in the `hours` attribute. For a long schedule written by hand, a
  `<script type="application/json">` child of the tag can hold it instead. Code can set the `hours`
  property to a definition, an `openingHours` object or JSON text.
- JSON text set as the property is written to the attribute, and `null` removes the attribute. An
  object goes before the attribute, and the attribute before the script. An empty `hours` counts as
  none. A change to the one in use updates the label.
- `label` is the text the tag shows, or `null` while it shows what is inside it.
- The label is in a shadow root, and the tag never changes what is inside it. So `textContent` gives
  your plain hours, not the label as it did in 0.3: read `label`, or listen to `statuschange`. CSS
  for the children does not reach the label.
- With a schedule that is missing or broken the tag shows what is inside it, and the problem is
  logged to the console. A schedule set in a later task, such as after a `fetch`, logs
  `no schedule` once and then works.
- A bad `closing-soon`, `opening-soon` or `locale` value is logged, not thrown. A bad
  `closing-soon` or `opening-soon` is ignored and the live label still shows; an invalid `locale`
  shows the fallback.
- A language other than English needs all six `text-*` attributes. When you change the language of
  a tag that is on the page, set the phrases before `locale`; otherwise it logs the missing ones and
  shows the fallback until they are there.
- Whether the page translation of a browser reaches the label is not tested. For a page in another
  language, set `locale` and the `text-*` attributes.
- `statuschange` bubbles. It fires when the state, `nextUpdate` or the label differs from the last
  event of that tag, and again when the tag is put back on the page or recovers from the fallback.
  The first event fires as soon as the tag starts, so add the listener on `document` before the
  script loads.
- The tag and the script file need Chrome or Edge 93, Firefox 92, Safari 15.4, or later.

The class `OpenStatusElement` and the type `StatusChangeDetail` are exported too.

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

## Working time

`add`, `subtract`, `between` and `daysBetween` count with the same schedule, so closed dates,
seasons and clock changes are taken into account. This workshop is open on weekdays and closed on
6 January.

```ts
import { openingHours } from "biz-hours";

const day = ["09:00-17:00"] as const;
const workshop = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: day, tue: day, wed: day, thu: day, fri: day },
  exceptions: { "2027-01-06": [] },
});

// A support deadline: eight open hours from Friday 15:00.
const received = new Date("2027-01-08T15:00+01:00");
const deadline = workshop.add(received, { hours: 8 }); // → Monday 15:00, 2027-01-11T14:00:00.000Z

// A delivery date: three working days later, at the same time of day.
const monday = new Date("2027-01-11T10:00+01:00");
const fromMonday = workshop.add(monday, { days: 3 }); // → Thursday, 2027-01-14T09:00:00.000Z
const saturday = new Date("2027-01-16T10:00+01:00");
const fromSaturday = workshop.add(saturday, { days: 3 }); // → Wednesday, 2027-01-20T09:00:00.000Z

// Last orders: half an hour of open time before the next closing.
const closing = workshop.nextClose(received) ?? received;
const lastOrders = workshop.subtract(closing, { minutes: 30 }); // → 2027-01-08T15:30:00.000Z

const openTime = workshop.between(received, monday); // → 10800000, three open hours
const workingDays = workshop.daysBetween("2027-01-04", "2027-01-11"); // → 4
```

The starting date never counts. Counting begins with the next working day, so three days from a
Monday is Thursday, and three days from a closed Saturday is Wednesday. The result of adding days
keeps the time of day, even when the place is closed then.

### Order cut-off times

There is no option for a cut-off such as "orders from 14:00 count from the next day". You can write
it with a second schedule that is open only before the cut-off, with the same closed dates. Here an
order takes three working days, and a late one takes four. An order on a closed day is not late:
counting starts with the next working day anyway.

```ts
import { openingHours } from "biz-hours";

const timeZone = "Europe/Stockholm";
const exceptions = { "2027-01-06": [] };
const weekdays = (range: "09:00-17:00" | "00:00-14:00") => ({
  mon: [range],
  tue: [range],
  wed: [range],
  thu: [range],
  fri: [range],
});
const workshop = openingHours({ timeZone, week: weekdays("09:00-17:00"), exceptions });
const beforeCutOff = openingHours({ timeZone, week: weekdays("00:00-14:00"), exceptions });

const delivery = (ordered: Date): Date | null => {
  const workingDay = workshop.on(ordered).ranges.length > 0;
  const late = workingDay && !beforeCutOff.isOpen(ordered);
  return workshop.add(ordered, { days: late ? 4 : 3 });
};

const early = delivery(new Date("2027-01-11T13:00+01:00")); // → Thursday, 2027-01-14T12:00:00.000Z
const late = delivery(new Date("2027-01-11T15:00+01:00")); // → Friday, 2027-01-15T14:00:00.000Z
```

Moving from a date library plugin? See [the migration guide](docs/migrating.md).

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

## Hours from a CMS

Keep the whole schedule in one JSON field. Where a person edits it, use `validate` as the field's
rule. It lists everything wrong with a definition and does not throw. Each issue has a `path` and a
`message`.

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

A CMS often adds its own keys to what it stores, such as `_id`. Unknown properties are refused, so
remove those keys first, both in the field's rule and on the page. Remove them by name and keep the
rest: then a misspelled `exceptions` is still reported.

```ts
import { openingHours, type ScheduleDefinition, validate } from "biz-hours";

const withoutCmsKeys = (stored: unknown): unknown => {
  const { _id, ...schedule } = (stored ?? {}) as Record<string, unknown>;
  return schedule;
};

// The field's rule: true, or the text to show the editor.
const scheduleRule = (stored: unknown): true | string => {
  const issues = validate(withoutCmsKeys(stored));
  const lines = issues.map(({ path, message }) => (path ? `${path}: ${message}` : message));
  return issues.length === 0 || lines.join("\n");
};

const stored = {
  _id: "opening-hours",
  timeZone: "Europe/Stockholm",
  week: { mon: ["09:00-18:00"] },
};
const accepted = scheduleRule(stored); // → true
const refused = scheduleRule({ week: {} }); // → "timeZone: timeZone is required"

// On the page:
const hours = openingHours(withoutCmsKeys(stored) as ScheduleDefinition);
const open = hours.isOpen(new Date("2027-01-04T10:00+01:00")); // → true
```

To show the live status, print the schedule as JSON in the `hours` attribute, without the keys the CMS
added and with the escaping your templates use for attributes. In a WordPress theme, with that JSON in
`$hours_json`:

```html
<open-status hours="<?php echo esc_attr( $hours_json ); ?>">Opening hours: …</open-status>
```

Tested with WordPress 7.2: administrators and editors can also write the tag in a post, in a Custom
HTML block. For authors WordPress removes the tag and leaves the plain hours, so put it in the theme
there. Other systems may remove unknown tags from a text field in the same way.

## What it does not do

- Holiday data. You pass your own closed dates.
- Booking slots, staff calendars or capacity.
- Repeating rules such as "every second Tuesday" or "first Monday of the month".
- Working time in weeks, months or years. `add` and `subtract` take hours, minutes or days.
- Order cut-off times as an option. See the [recipe](#order-cut-off-times).
- OpenStreetMap `opening_hours` syntax.
- Parsing free text such as "Mon-Fri 9am-5pm".
- General date handling beyond opening hours and working time.

Missing something? [Open an issue](https://github.com/HayoDev/biz-hours/issues) and tell me what you
are building.

## Licence

MIT
