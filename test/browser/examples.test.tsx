// The template of the Angular example is compiled on the fly, which needs the compiler first.
import "@angular/compiler";
import type { Type } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { createComponent, render as renderSolid } from "@solidjs/web";
import { type ComponentType, h, render as renderPreact } from "preact";
import { act, type ReactNode, StrictMode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { mount as mountSvelte, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { ShopStatus as AngularStatus } from "../../examples/frameworks/angular";
import { ShopStatus as PreactStatus } from "../../examples/frameworks/preact";
import { ShopStatus as ReactStatus } from "../../examples/frameworks/react";
import { ShopStatus as ReactShort } from "../../examples/frameworks/react-short";
import { ShopStatus as SolidStatus } from "../../examples/frameworks/solid";
import SvelteStatus from "../../examples/frameworks/svelte.svelte";
import VueStatus from "../../examples/frameworks/vue.vue";
import { ShopStatus as AngularLabel } from "../../examples/own-label/angular";
import { ShopStatus as PreactLabel } from "../../examples/own-label/preact";
import { ShopStatus as ReactLabel } from "../../examples/own-label/react";
import { ShopStatus as SolidLabel } from "../../examples/own-label/solid";
import SvelteLabel from "../../examples/own-label/svelte.svelte";
import VueLabel from "../../examples/own-label/vue.vue";

// Runs the examples that docs/frameworks.md shows or links to.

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

type Starter = () => Promise<() => unknown>;

const angular =
  (component: Type<unknown>): Starter =>
  async () => {
    container.append(document.createElement("shop-status"));
    const starting = bootstrapApplication(component);
    await vi.advanceTimersByTimeAsync(50);
    const app = await starting;
    return () => app.destroy();
  };
const preact =
  (component: ComponentType): Starter =>
  async () => {
    renderPreact(h(component, null), container);
    return () => renderPreact(null, container);
  };
const react =
  (node: ReactNode): Starter =>
  async () => {
    await mount(node);
    return () => act(async () => root?.unmount());
  };
const solid =
  (component: typeof SolidStatus): Starter =>
  async () =>
    renderSolid(() => createComponent(component, {}), container);
const svelte =
  (component: typeof SvelteStatus): Starter =>
  async () => {
    const started = mountSvelte(component, { target: container });
    return () => unmount(started);
  };
const vue =
  (component: typeof VueStatus): Starter =>
  async () => {
    const app = createApp(component);
    app.mount(container);
    return () => app.unmount();
  };

/** For each framework, what starts the example with the tag and the one with its own label. */
const EXAMPLES: [string, Starter, Starter][] = [
  ["Angular", angular(AngularStatus), angular(AngularLabel)],
  ["Preact", preact(PreactStatus), preact(PreactLabel)],
  ["React", react(<ReactStatus />), react(<ReactLabel />)],
  ["Solid", solid(SolidStatus), solid(SolidLabel)],
  ["Svelte", svelte(SvelteStatus), svelte(SvelteLabel)],
  ["Vue", vue(VueStatus), vue(VueLabel)],
];

/** Runs `stop`, then checks that no timer is left and nothing was reported. */
async function expectClean(stop: () => unknown): Promise<void> {
  await stop();
  await vi.advanceTimersByTimeAsync(50);
  expect(vi.getTimerCount()).toBe(0);
  expect(reported).toEqual([]);
}

describe("the example with the tag", () => {
  it.each(EXAMPLES)("shows the status in %s", async (_name, start) => {
    const stop = await start();
    // Lets timers of the framework itself run out, such as the one of Vue's development build.
    await vi.advanceTimersByTimeAsync(3000);

    const tag = container.querySelector("open-status");
    expect(tag?.label).toBe(OPEN);
    expect(tag?.textContent?.trim()).toMatch(/^Opening hours: Monday to Friday/);

    await expectClean(stop);
  });
});

it("shows the status with the React component of the README", async () => {
  await mount(<ReactShort />);
  expect(container.querySelector("open-status")?.label).toBe(OPEN);
  await expectClean(() => act(async () => root?.unmount()));
});

describe("the example with a label of your own", () => {
  it.each(EXAMPLES)("shows the status in %s", async (_name, _tag, start) => {
    const stop = await start();
    await vi.advanceTimersByTimeAsync(3000);

    expect(container.querySelector("p")?.textContent).toBe(OPEN);

    await expectClean(stop);
  });
  it("renders nothing on the server, and hydrates to the status", async () => {
    expect(renderToString(<ReactLabel />)).toBe("<p></p>");
    container.innerHTML = renderToString(<ReactLabel />);

    await act(async () => {
      root = hydrateRoot(container, <ReactLabel />, {
        onRecoverableError: (error) => reported.push(error),
      });
    });

    expect(container.textContent).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("follows the clock, and leaves no timer once unmounted", async () => {
    await mount(<ReactLabel />);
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
        <ReactLabel />
      </StrictMode>,
    );

    expect(vi.getTimerCount()).toBe(1);
  });
});
