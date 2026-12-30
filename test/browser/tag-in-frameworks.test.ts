import { render as renderSolid } from "@solidjs/web";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { createComponent } from "solid-js";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import "../../src/element";
import { bikeShopDef } from "../fixtures";
import { ShopTag as SolidTag } from "./tag/ShopTag.solid";
import SvelteTag from "./tag/ShopTag.svelte";
import VueTag from "./tag/ShopTag.vue";
import { startShopTag as startAngularTag } from "./tag/shop-tag.angular";

// The `<open-status>` tag inside a framework, given its schedule as the `hours` property. Each
// component has a button that renders it again. With `changing`, the framework replaces the
// fallback of the tag on that render, after the tag has taken it out of the page.

const OPEN = "Open · closes at 6:00 PM";
const CLOSED = "Closed · opens tomorrow at 9:00 AM";

/** What the framework reported: console errors and warnings, and errors it caught. */
let reported: unknown[];
let container: HTMLDivElement;

interface Mounted {
  /** Waits until the framework has rendered. */
  settle: () => Promise<void>;
  unmount: () => Promise<void>;
}

function PreactTag({ changing }: { changing?: boolean }) {
  const [renders, setRenders] = useState(0);
  const tag = changing
    ? h(
        "open-status",
        { hours: bikeShopDef },
        renders === 0 ? h("span", null, "Opening hours") : h("b", null, "Other hours"),
      )
    : h(
        "open-status",
        { hours: bikeShopDef, "closing-soon": "30", "data-renders": renders },
        "Opening hours",
      );
  return h(
    "div",
    { "data-renders": renders },
    h("button", { type: "button", onClick: () => setRenders(renders + 1) }, "Again"),
    tag,
  );
}

/** Lets the timers that a framework renders with run. */
const tick = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(50));

const FRAMEWORKS: Record<string, (changing: boolean) => Promise<Mounted>> = {
  Angular: async (changing) => {
    container.append(document.createElement("shop-tag"));
    const starting = startAngularTag(changing);
    await tick();
    const app = await starting;
    await tick();
    return {
      settle: tick,
      unmount: async () => {
        app.destroy();
        await tick();
      },
    };
  },
  Preact: async (changing) => {
    render(h(PreactTag, { changing }), container);
    await tick();
    return {
      settle: tick,
      unmount: async () => {
        render(null, container);
        await tick();
      },
    };
  },
  Solid: async (changing) => {
    const dispose = renderSolid(() => createComponent(SolidTag, { changing }), container);
    await tick();
    return {
      settle: tick,
      unmount: async () => {
        dispose();
        await tick();
      },
    };
  },
  Svelte: async (changing) => {
    const component = mount(SvelteTag, { target: container, props: { changing } });
    flushSync();
    return {
      settle: async () => flushSync(),
      unmount: async () => {
        unmount(component);
        flushSync();
      },
    };
  },
  Vue: async (changing) => {
    const app = createApp(VueTag, { changing });
    app.config.errorHandler = (error) => void reported.push(error);
    app.mount(container);
    await nextTick();
    // Vue's development build waits this long for its browser extension, with a timer of its own.
    vi.advanceTimersByTime(3000);
    return { settle: nextTick, unmount: async () => app.unmount() };
  },
};

/** The text of the tag, without what is around it. */
const shown = (): string => (container.querySelector("open-status")?.textContent ?? "").trim();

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

describe.each(Object.keys(FRAMEWORKS))("the tag in %s", (name) => {
  const start = FRAMEWORKS[name] as (changing: boolean) => Promise<Mounted>;

  it("shows the status, keeps it over renders, follows the clock and stops", async () => {
    const mounted = await start(false);
    expect(shown()).toBe(OPEN);

    await again(mounted);
    await again(mounted);
    expect(container.querySelector("open-status")?.getAttribute("data-renders")).toBe("2");
    expect(shown()).toBe(OPEN);

    await vi.advanceTimersByTimeAsync(8 * 3_600_000); // 18:00
    await mounted.settle();
    expect(shown()).toBe(CLOSED);

    await mounted.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(reported).toEqual([]);
  });

  if (name === "Vue") {
    // Why the page says to keep the fallback fixed in Vue.
    it("fails when the framework replaces a fallback that the tag has taken out", async () => {
      const mounted = await start(true);

      await again(mounted);

      expect(String(reported[0])).toContain("insertBefore");
      expect(shown()).toBe(OPEN);
      await mounted.unmount();
    });
  } else {
    it("keeps the label when the framework replaces the fallback", async () => {
      const mounted = await start(true);

      await again(mounted);

      expect(shown()).toBe(OPEN);
      await mounted.unmount();
      expect(reported).toEqual([]);
    });
  }
});
