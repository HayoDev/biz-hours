# Moving from a date library plugin

This guide is for users of
[moment-business-days](https://github.com/kalmecak/moment-business-days),
[dayjs-business-time](https://github.com/rankmyapp/dayjs-business-time) and
[luxon-business-days](https://github.com/amaidah/luxon-business-days). All three are free work that
their authors have shared, and much of what biz-hours does here follows the ground they covered.

The results below come from running each plugin beside biz-hours 0.2.0, in `Europe/Stockholm` with
the computer's time zone set to the same. The versions were moment-business-days 1.2.0 (with Moment
2.31.0), dayjs-business-time 1.0.4 (with Day.js 1.11.23) and luxon-business-days 3.0.1 (with Luxon
3.7.2). The comparison covers a sample of dates, not every possible input, so run your own tests
when you move.

## What changes with all three

- **One schedule object.** The plugins keep working days and holidays in global settings. Here each
  schedule is its own object, made with `openingHours`, and there is no default: you write the week.
- **Closed dates are data.** A holiday is an exception with an empty list, such as
  `"2027-01-06": []`.
- **Dates, not library objects.** Pass a `Date` or epoch milliseconds, and wrap the answer again if
  you need your library's type. A Moment or Day.js object is refused with a `TypeError`.
- **The schedule has a time zone.** The plugins count in the zone of the value you give them, which
  is usually the computer's. biz-hours counts in `timeZone`. With the computer on UTC, adding one
  working day to `2027-01-08T23:30Z` gives `2027-01-11T23:30Z` with Moment and Day.js, where it is
  still Friday, and `2027-01-10T23:30Z` here, where it is already Saturday in Stockholm.
- **Amounts are checked.** An amount must not be negative, `days` must be a whole number, and only
  `hours`, `minutes` and `days` are units. Use `subtract` to go back.
- **`null` is possible.** `add` and `subtract` return `null` when 366 days pass without an opening.

## moment-business-days

| moment-business-days               | biz-hours                                       |
| ---------------------------------- | ----------------------------------------------- |
| `m.businessAdd(n)`                 | `hours.add(at, { days: n })`                    |
| `m.businessSubtract(n)`            | `hours.subtract(at, { days: n })`               |
| `m.nextBusinessDay()`              | `hours.add(at, { days: 1 })`                    |
| `m.prevBusinessDay()`              | `hours.subtract(at, { days: 1 })`               |
| `a.businessDiff(b)`, `a` later     | `-hours.daysBetween(a, b)`                      |
| `a.businessDiff(b)`, `a` earlier   | `-hours.daysBetween(b, a)`                      |
| `a.businessDiff(b, true)`, earlier | `hours.daysBetween(b, a)`                       |
| `m.isBusinessDay()`                | `hours.on(at).ranges.length > 0`                |
| `m.businessDaysIntoMonth()`        | `hours.daysBetween(lastDayOfPreviousMonth, at)` |
| `workingWeekdays`                  | the days of `week`                              |
| `holidays`                         | `exceptions`                                    |

With `true` as the second argument and `a` later, the result is the same as without it.

Before:

```js
import moment from "moment-business-days";

moment.updateLocale("en", { holidays: ["2027-01-06"], holidayFormat: "YYYY-MM-DD" });

const ordered = moment("2027-01-04T10:00");
const delivery = ordered.businessAdd(3); // Friday 2027-01-08 10:00
const waited = delivery.businessDiff(ordered); // 3
```

After:

```js
import { openingHours } from "biz-hours";
import moment from "moment";

const day = ["09:00-17:00"];
const shop = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: day, tue: day, wed: day, thu: day, fri: day },
  exceptions: { "2027-01-06": [] },
});

const ordered = moment("2027-01-04T10:00");
const delivery = moment(shop.add(ordered.toDate(), { days: 3 })); // Friday 2027-01-08 10:00
const waited = -shop.daysBetween(delivery.toDate(), ordered.toDate()); // 3
```

Adding and subtracting whole days gave the same results, including from a closed day, over a
holiday and over a clock change.

Where results differ:

- `businessDiff` looks at the time of day. From Monday 09:00 to Tuesday 10:00 it gives 2, and from
  Monday 10:00 to Tuesday 09:00 it gives 1. `daysBetween` looks only at the dates.
- `daysBetween(a, b)` with `a` before `b` counts the later date and not the earlier one.
  `businessDiff` counts the earlier and not the later. From Saturday to Monday, `businessDiff` gives
  0 and `daysBetween(saturday, monday)` gives 1. The table above swaps the arguments so that the
  same dates are counted.
- `businessDaysIntoMonth` on Saturday 2027-05-01 gives 22, the count of April's last business day.
  The `daysBetween` line in the table gives 0.
- `nextBusinessDay` and `prevBusinessDay` change the moment you call them on. `add` and `subtract`
  return a new value.
- `nextBusinessDay` looks seven days ahead by default (`nextBusinessDayLimit`). With two weeks of
  holidays from 12 July, from Friday 9 July it gives Thursday 15 July, a holiday. `add` gives Monday
  26 July.
- A negative amount goes the other way there. Here it throws.
- A fraction is rounded there: `businessAdd(1.5)` adds 2 days. Here it throws.

No counterpart:

- `businessAdd(n, period)` with another period steps by that period and counts the steps that land
  on a business day. `businessAdd(8, "hours")` from Friday 16:00 gives Monday 00:00.
  `add(at, { hours: 8 })` means eight open hours, which gives Monday 16:00.
- `isHoliday`, and a `holiday` function on the locale. `hours.on(at).exception` says that a list in
  `exceptions` set the day's hours, which is also true of a day with short hours.
- `monthBusinessDays`, `monthNaturalDays`, `monthBusinessWeeks`, `monthNaturalWeeks` and
  `businessWeeksBetween`. Build the lists you need with `hours.on(date)`.

## dayjs-business-time

| dayjs-business-time                        | biz-hours                                    |
| ------------------------------------------ | -------------------------------------------- |
| `d.addBusinessDays(n)`                     | `hours.add(at, { days: n })`                 |
| `d.addBusinessHours(n)`                    | `hours.add(at, { hours: n })`                |
| `d.addBusinessMinutes(n)`                  | `hours.add(at, { minutes: n })`              |
| `d.addBusinessTime(n, unit)`               | `hours.add` with that unit                   |
| `d.subtractBusinessDays(n)` and the others | `hours.subtract`, in the same way            |
| `a.businessHoursDiff(b)`                   | `hours.between(a, b) / 3_600_000`            |
| `a.businessMinutesDiff(b)`                 | `hours.between(a, b) / 60_000`               |
| `a.businessDaysDiff(b)`                    | `hours.daysBetween(a, b)`                    |
| `a.businessTimeDiff(b, unit)`              | one of the three lines above                 |
| `d.isBusinessTime()`                       | `hours.isOpen(at)`                           |
| `d.isBusinessDay()`                        | `hours.on(at).ranges.length > 0`             |
| `d.nextBusinessTime()`                     | `hours.isOpen(at) ? at : hours.nextOpen(at)` |
| `d.nextBusinessDay()`                      | `hours.add(at, { days: 1 })`                 |
| `d.lastBusinessDay()`                      | `hours.subtract(at, { days: 1 })`            |
| `dayjs.setBusinessTime`                    | `week`                                       |
| `dayjs.setHolidays`                        | `exceptions`                                 |

Before:

```js
import dayjs from "dayjs";
import businessTime from "dayjs-business-time";

dayjs.extend(businessTime);
dayjs.setHolidays(["2027-01-06"]);

const received = dayjs("2027-01-05T15:00");
const deadline = received.addBusinessHours(8); // Thursday 2027-01-07 15:00
const spent = received.businessHoursDiff(deadline); // 8
```

After:

```js
import { openingHours } from "biz-hours";
import dayjs from "dayjs";

const day = ["09:00-17:00"];
const support = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: day, tue: day, wed: day, thu: day, fri: day },
  exceptions: { "2027-01-06": [] },
});

const received = dayjs("2027-01-05T15:00");
const deadline = dayjs(support.add(received.toDate(), { hours: 8 })); // Thursday 2027-01-07 15:00
const spent = support.between(received.toDate(), deadline.toDate()) / 3_600_000; // 8
```

Apart from the cases below, adding and subtracting days, hours and minutes gave the same results,
including from a closed day, up to exactly closing time, over a holiday and over clock changes. With
one or two ranges a day, minute and hour differences were the same too, negative ones included.

Where results differ:

- The closing time itself is business time there. At 17:00 `isBusinessTime` is `true` and
  `nextBusinessTime` gives 17:00. Here `isOpen` is `false` at 17:00, and the next opening is the
  following working day.
- `businessDaysDiff` first moves a start outside business time back to the previous business time,
  and such an end forward to the next one. From Friday 10:00 to Saturday 10:00 it gives 1, and
  `daysBetween` gives 0. From Monday 07:00 to Monday 20:00 it gives 2, and `daysBetween` gives 0.
- With three ranges a day, 09:00-12:00, 13:00-15:00 and 16:00-18:00, `businessHoursDiff` from 10:00
  to 17:00 on one day gives 3. `between` gives 5 hours.
- Adding 0 hours outside business time moves to the next business time. Here zero returns `at`.
- Seconds: one hour added to Monday 16:00:30 gives Tuesday 09:01:00 there and 09:00:30 here.
  `businessMinutesDiff` over 59 seconds gives 0, and `between` gives 59000 milliseconds.
- `addBusinessHours(-1)` goes back one hour. `addBusinessDays(-1)` and `addBusinessDays(1.5)` had
  not returned after 10 seconds in our test. Here a negative amount or a fraction of a day throws.

No counterpart:

- `lastBusinessTime`.
- `dayjs.getHolidays` and `dayjs.getBusinessTime`. Keep your own definition object.
- `isHoliday`. `hours.on(at).exception` says that a list in `exceptions` set the day's hours, which
  is also true of a day with short hours.

## luxon-business-days

| luxon-business-days                     | biz-hours                         |
| --------------------------------------- | --------------------------------- |
| `dt.plusBusiness()`                     | `hours.add(at, { days: 1 })`      |
| `dt.plusBusiness({ days: n })`          | `hours.add(at, { days: n })`      |
| `dt.minusBusiness({ days: n })`         | `hours.subtract(at, { days: n })` |
| `dt.plusBusiness({ days: -n })`         | `hours.subtract(at, { days: n })` |
| `dt.isBusinessDay() && !dt.isHoliday()` | `hours.on(at).ranges.length > 0`  |
| `setupBusiness({ businessDays })`       | the days of `week`                |
| `setupBusiness({ holidayMatchers })`    | dated `exceptions`                |

**Holidays are the main change.** Without `setupBusiness`, the plugin treats these days as holidays:
New Year's Day, Easter Day, Memorial Day, Independence Day, Labor Day, Thanksgiving Day and
Christmas Day. biz-hours has no holiday data, so list the ones you keep, for each year.

Before:

```js
import { DateTime } from "luxon-business-days"; // in plain Node ESM, use require

const shipped = DateTime.fromISO("2027-11-24T10:00");
const arrives = shipped.plusBusiness({ days: 2 }); // Monday 2027-11-29 10:00
```

After, with the plugin's default holidays of 2027 written out:

```js
import { openingHours } from "biz-hours";
import { DateTime } from "luxon";

const day = ["09:00-17:00"];
const warehouse = openingHours({
  timeZone: "Europe/Stockholm",
  week: { mon: day, tue: day, wed: day, thu: day, fri: day },
  exceptions: {
    "2027-01-01": [],
    "2027-03-28": [],
    "2027-05-31": [],
    "2027-07-04": [],
    "2027-09-06": [],
    "2027-11-25": [],
    "2027-12-25": [],
  },
});

const shipped = DateTime.fromISO("2027-11-24T10:00");
const arrives = DateTime.fromJSDate(warehouse.add(shipped.toJSDate(), { days: 2 })); // Monday 2027-11-29 10:00
```

With the same working days and holidays, adding and subtracting whole days gave the same results,
including from a closed day.

Where results differ:

- `isBusinessDay` looks only at the weekday, so it is `true` on a holiday. `on(date).ranges` is
  empty then.
- In the hour that happens twice when the clocks go back, the two can pick different ones. One
  business day back from Monday 2027-11-01 02:30 gives Sunday 02:30 at `+01:00` there, the second
  time, and at `+02:00` here, the first.
- The plugin counts in the zone of the `DateTime`, and biz-hours in the schedule's zone.
- A negative amount goes the other way there. Here it throws.
- A fraction is rounded there: `{ days: 1.5 }` adds 2 days. Here it throws.
- `plusBusiness({ weeks: 1 })` adds one business day, because only `days` is read. Here `weeks`
  throws.

No counterpart:

- Holiday matcher functions, the built-in `availableHolidayMatchers`, extra arguments to
  `isHoliday`, and `getEasterMonthAndDay`. Exceptions are dates, so work out moving holidays
  yourself and write them into the definition.
- `clearBusinessSetup`. There is no global setup to clear.

The plugin has no difference between dates and no hours. biz-hours has `daysBetween`, `between` and
`add` with hours and minutes, if you need them.
