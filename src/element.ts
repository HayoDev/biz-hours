/// <reference lib="dom" />
// Entry point `biz-hours/element`: the `<open-status>` tag, which shows the live status of a place.
// The label is in a shadow root, and the children of the tag are only read: a framework or a page
// script that wrote them must find them where it left them.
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
 * The `<open-status>` tag: shows the status of a place and keeps it current. The schedule is JSON in
 * the `hours` attribute, or in a `script[type="application/json"]` child; code can set the `hours`
 * property. The children are the fallback, shown while there is no status. Importing the module
 * registers the tag.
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
    "hours",
    "closing-soon",
    "opening-soon",
    "locale",
    ...Object.keys(PHRASES),
  ];

  /** What code set, unless that was text, which is kept in the attribute. */
  #hours: HoursInput | null = null;
  #connected = false;
  /** Stops the watch that is running. */
  #stop: (() => void) | undefined;
  /** Counts the starts and stops, so that a watch that was overtaken does nothing more. */
  #run = 0;
  #observer: MutationObserver | undefined;
  /** The label; `null` while the fallback is shown. */
  #label: string | null = null;
  /** What the last `statuschange` told, to not tell it again. */
  #told: string | null = null;
  /** The text of the script when it was last read. */
  #lastText: string | null = null;
  /** Whether something was logged since the last start. */
  #reported = false;
  /** The bad attribute values that have been logged. */
  readonly #refused = new Set<string>();

  /**
   * A definition, an `openingHours` object, or a definition as JSON text. Text is the same as the
   * `hours` attribute, and `null` removes that too, so that no hours from server HTML stay behind.
   */
  get hours(): ScheduleDefinition | OpeningHours | string | null {
    return this.#hours ?? this.getAttribute("hours");
  }

  set hours(value: ScheduleDefinition | OpeningHours | string | null) {
    const before = this.getAttribute("hours");
    this.#hours = typeof value === "string" ? null : (value ?? null);
    if (typeof value === "string") this.setAttribute("hours", value);
    else if (this.#hours === null) this.removeAttribute("hours");
    // A changed attribute has started the tag again already.
    if (this.getAttribute("hours") === before) this.#restart();
  }

  /** The text the tag shows, or `null` while it shows the fallback. */
  get label(): string | null {
    return this.#label;
  }

  connectedCallback(): void {
    // A property set before the tag was defined hides the accessor until it is set again.
    if (Object.hasOwn(this, "hours")) {
      const { hours } = this;
      delete (this as { hours?: unknown }).hours;
      this.hours = hours;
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

  // What was missing while the page loaded is now either there or worth saying.
  readonly #onLoaded = (): void => {
    if (!this.#stop && !this.#reported) this.#restart();
  };

  /** The place to watch; without a usable schedule, brings back the fallback and returns nothing. */
  #place(): OpeningHours | undefined {
    this.#lastText = this.#script()?.textContent ?? null;
    let hours: unknown = this.#hours;
    if (hours === null) {
      const attribute = this.getAttribute("hours");
      // A blank attribute, as an empty CMS field gives, counts as none.
      const text = attribute?.trim() ? attribute : this.#lastText;
      let problem =
        "no schedule: write it as JSON in the hours attribute, or set the hours property";
      if (text !== null) {
        try {
          hours = JSON.parse(text);
          problem = "";
        } catch (error) {
          problem = `the schedule is not valid JSON: ${(error as Error).message}`;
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

  /** Shows the label; the children are not drawn while the shadow root has no slot for them. */
  #show(text: string): void {
    this.#label = text;
    (this.shadowRoot ?? this.attachShadow({ mode: "open" })).textContent = text;
  }

  /** Shows the children in place of the label. */
  #restore(): void {
    this.shadowRoot?.replaceChildren(document.createElement("slot"));
    this.#label = null;
    this.#told = null;
    this.removeAttribute("state");
  }

  readonly #onMutation = (): void => {
    if ((this.#script()?.textContent ?? null) !== this.#lastText) this.#restart();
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
