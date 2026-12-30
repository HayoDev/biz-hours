/// <reference lib="dom" />
// Entry point `biz-hours/element`: the `<open-status>` tag, which writes the live status of a
// place into its own children.
import type { HoursInput, OpenStatus } from "./open-status";
import { validate } from "./parse";
import { openingHours } from "./schedule";
import { type StatusTextOptions, type StatusWords, statusText } from "./status-text";
import type { OpeningHours, ScheduleDefinition } from "./types";
import { watchStatus } from "./watch-status";

/**
 * The `detail` of the `statuschange` event of an `<open-status>` tag.
 *
 * @example
 * import "biz-hours/element";
 *
 * document.addEventListener("statuschange", (event) => {
 *   const { status, label } = event.detail;
 *   console.log(status.state, label);
 * });
 */
export interface StatusChangeDetail {
  status: OpenStatus;
  /** The text the tag shows. */
  label: string;
}

/** The attribute of each phrase of the label. */
const PHRASES: Record<string, keyof StatusWords> = {
  "text-open": "open",
  "text-closing-soon": "closingSoon",
  "text-closed": "closed",
  "text-opening-soon": "openingSoon",
  "text-always-open": "alwaysOpen",
  "text-closed-until-further-notice": "closedUntilFurtherNotice",
};

const SCRIPT = 'script[type="application/json"]';

// A server has no `HTMLElement`, and importing this module there must not throw.
const Base: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;

/**
 * The `<open-status>` tag: shows the status of a place and keeps it current. The schedule is the
 * `hours` property, or else JSON in a `script[type="application/json"]` child. Its other children
 * are the fallback, shown while there is no status. Importing the module registers the tag.
 *
 * @example
 * import "biz-hours/element";
 *
 * const tag = document.createElement("open-status");
 * tag.setAttribute("closing-soon", "30");
 * tag.hours = { timeZone: "Europe/Stockholm", week: { mon: ["09:00-18:00"] } };
 * document.body.append(tag);
 */
export class OpenStatusElement extends Base {
  static readonly observedAttributes: readonly string[] = [
    "closing-soon",
    "opening-soon",
    "locale",
    ...Object.keys(PHRASES),
  ];

  #hours: HoursInput | null = null;
  #connected = false;
  /** Stops the watch that is running. */
  #stop: (() => void) | undefined;
  /** Counts the starts and stops, so that a watch that was overtaken does nothing more. */
  #run = 0;
  #observer: MutationObserver | undefined;
  /** The one text node of the label; it is a child only while a status is shown. */
  #label: Text | undefined;
  /** What was last written to the label; `null` while no status is shown. */
  #shownText: string | null = null;
  /** What the last `statuschange` told, to not tell it again. */
  #told: string | null = null;
  /** The children taken out of the document while a status is shown. */
  #fallback: ChildNode[] = [];
  /** How often other content was undone for this status; without a limit that may not end. */
  #undos = 0;
  /** The text of the script when it was last read. */
  #lastText: string | null = null;
  /** Whether something was logged since the last start. */
  #reported = false;
  /** The bad attribute values that have been logged. */
  readonly #refused = new Set<string>();

  /** A definition, an `openingHours` object, or `null` to go back to the JSON child. */
  get hours(): ScheduleDefinition | OpeningHours | null {
    return this.#hours;
  }

  set hours(value: ScheduleDefinition | OpeningHours | null) {
    this.#hours = value ?? null;
    this.#restart();
  }

