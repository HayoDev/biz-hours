import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenStatusElement, type StatusChangeDetail } from "../../src/element";
import { openingHours } from "../../src/schedule";
import type { ScheduleDefinition } from "../../src/types";
import { bikeShopDef, STOCKHOLM } from "../fixtures";

const OPEN = "Open · closes at 6:00 PM";
const FALLBACK = "Opening hours: Monday to Friday 09:00–18:00";
const SWEDISH = {
  "text-open": "Öppet · stänger {day} {time}",
  "text-closing-soon": "Stänger snart · {time}",
  "text-closed": "Stängt · öppnar {day} {time}",
  "text-opening-soon": "Öppnar snart · {time}",
  "text-always-open": "Öppet dygnet runt",
  "text-closed-until-further-notice": "Stängt",
};
const NEVER_OPEN = { timeZone: STOCKHOLM, week: {} };

type Attributes = Record<string, string>;

const scriptOf = (def: unknown): string =>
  `<script type="application/json">${JSON.stringify(def)}</script>`;

/** A tag in the page, holding `inner` if given. */
function mount(inner = "", attributes: Attributes = {}, tag = "open-status"): OpenStatusElement {
  const el = document.createElement(tag) as OpenStatusElement;
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.innerHTML = inner;
  document.body.append(el);
  return el;
}

/** The example of the design, written as a page would have it. */
function spec(attributes: Attributes = {}, def: unknown = bikeShopDef): OpenStatusElement {
  const written = Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("");
  document.body.innerHTML = `<open-status${written}>
  ${scriptOf(def)}
  ${FALLBACK}
</open-status>`;
  return document.body.querySelector("open-status") as OpenStatusElement;
}

/** The text of the tag, without its schedule. */
const shown = (el: Element): string =>
  [...el.childNodes]
    .filter((node) => node.nodeName !== "SCRIPT")
    .map((node) => node.textContent)
    .join("")
    .trim();

const scriptIn = (el: Element): HTMLScriptElement =>
  el.querySelector("script") as HTMLScriptElement;

/** Lets the observer of a tag run. */
const observed = (): Promise<void> => Promise.resolve();

function advanceTo(iso: string): void {
  vi.advanceTimersByTime(Date.parse(iso) - Date.now());
}

const logged = () => vi.mocked(console.error).mock.calls.map(([message]) => String(message));

