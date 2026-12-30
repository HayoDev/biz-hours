// The template of the Angular example is compiled on the fly, which needs the compiler first.
import "@angular/compiler";
import { bootstrapApplication } from "@angular/platform-browser";
import { createComponent, render as renderSolid } from "@solidjs/web";
import { h, render as renderPreact } from "preact";
import { act, type ReactNode, StrictMode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { mount as mountSvelte, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { ShopStatus as AngularStatus } from "../../examples/frameworks/angular";
import { ShopLabel } from "../../examples/frameworks/own-label";
import { ShopStatus as PreactStatus } from "../../examples/frameworks/preact";
import { ShopStatus as ReactStatus } from "../../examples/frameworks/react";
import { ShopStatus as SolidStatus } from "../../examples/frameworks/solid";
import SvelteStatus from "../../examples/frameworks/svelte.svelte";
import VueStatus from "../../examples/frameworks/vue.vue";

// Runs the examples of docs/frameworks.md as they are shown.

const OPEN = "Open · closes at 6:00 PM";
declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

/** What was reported: console errors and warnings, and errors that React recovered from. */
let reported: unknown[];
let root: Root | undefined;
let container: HTMLDivElement;

async function mount(node: ReactNode): Promise<void> {
  await act(async () => {
    root = createRoot(container);
    root.render(node);
  });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  reported = [];
  for (const kind of ["error", "warn"] as const) {
    vi.spyOn(console, kind).mockImplementation((...args) => void reported.push(args));
  }
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Starts each example in the container, and returns what stops it. */
const EXAMPLES: Record<string, () => Promise<() => unknown>> = {
  Angular: async () => {
    container.append(document.createElement("shop-status"));
    const starting = bootstrapApplication(AngularStatus);
    await vi.advanceTimersByTimeAsync(50);
    const app = await starting;
    return () => app.destroy();
  },
  Preact: async () => {
    renderPreact(h(PreactStatus, null), container);
    return () => renderPreact(null, container);
  },
  React: async () => {
    await mount(<ReactStatus />);
    return () => act(async () => root?.unmount());
  },
  Solid: async () => renderSolid(() => createComponent(SolidStatus, {}), container),
  Svelte: async () => {
    const component = mountSvelte(SvelteStatus, { target: container });
    return () => unmount(component);
  },
  Vue: async () => {
    const app = createApp(VueStatus);
    app.mount(container);
    return () => app.unmount();
  },
};

describe("the example with the tag", () => {
  it.each(Object.entries(EXAMPLES))("shows the status in %s", async (_name, start) => {
    const stop = await start();
    // Lets timers of the framework itself run out, such as the one of Vue's development build.
    await vi.advanceTimersByTimeAsync(3000);

    const tag = container.querySelector("open-status");
    expect(tag?.label).toBe(OPEN);
    expect(tag?.textContent?.trim()).toMatch(/^Opening hours: Monday to Friday/);

    await stop();
    await vi.advanceTimersByTimeAsync(50);
    expect(vi.getTimerCount()).toBe(0);
    expect(reported).toEqual([]);
  });
});

describe("the example with a label of your own", () => {
  it("renders nothing on the server, and hydrates to the status", async () => {
    expect(renderToString(<ShopLabel />)).toBe("<p></p>");
    container.innerHTML = renderToString(<ShopLabel />);

    await act(async () => {
      root = hydrateRoot(container, <ShopLabel />, {
        onRecoverableError: (error) => reported.push(error),
      });
    });

    expect(container.textContent).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("follows the clock, and leaves no timer once unmounted", async () => {
    await mount(<ShopLabel />);
    expect(container.textContent).toBe(OPEN);

    await act(async () => {
      vi.advanceTimersByTime(8 * 3_600_000); // 18:00
    });
    expect(container.textContent).toBe("Closed · opens tomorrow at 9:00 AM");

    await act(async () => root?.unmount());
    expect(vi.getTimerCount()).toBe(0);
    expect(reported).toEqual([]);
  });

  it("has one timer under StrictMode", async () => {
    await mount(
      <StrictMode>
        <ShopLabel />
      </StrictMode>,
    );

    expect(vi.getTimerCount()).toBe(1);
  });
});