  connectedCallback(): void {
    // A property set before the tag was defined hides the accessor until it is set again.
    if (Object.hasOwn(this, "hours")) {
      const { hours } = this;
      delete (this as { hours?: unknown }).hours;
      this.#hours = hours ?? null;
    }
    this.#connected = true;
    this.#told = null;
    this.#observer = new MutationObserver(this.#onMutation);
    this.#observer.observe(this, { childList: true, characterData: true, subtree: true });
    // While the page loads, the children may not all be there yet.
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", this.#onLoaded);
    }
    this.#restart();
  }

  disconnectedCallback(): void {
    this.#connected = false;
    this.#observer?.disconnect();
    document.removeEventListener("DOMContentLoaded", this.#onLoaded);
    this.#halt();
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (before !== after) this.#restart();
  }

  /** The child that holds the schedule. */
  #script(): Element | undefined {
    return Array.from(this.children).find((child) => child.matches(SCRIPT));
  }

  /** Stops the watch, and makes one that is starting do nothing. */
  #halt(): void {
    this.#run += 1;
    this.#stop?.();
    this.#stop = undefined;
  }

  /** Reads the schedule and the attributes again, and watches anew. */
  readonly #restart = (): void => {
    if (!this.#connected) return;
    this.#halt();
    this.#undos = 0;
    this.#reported = false;
    const place = this.#place();
    if (!place) return;
    const run = this.#run;
    const locale = this.getAttribute("locale") || undefined;
    const words: Partial<StatusWords> = {};
    for (const [name, key] of Object.entries(PHRASES)) {
      const phrase = this.getAttribute(name);
      if (phrase !== null) words[key] = phrase;
    }
    try {
      const stop = watchStatus(
        place,
        { closingSoon: this.#soon("closing-soon"), openingSoon: this.#soon("opening-soon") },
        (status) => {
          if (run !== this.#run) return;
          this.#undos = 0;
          const label = statusText(status, { locale, words } as StatusTextOptions);
          this.#show(label);
          this.setAttribute("state", status.state);
          // A listener may set the same hours again, which would otherwise go round for ever.
          const told = `${status.state} ${status.nextUpdate?.getTime()} ${label}`;
          if (told === this.#told) return;
          this.#told = told;
          const detail: StatusChangeDetail = { status, label };
          this.dispatchEvent(new CustomEvent("statuschange", { bubbles: true, detail }));
        },
      );
      // A listener of the event may have started another watch, or removed the tag.
      if (run === this.#run) this.#stop = stop;
      else stop();
    } catch (error) {
      this.#restore();
      // A `RangeError` here is `Intl` refusing the language tag.
      this.#log(
        error instanceof RangeError && locale
          ? `locale="${locale}" is not a language tag; write one with hyphens, such as ` +
              `"sv-SE", or remove the attribute`
          : (error as Error).message,
      );
    }
  };

  // What was missing while the page loaded is now either there or worth saying. A label that is
  // shown is written once more, as the limit may have been reached before all the fallback came.
  readonly #onLoaded = (): void => {
    if (!this.#stop && !this.#reported) this.#restart();
    else if (this.#shownText !== null) {
      this.#undos = 0;
      this.#show(this.#shownText);
    }
  };

  /** The place to watch; without a usable schedule, brings back the fallback and returns nothing. */
  #place(): OpeningHours | undefined {
    const text = this.#script()?.textContent ?? null;
    this.#lastText = text;
    let hours: unknown = this.#hours;
    if (hours === null) {
      let problem =
        'no schedule: add a <script type="application/json"> child or set the hours property';
      if (text !== null) {
        try {
          hours = JSON.parse(text);
          problem = "";
        } catch (error) {
          problem = `the script is not valid JSON, write the schedule as JSON: ${
            (error as Error).message
          }`;
        }
      }
      if (problem) {
        this.#restore();
        // While the page loads the script may be only half there.
        if (document.readyState === "loading") return;
        if (text !== null) this.#log(problem);
        else this.#logIfStillMissing(problem);
        return;
      }
    }
    if (typeof (hours as Partial<OpeningHours> | null)?.isOpen === "function") {
      return hours as OpeningHours;
    }
    const issues = validate(hours);
    if (issues.length === 0) return openingHours(hours as ScheduleDefinition);
    this.#restore();
    for (const { path, message } of issues) this.#log(path ? `${path}: ${message}` : message);
    return;
  }

  /** Logs a missing schedule, unless one is set or added right after the tag. */
  #logIfStillMissing(problem: string): void {
    const run = this.#run;
    queueMicrotask(() => {
      if (run === this.#run && !this.#script()) this.#log(problem);
    });
  }

  /** A soon attribute as a duration; a value that is none counts as absent. */
  #soon(name: "closing-soon" | "opening-soon"): { minutes: number } | undefined {
    const value = this.getAttribute(name);
    if (value === null) return;
    // `Number` reads blank text as 0.
    const minutes = value.trim() === "" ? Number.NaN : Number(value);
    if (Number.isFinite(minutes) && minutes >= 0) return { minutes };
    const written = `${name}="${value}"`;
    if (!this.#refused.has(written)) {
      this.#refused.add(written);
      this.#log(`${written} is not a number of minutes; use 0 or more, such as ${name}="30"`);
    }
    return;
  }

  /** Writes a problem to the console, naming the tag. */
  #log(message: string): void {
    this.#reported = true;
    console.error(`<${this.localName}>: ${message}`);
  }

  /** Takes every child but the script and the label out of the document, and keeps it. */
  #hideFallback(): void {
    const script = this.#script();
    for (const child of Array.from(this.childNodes)) {
      if (child === script || child === this.#label) continue;
      this.#fallback.push(child);
      child.remove();
    }
  }

  /** Forgets the kept fallback if page code has since written other content to the tag. */
  #dropReplaced(): void {
    const label = this.#label;
    if (!label || this.#shownText === null) return;
    if (label.parentNode !== this) {
      this.#fallback = [];
    } else if (label.data !== this.#shownText) {
      // The label itself was written to, so that text is the fallback now.
      this.#fallback = [document.createTextNode(label.data)];
    }
  }

  /** Writes the label in place of the fallback. */
  #show(text: string): void {
    this.#dropReplaced();
    this.#label ??= document.createTextNode("");
    this.#label.data = text;
    this.#shownText = text;
    this.#hideFallback();
    // First, as a parser still adding text to the tag would add it to a label that came last.
    if (this.#label.parentNode !== this) this.prepend(this.#label);
  }

  /** Brings the fallback back in place of the label. */
  #restore(): void {
    this.#dropReplaced();
    this.#label?.remove();
    this.append(...this.#fallback);
    this.#fallback = [];
    this.#shownText = null;
    this.#told = null;
    this.removeAttribute("state");
  }

  // The tag's own writes leave the script and the label as they were last written, and add no other
  // child, so they end here without another write. Another script may answer each write with its
  // own, as page translators can, so what it did is undone once and then left until the next status.
  // While the page loads the fallback may arrive in pieces, so the limit is higher then.
  readonly #onMutation = (): void => {
    const text = this.#script()?.textContent ?? null;
    if (text !== this.#lastText) this.#restart();
    else if (this.#shownText === null) return;
    else if (this.#undos >= (document.readyState === "loading" ? 20 : 1)) return;
    else if (this.#label?.parentNode !== this || this.#label.data !== this.#shownText) {
      this.#undos += 1;
      this.#show(this.#shownText);
    } else {
      const kept = this.#fallback.length;
      this.#hideFallback();
      if (this.#fallback.length > kept) this.#undos += 1;
    }
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "open-status": OpenStatusElement;
  }
  // Elements, `document` and `window` all take their event types from this one.
  interface GlobalEventHandlersEventMap {
    statuschange: CustomEvent<StatusChangeDetail>;
  }
}

if (typeof HTMLElement !== "undefined" && !customElements.get("open-status")) {
  customElements.define("open-status", OpenStatusElement);
}
