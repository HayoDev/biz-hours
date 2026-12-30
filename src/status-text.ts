// A status as a label: the words, and the time and day as `Intl` writes them.
import { dayNumber, MS_PER_DAY } from "./calendar";
import type { OpenStatus } from "./open-status";
import { toLocal } from "./timezone";

/**
 * One label: a template with `{time}` and `{day}`, or a function of the two.
 *
 * @example
 * import type { StatusPhrase } from "biz-hours/status";
 *
 * const open: StatusPhrase = "Open until {time}";
 * const closed: StatusPhrase = ({ day, time }) => `Back ${day || "today"} at ${time}`;
 */
export type StatusPhrase = string | ((parts: { time: string; day: string }) => string);

/**
 * The labels of every status `statusText` can write.
 *
 * @example
 * import type { StatusWords } from "biz-hours/status";
 *
 * const swedish: StatusWords = {
 *   open: "Öppet · stänger {day} {time}",
 *   closingSoon: "Stänger snart · {time}",
 *   closed: "Stängt · öppnar {day} {time}",
 *   openingSoon: "Öppnar snart · {time}",
 *   alwaysOpen: "Öppet dygnet runt",
 *   closedUntilFurtherNotice: "Stängt",
 * };
 */
export interface StatusWords {
  /** Open, with a closing ahead. */
  open: StatusPhrase;
  closingSoon: StatusPhrase;
  /** Closed, with an opening ahead. */
  closed: StatusPhrase;
  openingSoon: StatusPhrase;
  /** Open, with no closing ahead. */
  alwaysOpen: StatusPhrase;
  /** Closed, with no opening ahead. */
  closedUntilFurtherNotice: StatusPhrase;
}

/**
 * The options of `statusText`. English is built in; any other language takes all the words.
 *
 * @example
 * import type { StatusTextOptions } from "biz-hours/status";
 *
 * const british: StatusTextOptions = { locale: "en-GB", words: { open: "Open till {time}" } };
 */
export type StatusTextOptions =
  | { locale?: "en" | `en-${string}`; words?: Partial<StatusWords> }
  | { locale: string | readonly string[]; words: StatusWords };

const ENGLISH: StatusWords = {
  open: "Open · closes {day} at {time}",
  closingSoon: "Closing soon · {time}",
  closed: "Closed · opens {day} at {time}",
  openingSoon: "Opening soon · {time}",
  alwaysOpen: "Open 24 hours",
  closedUntilFurtherNotice: "Closed",
};

/** The words to use for a language; throws `TypeError` if it is not English and lacks some. */
function wordsFor(locale: string, words: Partial<StatusWords> = {}): StatusWords {
  const keys = Object.keys(ENGLISH) as (keyof StatusWords)[];
  if (new Intl.Locale(locale).language !== "en") {
    const missing = keys.filter((key) => words[key] === undefined);
    if (missing.length > 0) {
      throw new TypeError(
        `The built-in words are English: for the locale "${locale}" pass words with all six ` +
          `phrases; missing: ${missing.join(", ")}`,
      );
    }
  }
  return Object.fromEntries(
    keys.map((key) => [key, words[key] ?? ENGLISH[key]]),
  ) as unknown as StatusWords;
}

/** The time of the change, and its day if that needs saying, both on the clock of the place. */
function partsOf(status: OpenStatus, locales: string[]): { time: string; day: string } {
  const { change, at, timeZone } = status;
  if (!change) return { time: "", day: "" };
  const write = (options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(locales, { ...options, timeZone }).format(change.at);
  const dateOf = (moment: Date): number => {
    const { year, month, day } = toLocal(moment.getTime(), timeZone);
    return dayNumber(year, month, day);
  };
  const days = dateOf(change.at) - dateOf(at);
  // Not `hour: "numeric"`, which drops the leading zero that sv-SE and others write.
  const time = write({ timeStyle: "short" });
  // "Closes at 2:00 AM" needs no day, though that is tomorrow.
  const soonEnough = change.type === "closes" && change.at.getTime() - at.getTime() <= MS_PER_DAY;
  let day: string;
  if (days === 0 || soonEnough) day = "";
  else if (days === 1) {
    day = new Intl.RelativeTimeFormat(locales, { numeric: "auto" }).format(1, "day");
  } else if (days < 7) day = write({ weekday: "long" });
  else day = write({ month: "long", day: "numeric" });
  return { time, day };
}

/** The label that fits a status. */
function keyOf({ state, change }: OpenStatus): keyof StatusWords {
  if (state === "closing-soon") return "closingSoon";
  if (state === "opening-soon") return "openingSoon";
  if (change) return state;
  return state === "open" ? "alwaysOpen" : "closedUntilFurtherNotice";
}

/**
 * The label of a status, such as `Open · closes at 6:00 PM`, with times in the zone of the place.
 * The language is that of `locale` (`en` if left out), and for any but English `words` must hold
 * all six phrases; throws `TypeError` otherwise.
 *
 * @example
 * import { openStatus, statusText } from "biz-hours/status";
 *
 * const status = openStatus(
 *   { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } },
 *   { at: new Date("2027-01-04T10:00+01:00") },
 * );
 * statusText(status); // "Open · closes at 6:00 PM"
 */
export function statusText(status: OpenStatus, options: StatusTextOptions = {}): string {
  const { locale = "en" } = options;
  const given = typeof locale === "string" ? [locale] : [...locale];
  // With an empty list `Intl` would take the visitor's locale.
  const locales = given.length > 0 ? given : ["en"];
  const phrase = wordsFor(locales[0] as string, options.words)[keyOf(status)];
  const parts = partsOf(status, locales);
  if (typeof phrase === "function") return phrase(parts);
  return phrase
    .replace(/\{(time|day)\}/g, (_, name: "time" | "day") => parts[name])
    .replace(/ {2,}/g, " ")
    .trim();
}