function loading(): () => void {
  Object.defineProperty(document, "readyState", { configurable: true, get: () => "loading" });
  return () => {
    Reflect.deleteProperty(document, "readyState");
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2027-01-04T10:00+01:00");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "readyState");
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("<open-status>", () => {
  it("shows the status of the JSON child in place of the fallback", () => {
    const el = spec();
    expect(shown(el)).toBe(OPEN);
    // What the visitor sees, which is what `innerText` gives and `textContent` does not.
    // biome-ignore lint/performance/useDomNodeTextContent: the text the visitor sees is meant
    expect(el.innerText).toBe(OPEN);
    expect(el.getAttribute("state")).toBe("open");
    expect(scriptIn(el)).not.toBeNull();
    expect(el.childNodes).toHaveLength(2);
    expect(el.textContent).not.toContain(FALLBACK);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("updates itself", () => {
    const el = spec();
    advanceTo("2027-01-04T18:00+01:00");
    expect(shown(el)).toBe("Closed · opens tomorrow at 9:00 AM");
    expect(el.getAttribute("state")).toBe("closed");
  });

  it("tells of each status with an event that bubbles", () => {
    const listener = vi.fn<(event: CustomEvent<StatusChangeDetail>) => void>();
    document.body.addEventListener("statuschange", listener);
    const el = spec();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.lastCall?.[0].detail.label).toBe(shown(el));
    expect(listener.mock.lastCall?.[0].detail.status.state).toBe("open");
    advanceTo("2027-01-04T18:00+01:00");
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.lastCall?.[0].detail.status.state).toBe("closed");
    document.body.removeEventListener("statuschange", listener);
  });

  it("takes closing-soon in minutes, and drops it with the attribute", () => {
    vi.setSystemTime("2027-01-04T17:45+01:00");
    const el = spec({ "closing-soon": "30" });
    expect(shown(el)).toBe("Closing soon · 6:00 PM");
    expect(el.getAttribute("state")).toBe("closing-soon");
    el.removeAttribute("closing-soon");
    expect(shown(el)).toBe(OPEN);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("takes opening-soon in minutes", () => {
    vi.setSystemTime("2027-01-04T08:45+01:00");
    const el = spec({ "opening-soon": "30" });
    expect(shown(el)).toBe("Opening soon · 9:00 AM");
    expect(el.getAttribute("state")).toBe("opening-soon");
  });

  it("takes a definition as the hours property", () => {
    const el = mount();
    el.hours = bikeShopDef;
    expect(shown(el)).toBe(OPEN);
    expect(el.hours).toBe(bikeShopDef);
  });

  it("takes an openingHours object as the hours property", () => {
    const el = mount(FALLBACK);
    el.hours = openingHours(bikeShopDef);
    expect(shown(el)).toBe(OPEN);
  });

  it("reads a definition again when it is set again", () => {
    const mon = ["09:00-18:00"];
    const def = { timeZone: STOCKHOLM, week: { mon } } as ScheduleDefinition;
    const el = mount();
    el.hours = def;
    mon[0] = "09:00-19:00";
    el.hours = def;
    expect(shown(el)).toBe("Open · closes at 7:00 PM");
  });

  it("takes a property set before the tag was defined", () => {
    const el = document.createElement("late-status") as OpenStatusElement;
    el.hours = bikeShopDef;
    document.body.append(el);
    customElements.define("late-status", class extends OpenStatusElement {});
    expect(shown(el)).toBe(OPEN);
    el.hours = NEVER_OPEN;
    expect(shown(el)).toBe("Closed");
  });

  it("puts the hours property before the JSON child, until it is null", () => {
    const el = mount(scriptOf(NEVER_OPEN));
    el.hours = bikeShopDef;
    expect(shown(el)).toBe(OPEN);
    el.hours = null;
    expect(shown(el)).toBe("Closed");
  });

  it("reads the script again when its text changes", async () => {
    const el = spec();
    scriptIn(el).textContent = JSON.stringify(NEVER_OPEN);
    await observed();
    expect(shown(el)).toBe("Closed");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("does not start again for its own writes or for other children", async () => {
    const listener = vi.fn();
    const el = mount();
    el.addEventListener("statuschange", listener);
    el.innerHTML = scriptOf(bikeShopDef);
    await observed();
    await observed();
    el.append("Added later");
    await observed();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(shown(el)).toBe(OPEN);
    scriptIn(el).textContent = "{";
    await observed();
    expect(shown(el)).toBe("Added later");
  });

  it("writes in the language of locale, with the words of the text attributes", () => {
    const el = spec({ locale: "sv-SE", ...SWEDISH });
    expect(shown(el)).toBe("Öppet · stänger 18:00");
  });

  it("keeps the fallback when a phrase is missing", () => {
    const el = spec({ locale: "sv-SE", "text-open": SWEDISH["text-open"] });
    expect(shown(el)).toBe(FALLBACK);
    expect(el.hasAttribute("state")).toBe(false);
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain("words");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the fallback for a locale that is no language tag, and says how to write one", () => {
    const el = spec({ locale: "sv_SE", ...SWEDISH });
    expect(shown(el)).toBe(FALLBACK);
    expect(el.hasAttribute("state")).toBe(false);
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain('locale="sv_SE"');
    expect(logged()[0]).toContain('"sv-SE"');
    expect(vi.getTimerCount()).toBe(0);
    el.setAttribute("locale", "sv-SE");
    expect(shown(el)).toBe("Öppet · stänger 18:00");
  });

  it.each(["abc", "-5", "", "Infinity"])(
    'counts closing-soon="%s" as absent, and says so once',
    (value) => {
      vi.setSystemTime("2027-01-04T17:45+01:00");
      const el = spec({ "closing-soon": value });
      expect(shown(el)).toBe(OPEN);
      el.setAttribute("locale", "en-US");
      expect(logged()).toHaveLength(1);
      expect(logged()[0]).toContain(`closing-soon="${value}"`);
    },
  );

  it("keeps the fallback for a broken schedule, and says where it is broken", () => {
    const el = spec({}, { timeZone: STOCKHOLM, week: { mon: ["9-5"] } });
    expect(shown(el)).toBe(FALLBACK);
    expect(el.hasAttribute("state")).toBe(false);
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain("week.mon[0]");
  });

  it("says so for a broken definition set as a property", () => {
    const el = mount(FALLBACK);
    el.hours = { timeZone: STOCKHOLM, week: { mon: ["9-5"] } } as never;
    expect(shown(el)).toBe(FALLBACK);
    expect(logged().join()).toContain("week.mon[0]");
  });

  it("brings the fallback back when a good schedule turns bad", async () => {
    const el = spec();
    expect(shown(el)).toBe(OPEN);
    scriptIn(el).textContent = "{ not JSON";
    await observed();
    expect(shown(el)).toBe(FALLBACK);
    expect(el.hasAttribute("state")).toBe(false);
    expect(logged()[0]).toContain("JSON");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits for children that arrive late while the page loads", async () => {
    loading();
    const el = mount();
    const script = document.createElement("script");
    script.type = "application/json";
    el.append(script);
    script.append('{ "timeZone": ');
    await observed();
    script.textContent = JSON.stringify(bikeShopDef);
    await observed();
    expect(shown(el)).toBe(OPEN);
    el.append(FALLBACK);
    await observed();
    expect(shown(el)).toBe(OPEN);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("reads again when the page has loaded, and only then says what is missing", async () => {
    const loaded = loading();
    const el = mount(FALLBACK);
    expect(console.error).not.toHaveBeenCalled();
    loaded();
    document.dispatchEvent(new Event("DOMContentLoaded"));
    await observed();
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain('<script type="application/json">');
    expect(shown(el)).toBe(FALLBACK);
  });

  it("says nothing of a missing schedule that is set right after mounting", async () => {
    const el = mount(FALLBACK);
    el.hours = bikeShopDef;
    const other = mount(FALLBACK);
    other.insertAdjacentHTML("afterbegin", scriptOf(bikeShopDef));
    await observed();
    expect(shown(el)).toBe(OPEN);
    expect(shown(other)).toBe(OPEN);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("says once that there is no schedule, and nothing of a tag that is gone", async () => {
    const el = mount(FALLBACK);
    el.setAttribute("locale", "en-GB");
    mount(FALLBACK).remove();
    await observed();
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain("no schedule");
  });

  it("does not repeat the event when nothing it tells has changed", async () => {
    const listener = vi.fn();
    const el = mount(FALLBACK);
    el.addEventListener("statuschange", listener);
    el.hours = bikeShopDef;
    el.hours = { ...bikeShopDef };
    el.setAttribute("locale", "en-US");
    expect(shown(el)).toBe(OPEN);
    expect(listener).toHaveBeenCalledTimes(1);
    el.setAttribute("text-open", "Open now");
    expect(listener).toHaveBeenCalledTimes(2);
    el.remove();
    document.body.append(el);
    expect(listener).toHaveBeenCalledTimes(3);
    el.hours = { timeZone: STOCKHOLM, week: { mon: ["9-5"] } } as never;
    el.hours = bikeShopDef;
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("lets a listener set equal hours again without going round", () => {
    const el = mount();
    let calls = 0;
    el.addEventListener("statuschange", () => {
      calls += 1;
      if (calls < 10) el.hours = { ...bikeShopDef };
    });
    el.hours = { ...bikeShopDef };
    expect(calls).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  describe("when page code rewrites its content", () => {
    const NEW = "New fallback";

    /** The tag shows the status again, and a broken schedule brings back only the new fallback. */
    async function expectKept(el: OpenStatusElement, listener: () => void): Promise<void> {
      await observed();
      expect(shown(el)).toBe(OPEN);
      expect(el.getAttribute("state")).toBe("open");
      expect(listener).not.toHaveBeenCalled();
      el.hours = { timeZone: STOCKHOLM, week: { mon: ["9-5"] } } as never;
      expect(shown(el)).toBe(NEW);
    }

    function listen(el: Element) {
      const listener = vi.fn();
      el.addEventListener("statuschange", listener);
      return listener;
    }

    it("shows the status again after innerHTML with the same schedule", async () => {
      const el = spec();
      const listener = listen(el);
      el.innerHTML = `${scriptOf(bikeShopDef)}${NEW}`;
      await expectKept(el, listener);
    });

    it("shows the status again after textContent", async () => {
      const el = mount(FALLBACK);
      el.hours = bikeShopDef;
      const listener = listen(el);
      el.textContent = NEW;
      await expectKept(el, listener);
    });

    it("shows the status again after its text node is written to", async () => {
      const el = mount(FALLBACK);
      el.hours = bikeShopDef;
      const listener = listen(el);
      (el.firstChild as Text).nodeValue = NEW;
      await expectKept(el, listener);
    });

    it("drops the old fallback when the new schedule is broken", async () => {
      const el = spec();
      el.innerHTML = `<script type="application/json">{</script>${NEW}`;
      await observed();
      expect(shown(el)).toBe(NEW);
      expect(el.hasAttribute("state")).toBe(false);
    });

    it("drops the old fallback when the content is replaced while disconnected", () => {
      const el = spec();
      el.remove();
      el.innerHTML = `${scriptOf(bikeShopDef)}${NEW}`;
      document.body.append(el);
      expect(shown(el)).toBe(OPEN);
      scriptIn(el).textContent = "{";
      el.remove();
      document.body.append(el);
      expect(shown(el)).toBe(NEW);
    });
  });

  it("says once what is wrong with a schedule that arrives while the page loads", async () => {
    const loaded = loading();
    const el = mount();
    el.innerHTML = scriptOf({ timeZone: STOCKHOLM, week: { mon: ["9-5"] } });
    await observed();
    loaded();
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(logged()).toHaveLength(1);
  });

  describe("when another script answers every rewrite", () => {
    /** Ends the other script, so that a tag that never gives up fails the test and does not hang. */
    const LIMIT = 500;

    /** Runs `act` after every change in the tag, as a page translator does; returns the count. */
    function compete(el: Element, act: () => void) {
      const count = { runs: 0, stop: () => observer.disconnect() };
      const observer = new MutationObserver(() => {
        if (count.runs === LIMIT) return;
        count.runs += 1;
        act();
      });
      observer.observe(el, { childList: true, characterData: true, subtree: true });
      return count;
    }

    /** Resolves only once the page gets to run its next task. */
    const nextTask = (): Promise<void> =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(null);
      });

    /** Puts every bare text of the tag in a `<font>`, as page translators do. */
    function wrap(el: Element): void {
      for (const node of Array.from(el.childNodes)) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        const font = document.createElement("font");
        node.replaceWith(font);
        font.append(node);
      }
    }

    it.each<[string, (el: Element) => void]>([
      ["wraps its text", wrap],
      [
        "writes to its text",
        (el) => {
          const label = el.firstChild as Text;
          if (label.data !== "Translated") label.data = "Translated";
        },
      ],
      [
        "adds its own beside it",
        (el) => {
          if (el.lastChild?.nodeName !== "FONT") el.append(document.createElement("font"));
        },
      ],
    ])("gives up on a label when the other %s", async (_what, act) => {
      const el = spec();
      await observed();
      const other = compete(el, () => act(el));
      el.append(" ");
      await nextTask();
      expect(other.runs).toBeLessThan(5);
      other.stop();
    });

    const addBeside = (el: Element): void => {
      if (el.lastChild?.nodeName !== "FONT") el.append(document.createElement("font"));
    };

    it("gives up also while the page loads, and hides the fallback once it has", async () => {
      const loaded = loading();
      const el = spec();
      await observed();
      const other = compete(el, () => addBeside(el));
      el.append(" ");
      await nextTask();
      expect(other.runs).toBeLessThan(50);
      other.stop();
      el.append(FALLBACK);
      await observed();
      loaded();
      document.dispatchEvent(new Event("DOMContentLoaded"));
      await observed();
      expect(shown(el)).toBe(OPEN);
    });

    it("tries once more with each new status", async () => {
      const el = spec();
      const other = compete(el, () => wrap(el));
      el.append(" ");
      await nextTask();
      const before = other.runs;
      advanceTo("2027-01-04T18:00+01:00");
      await nextTask();
      expect(shown(el)).toBe("Closed · opens tomorrow at 9:00 AM");
      expect(other.runs).toBeGreaterThan(before);
      expect(other.runs - before).toBeLessThan(5);
      other.stop();
    });
  });

  it("hides each piece of fallback that arrives while the page loads", async () => {
    loading();
    const el = spec();
    for (const piece of ["Opening hours: ", "Monday to Friday"]) {
      el.append(piece);
      await observed();
      expect(shown(el)).toBe(OPEN);
    }
  });

  it("hides fallback that arrives after the label was rewritten while the page loads", async () => {
    loading();
    const el = spec();
    await observed();
    (el.firstChild as Text).data = "Translated";
    await observed();
    el.append(FALLBACK);
    await observed();
    expect(shown(el)).toBe(OPEN);
  });

  it("writes its label again for a rewrite after a load that came in pieces", async () => {
    const loaded = loading();
    const el = spec();
    await observed();
    el.append(FALLBACK);
    await observed();
    loaded();
    document.dispatchEvent(new Event("DOMContentLoaded"));
    await observed();
    el.innerHTML = `${scriptOf(bikeShopDef)}Rewritten`;
    await observed();
    expect(shown(el)).toBe(OPEN);
  });

  it("stops when removed, and starts again when put back", () => {
    const el = spec();
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(24 * 3_600_000);
    expect(shown(el)).toBe(OPEN);
    vi.setSystemTime("2027-01-05T19:00+01:00");
    document.body.append(el);
    expect(shown(el)).toBe("Closed · opens tomorrow at 9:00 AM");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("can be changed from inside a listener of its own event", () => {
    const el = mount();
    el.addEventListener("statuschange", () => el.setAttribute("closing-soon", "30"), {
      once: true,
    });
    el.hours = bikeShopDef;
    expect(vi.getTimerCount()).toBe(1);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows each tag the status of its own zone", () => {
    const stockholm = mount(scriptOf(bikeShopDef));
    const newYork = mount(scriptOf({ ...bikeShopDef, timeZone: "America/New_York" }));
    expect(shown(stockholm)).toBe(OPEN);
    expect(shown(newYork)).toBe("Closed · opens at 9:00 AM");
  });

  it("adds no shadow root, role or live region", () => {
    const el = spec();
    expect(el.shadowRoot).toBeNull();
    expect(el.getAttribute("role")).toBeNull();
    expect(el.getAttribute("aria-live")).toBeNull();
    expect(el.getAttribute("style")).toBeNull();
  });

  it("works under another name", () => {
    customElements.define("shop-status", class extends OpenStatusElement {});
    const el = mount(scriptOf(bikeShopDef), {}, "shop-status");
    expect(shown(el)).toBe(OPEN);
    expect(el.getAttribute("state")).toBe("open");
  });
});
