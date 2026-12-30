import { afterEach, beforeEach, describe, expect, inject, it, vi } from "vitest";
import type { OpenStatusElement } from "../../src/element";
import "../../src/element";
import { FRAMEWORKS, type Mounted, putServerHtml } from "./tag/start";

// The `<open-status>` tag inside a framework. Each component has a button that renders it again.
// The fixed one sets the `hours` property to an object. With `changing`, the hours are JSON text,
// and the framework replaces the fallback of the tag on the next render, and takes the hours away on the
// one after.

const OPEN = "Open · closes at 6:00 PM";
const CLOSED = "Closed · opens tomorrow at 9:00 AM";

/** What the framework reported: console errors and warnings, and errors it caught. */
let reported: unknown[];
let container: HTMLDivElement;
const report = (error: unknown): void => void reported.push(error);

const tag = (): Element => container.querySelector("open-status") as Element;
const shown = (): string | null | undefined => tag().shadowRoot?.textContent;

async function again(mounted: Mounted): Promise<void> {
  (container.querySelector("button") as HTMLButtonElement).click();
  await mounted.settle();
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  reported = [];
  for (const kind of ["error", "warn"] as const) {
    vi.spyOn(console, kind).mockImplementation((...args) => void reported.push(args));
  }
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(Object.entries(FRAMEWORKS))("the tag in %s", (name, start) => {
  it("shows the status, keeps it over renders, follows the clock and stops", async () => {
    const mounted = await start({ container, changing: false, report });
    expect(shown()).toBe(OPEN);

    await again(mounted);
    await again(mounted);
    expect(tag().getAttribute("data-renders")).toBe("2");
    expect(shown()).toBe(OPEN);

    await vi.advanceTimersByTimeAsync(8 * 3_600_000); // 18:00
    await mounted.settle();
    expect(shown()).toBe(CLOSED);

    await mounted.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(reported).toEqual([]);
  });

  it("keeps the label when the framework replaces the fallback", async () => {
    const mounted = await start({ container, changing: true, report });

    await again(mounted);

    expect(shown()).toBe(OPEN);
    expect(tag().textContent?.trim()).toBe("Other hours");
    await mounted.unmount();
    expect(reported).toEqual([]);
  });

  it("shows the status in server HTML at once, and hydrates it", async () => {
    putServerHtml(container, name, inject("serverHtml")[name] as string);
    const fromServer = tag();
    expect(shown()).toBe(OPEN);

    const mounted = await start({ container, changing: true, hydrate: true, report });
    await again(mounted);

    expect(tag()).toBe(fromServer);
    expect(shown()).toBe(OPEN);
    expect(tag().textContent?.trim()).toBe("Other hours");

    // Hours that were in the server HTML must not stay behind.
    await again(mounted);
    expect(tag().hasAttribute("state")).toBe(false);
    expect((tag() as OpenStatusElement).label).toBeNull();
    // The tag says that it has no schedule, which is what `null` means.
    expect(reported.splice(0).join()).toContain("no schedule");
    await mounted.unmount();
    expect(reported).toEqual([]);
  });
});
